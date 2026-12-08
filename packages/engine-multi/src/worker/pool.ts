import { fileURLToPath } from 'node:url';
import { ChildProcess, fork } from 'node:child_process';
import path from 'node:path';

import readline from 'node:readline/promises';

import { ExitError, OOMError, TimeoutError } from '../errors';
import {
  ENGINE_REJECT_TASK,
  ENGINE_RESOLVE_TASK,
  ENGINE_RUN_TASK,
} from './events';
import { HANDLED_EXIT_CODE } from '../events';
import { Logger } from '@openfn/logger';
import type { PayloadLimits } from './thread/runtime';
import {
  CgroupHandle,
  createChildCgroup,
  hasOomKill,
  isCgroupV2Available,
  removeChildCgroup,
  resolveSelfCgroup,
} from './cgroup';

// Memory overhead to apply to the cgroup ceiling, on top of memoryLimitMb.
// Override with CGROUP_MEMORY_OVERHEAD_MB
const CGROUP_MEMORY_OVERHEAD_MB = process.env.CGROUP_MEMORY_OVERHEAD_MB
  ? Number(process.env.CGROUP_MEMORY_OVERHEAD_MB)
  : 128;

export type MemoryEnforcement = {
  // Sets node's --max-old-space-size on child processes
  // Default true
  oldspace?: boolean;

  // Uses cgroups to set a hard ceiling on child processes through the kernel
  // Default false.
  cgroup?: boolean;
};

export type PoolOptions = {
  capacity?: number; // defaults to 5
  maxWorkers?: number; // alias for capacity. Which is best?
  env?: Record<string, string>; // default environment for workers
  memoryLimitMb?: number; // Set the maximum runtime memory a child process can consume
  memoryEnforcement?: MemoryEnforcement;

  proxyStdout?: boolean; // print internal stdout to console
};

type RunTaskEvent = {
  type: typeof ENGINE_RUN_TASK;
  task: string;
  args: any[];
};

export type ExecOpts = {
  // for parity with workerpool, but this will change later
  on?: (event: any) => void;

  timeout?: number; // ms

  memoryLimitMb?: number;
  payloadLimits?: PayloadLimits;
};

export type ChildProcessPool = Array<ChildProcess | false>;

type QueuedTask = {
  task: string;
  args: any[];
  opts: ExecOpts;
  resolve: (...args: any[]) => any;
  reject: (...args: any[]) => any;
};

let root = path.dirname(fileURLToPath(import.meta.url));
while (!root.endsWith('engine-multi')) {
  root = path.resolve(root, '..');
}
const envPath = path.resolve(root, 'dist/worker/child/runner.js');

// Restore a child at the first non-child process position
// this encourages the child to be reused before creating a new one
export const returnToPool = (
  pool: ChildProcessPool,
  worker: ChildProcess | false
) => {
  let idx = pool.findIndex((child) => child);
  if (idx === -1) idx = pool.length;
  pool.splice(idx, 0, worker);
};

// creates a new pool of workers which use the same script
function createPool(script: string, options: PoolOptions = {}, logger: Logger) {
  const capacity = options.capacity || options.maxWorkers || 5;
  logger.debug(`pool: Creating new child process pool | capacity: ${capacity}`);
  let destroyed = false;

  // a pool of processes
  const pool: ChildProcessPool = new Array(capacity).fill(false);

  const queue: QueuedTask[] = [];

  // Keep track of all the workers we created
  const allWorkers: Record<number, ChildProcess> = {};

  const enforceOldspace = options.memoryEnforcement?.oldspace ?? true;

  // cgroup v2 leaf per child (keyed by pid), when cgroup memory enforcement is enabled
  const cgroupParent = resolveSelfCgroup();
  const cgroupMemoryLimitMb =
    options.memoryLimitMb && options.memoryLimitMb + CGROUP_MEMORY_OVERHEAD_MB;
  const cgroupEnabled =
    options.memoryEnforcement?.cgroup &&
    !!cgroupMemoryLimitMb &&
    isCgroupV2Available(cgroupParent, logger);
  const cgroups: Record<number, CgroupHandle | null> = {};

  // Tear down a child's leaf cgroup once it has been killed (best-effort).
  const cleanupCgroup = (worker: ChildProcess | false) => {
    if (worker && worker.pid && cgroups[worker.pid]) {
      removeChildCgroup(cgroups[worker.pid], logger);
      delete cgroups[worker.pid];
    }
  };

  const init = (maybeChild: ChildProcess | false) => {
    let child: ChildProcess;
    if (!maybeChild) {
      // create a new child process and load the module script into it
      const execArgv = ['--experimental-vm-modules', '--no-warnings'];
      if (enforceOldspace && options.memoryLimitMb) {
        execArgv.push(`--max-old-space-size=${options.memoryLimitMb}`);
      }

      child = fork(envPath, [script], {
        execArgv,

        env: options.env || {},

        // This pipes the stderr stream onto the child, so we can read it later
        stdio: ['ipc', 'pipe', 'pipe'],
      });

      // This will forward all internal console.debug() lines to the parent stdout
      if (options.proxyStdout) {
        child.stdout!.on('data', (data) => {
          console.log(`${child.pid ?? ''} |> ${data.toString()}`);
        });
      }

      logger.debug('pool: Created new child process', child.pid);
      allWorkers[child.pid!] = child;

      // Place the child in its own cgroup with a hard memory ceiling. The leaf
      // lives for the lifetime of the (reused) child and is removed when it dies.
      if (cgroupEnabled && child.pid) {
        cgroups[child.pid] = createChildCgroup(
          cgroupParent!,
          child.pid,
          cgroupMemoryLimitMb! * 1024 * 1024,
          logger
        );
      }
    } else {
      child = maybeChild as ChildProcess;
      logger.debug('pool: Using existing child process', child.pid);
    }
    return child;
  };

  const finish = (worker: ChildProcess | false) => {
    if (worker) {
      logger.debug('pool: finished task in worker', worker.pid);
      worker.removeAllListeners();
    }

    if (destroyed) {
      killWorker(worker);
    } else {
      returnToPool(pool, worker);

      const next = queue.pop();
      if (next) {
        // TODO actually I think if there's a queue we should empty it first
        const { task, args, resolve, reject, opts } = next;
        logger.debug('pool: Picking up deferred task', task);

        exec(task, args, opts).then(resolve).catch(reject);
      }
    }
  };

  const exec = <T = any>(
    task: string,
    args: any[] = [],
    opts: ExecOpts = {}
  ): Promise<T> => {
    // TODO Throw if destroyed
    if (destroyed) {
      throw new Error('Worker destroyed');
    }

    const promise = new Promise<T>(async (resolve, reject) => {
      // TODO what should we do if a process in the pool dies, perhaps due to OOM?
      const onExit = async (code: number) => {
        if (code !== HANDLED_EXIT_CODE) {
          logger.debug(`pool: Worker exited unexpectedly with code ${code}`);
          clearTimeout(timeout);

          // A cgroup memory kill is a bare SIGKILL with no V8 message, so check
          // the cgroup's OOM counter before falling back to scraping stderr.
          const handle = worker.pid ? cgroups[worker.pid] : null;
          if (handle && hasOomKill(handle)) {
            logger.error(
              `pool: worker ${worker.pid} was killed by the OS for exceeding ` +
                `its cgroup memory limit (${cgroupMemoryLimitMb}mb)`
            );
            killWorker(worker);
            // restore a placeholder to the queue
            finish(false);
            reject(new OOMError('cgroup'));
            return;
          }

          // Read the stderr stream from the worked to see if this looks like an OOM error
          const rl = readline.createInterface({
            input: worker.stderr!,
            crlfDelay: Infinity,
          });

          try {
            if (worker.stderr && worker.stderr?.readableLength > 0) {
              for await (const line of rl) {
                if (line.match(/JavaScript heap out of memory/)) {
                  logger.error(
                    `pool: worker ${worker.pid} exceeded the V8 heap limit`
                  );
                  killWorker(worker);
                  // restore a placeholder to the queue
                  finish(false);
                  reject(new OOMError());
                  return;
                }
              }
            }
          } catch (e) {
            // do nothing
          }
          finish(worker);
          reject(new ExitError(code));
        }
      };

      let timeout: NodeJS.Timeout;
      let didTimeout = false;
      if (!pool.length) {
        logger.debug('pool: Deferring task', task);
        return queue.push({ task, args, opts, resolve, reject });
      }

      const worker = init(pool.pop()!);

      // Start a timeout running
      if (opts.timeout && opts.timeout !== Infinity) {
        // Setup a handler to kill the running worker after the timeout expires
        const timeoutWorker = () => {
          logger.debug(
            `pool: Timed out task "${task}" in worker ${worker.pid} (${opts.timeout}ms)`
          );
          // Disconnect the on-exit handler
          worker.off('exit', onExit);

          // Kill the worker, just in case it's still processing away
          killWorker(worker);

          // Stop any late message from resolving or finishing this task again
          didTimeout = true;

          // Restore a placeholder in the pool and pick up any queued task
          finish(false);

          reject(new TimeoutError(opts.timeout!));
        };

        timeout = setTimeout(() => {
          timeoutWorker();
        }, opts.timeout);
      }

      try {
        worker.send({
          type: ENGINE_RUN_TASK,
          task,
          args,
          options: {
            memoryLimitMb: opts.memoryLimitMb,
            payloadLimits: opts.payloadLimits,
          },
        } as RunTaskEvent);
      } catch (e) {
        // swallow errors here
        // this may occur if the inner worker is invalid
      }

      worker.on('exit', onExit);

      worker.on('message', (evt: any) => {
        // forward the message out of the pool
        opts.on?.(evt);

        // Listen to a complete event to know the work is done
        if (evt.type === ENGINE_RESOLVE_TASK) {
          clearTimeout(timeout);
          if (!didTimeout) {
            resolve(evt.result);

            finish(worker);
          }
        } else if (evt.type === ENGINE_REJECT_TASK) {
          // Note that this is an unexpected error
          // Actual engine errors should return a workflow:error event and resolve
          clearTimeout(timeout);
          if (!didTimeout) {
            const e = new Error(evt.error.message);
            // @ts-ignore
            e.severity = evt.error.severity;
            e.name = evt.error.name;
            // @ts-ignore preserve the OOM source ('heap'/'cgroup') across IPC
            e.source = evt.error.source;
            reject(e);

            finish(worker);
          }
        }
      });
    });

    return promise;
  };

  const killWorker = (worker: ChildProcess | false) => {
    if (worker) {
      logger.debug('pool: destroying worker ', worker.pid);
      worker.kill();
      cleanupCgroup(worker);
      delete allWorkers[worker.pid!];
    }
  };

  const waitForWorkerExit = (
    worker: ChildProcess,
    forceKillTimeout = 5000
  ): Promise<void> => {
    return new Promise((resolve) => {
      if (!worker || worker.killed || !worker.connected) {
        resolve();
        return;
      }

      const timeout = setTimeout(() => {
        logger.debug('pool: force killing worker', worker.pid);
        worker.kill('SIGKILL');
        resolve();
      }, forceKillTimeout);

      worker.once('exit', () => {
        clearTimeout(timeout);
        resolve();
      });

      worker.kill();
    });
  };

  const destroy = async (immediate = false): Promise<void> => {
    destroyed = true;

    const killPromises: Promise<void>[] = [];

    // Drain the pool
    // Workers should always be idl
    while (pool.length) {
      const worker = pool.pop();
      if (worker) {
        killPromises.push(waitForWorkerExit(worker));
        cleanupCgroup(worker);
        delete allWorkers[worker.pid!];
      }
    }

    if (immediate) {
      Object.values(allWorkers).forEach((worker) => {
        killPromises.push(waitForWorkerExit(worker, 1));
        cleanupCgroup(worker);
        delete allWorkers[worker.pid!];
      });
    }

    await Promise.all(killPromises);
  };

  const api = {
    exec,
    destroy,

    // for debugging and testing
    _pool: pool,
    _queue: queue,
    _allWorkers: allWorkers,
  };

  return api;
}

export default createPool;
