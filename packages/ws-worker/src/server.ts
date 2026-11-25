import { EventEmitter } from 'node:events';

import { promisify } from 'node:util';
import { exec as _exec } from 'node:child_process';

import * as Sentry from '@sentry/node';
import Koa from 'koa';
import bodyParser from '@koa/bodyparser';
import koaLogger from 'koa-logger';
import Router from '@koa/router';
import { humanId } from 'human-id';
import { createMockLogger, Logger } from '@openfn/logger';
import { ClaimRun } from '@openfn/lexicon/lightning';
import {
  INTERNAL_RUN_COMPLETE,
  INTERNAL_SOCKET_READY,
  WORK_AVAILABLE,
} from './events';
import destroy from './api/destroy';
import type { DestroyOptions } from './api/destroy';
import { Workloop } from './api/workloop';
import claim from './api/claim';
import { Context, execute } from './api/execute';
import healthcheck from './middleware/healthcheck';
import joinRunChannel from './channels/run';
import connectToWorkerQueue from './channels/worker-queue';

import type { Server } from 'http';
import type { RuntimeEngine } from '@openfn/engine-multi';
import type { Socket, Channel } from './types';
import { convertRun } from './util';
import parseWorkloops from './util/parse-workloops';
import getDefaultWorkloopConfig from './util/get-default-workloop-config';
import { matchesIgnoredError } from './util/ignored-errors';
import { LightningSocketClosedError, SocketCloseDetails } from './errors';

const exec = promisify(_exec);

export type ServerOptions = {
  batchLogs?: boolean;
  batchInterval?: number;
  batchLimit?: number;
  maxWorkflows?: number;
  workloopConfigs?: string;
  port?: number;
  lightning?: string; // url to lightning instance
  logger?: Logger;
  noLoop?: boolean; // disable the worker loop

  secret?: string; // worker secret
  runPublicKey?: string; // base64 encoded run public key

  backoff?: {
    min?: number;
    max?: number;
  };

  sentryDsn?: string;
  sentryEnv?: string;

  socketTimeoutSeconds?: number; // deprecated
  messageTimeoutSeconds?: number;
  claimTimeoutSeconds?: number;
  payloadLimitMb?: number; // max memory limit for socket payload (ie, step:complete, log)
  logPayloadLimitMb?: number; // max memory limit for log payloads specifically
  noStringifyState?: boolean; // send output dataclips as native JSON instead of a pre-stringified string. Requires lightning support
  collectionsVersion?: string;
  collectionsUrl?: string;
  monorepoDir?: string;

  timeoutRetryCount?: number;
  timeoutRetryDelayMs?: number;
};

// this is the server/koa API
export interface ServerApp extends Koa {
  id: string;
  socket?: any;
  queueChannel?: Channel;
  workflows: Record<string, true | Context>;
  destroyed: boolean;
  events: EventEmitter;
  server: Server;
  engine: RuntimeEngine;
  options: ServerOptions;

  workloops: Workloop[];
  runWorkloopMap: Record<string, Workloop>;

  execute: ({ id, token }: ClaimRun) => Promise<void>;
  destroy: (options?: DestroyOptions) => Promise<void>;
  resumeWorkloop: (workloop?: Workloop) => void;
  pendingClaims: () => number;

  // debug API
  claim: () => Promise<any>;
}

type SocketAndChannel = {
  socket: Socket;
  channel: Channel;
};

const DEFAULT_PORT = 2222;
const MIN_BACKOFF = 1000;
const MAX_BACKOFF = 1000 * 30;

// TODO move out into another file, make testable, test in isolation
function connect(app: ServerApp, logger: Logger, options: ServerOptions = {}) {
  logger.debug('Connecting to Lightning at', options.lightning);

  // A new connection made to the queue
  const onConnect = ({ socket, channel }: SocketAndChannel) => {
    if (app.destroyed) {
      // Fix an edge case where a server can be destroyed before it is
      // even connnected
      // If this has happened, we do NOT want to go and start the workloop!
      return;
    }
    logger.success('Connected to Lightning at', options.lightning);

    // save the channel and socket
    app.socket = socket;
    app.queueChannel = channel;

    // Intercept raw channel messages to see what Lightning is sending
    const originalOnMessage = channel.onMessage.bind(channel);
    channel.onMessage = function(event, payload, ref) {
      logger.debug('─────────────────────────────────────');
      logger.debug('[Channel onMessage] Received raw message');
      logger.debug('[Channel onMessage] Event:', event);
      logger.debug('[Channel onMessage] Payload:', JSON.stringify(payload, null, 2));
      logger.debug('[Channel onMessage] Ref:', ref);
      logger.debug('[Channel onMessage] Channel state before processing:', channel.state);
      logger.debug('─────────────────────────────────────');

      const result = originalOnMessage(event, payload, ref);

      logger.debug('[Channel onMessage] After processing, channel state:', channel.state);

      return result;
    };

    // Add channel event listeners for debugging
    channel.onError((error) => {
      logger.error('Channel error event (raw):', error);
      logger.error('Channel error type:', typeof error);
      logger.error('Channel error constructor:', error?.constructor?.name);
      logger.error('Channel error keys:', Object.keys(error || {}));
      logger.error('Channel error stringified:', JSON.stringify(error, null, 2));
      // Try to extract common error properties
      if (error) {
        logger.error('Error details:', {
          message: error.message,
          reason: error.reason,
          response: error.response,
          status: error.status,
          stack: error.stack,
        });
      }
      logger.error('Channel state:', channel.state);
      logger.error('Open claims:', Object.keys(app.openClaims));
    });

    channel.onClose((event) => {
      logger.error('Channel close event:', event);
      logger.error('Channel state:', channel.state);
      logger.error('Open claims:', Object.keys(app.openClaims));
    });
    logger.debug('Channel event listeners attached (onError, onClose)');

    // Wrap the channel's push method to log all WebSocket messages (Patch 5)
    const originalPush = channel.push.bind(channel);
    channel.push = function(event, payload) {
      logger.debug('[Channel Push] Event:', event);
      logger.debug('[Channel Push] Payload:', JSON.stringify(payload, null, 2));
      logger.debug('[Channel Push] Channel state:', channel.state);

      const result = originalPush(event, payload);

      logger.debug('[Channel Push] Push returned, ReceiveHook attached');

      return result;
    };
    logger.debug('Channel push method wrapped for debugging');

    // trigger the workloop
    if (options.noLoop) {
      // @ts-ignore
      const port = app.server?.address().port;
      logger.break();
      logger.warn('Noloop active: workloop has not started');
      logger.info('This server will not auto-pull work from lightning.');
      logger.info('You can manually claim by posting to /claim, eg:');
      logger.info(`  curl -X POST http://localhost:${port}/claim`);
      logger.break();
    }

    app.events.emit(INTERNAL_SOCKET_READY);
    app.resumeWorkloop();
  };

  // We were disconnected from the queue
  const onDisconnect = (details: SocketCloseDetails = {}) => {
    for (const w of app.workloops) {
      if (!w.isStopped()) {
        w.stop('Socket disconnected unexpectedly');
      }
    }
    if (!app.destroyed) {
      logger.info(
        `Connection to lightning lost (code=${details.code} reason=${details.reason} clean=${details.wasClean})`
      );
      logger.info(
        'Worker will automatically reconnect when lightning is back online'
      );
      Sentry.captureException(
        new LightningSocketClosedError(details),
        (scope) => {
          scope.setFingerprint([
            'LightningSocketClosedError',
            String(details.code),
            details.reason ?? '',
          ]);
          scope.setTag('close_code', String(details.code));
          scope.setExtras(details);
          return scope;
        }
      );
    }
  };

  // We failed to connect to the queue
  const onError = (e: any) => {
    if (app.destroyed) {
      return;
    }

    logger.error(
      'CRITICAL ERROR: could not connect to lightning at',
      options.lightning
    );
    logger.debug(e);

    // How to prevent spam here?
  };

  // handles messages for the worker:queue
  const onMessage = (event: string) => {
    if (event === WORK_AVAILABLE) {
      if (!app.destroyed) {
        for (const w of app.workloops) {
          if (w.hasCapacity()) {
            claim(app, w, logger).catch(() => {
              // do nothing - it's fine if claim throws here
            });
          }
        }
      }
    }
  };

  // Build queues map from workloops: key = queues joined by >, value = capacity
  const queuesMap: Record<string, number> = {};
  for (const w of app.workloops) {
    queuesMap[w.queues.join('>')] = w.capacity;
  }

  connectToWorkerQueue(options.lightning!, app.id, options.secret!, logger, {
    // TODO: options.socketTimeoutSeconds wins because this is what USED to be used
    // But it's deprecated and should be removed soon
    messageTimeout:
      options.socketTimeoutSeconds ?? options.messageTimeoutSeconds,
    claimTimeout: options.claimTimeoutSeconds,
    capacity: options.maxWorkflows,
    queues: queuesMap,
  })
    .on('connect', onConnect)
    .on('disconnect', onDisconnect)
    .on('error', onError)
    .on('message', onMessage);
}

async function setupCollections(options: ServerOptions, logger: Logger) {
  if (options.collectionsUrl) {
    logger.log('Using collections endpoint at ', options.collectionsUrl);
  } else {
    logger.warn(
      'WARNING: no collections URL provided. Collections service will not be enabled.'
    );
    logger.warn(
      'Pass --collections-url or set WORKER_COLLECTIONS_URL to set the url'
    );
    return;
  }

  if (options.collectionsVersion && options.collectionsVersion !== 'latest') {
    logger.log(
      'Using collections version from CLI/env: ',
      options.collectionsVersion
    );
    return options.collectionsVersion;
  }
  const { stdout: version } = await exec(
    'npm view @openfn/language-collections@latest version'
  );
  logger.log('Using collections version from @latest: ', version);
  return version.trim();
}

function createServer(engine: RuntimeEngine, options: ServerOptions = {}) {
  const logger = options.logger || createMockLogger();
  const port = options.port || DEFAULT_PORT;

  const app = new Koa() as ServerApp;
  app.id = humanId({ separator: '-', capitalize: false });
  const router = new Router();

  app.events = new EventEmitter();
  app.engine = engine;

  if (options.sentryDsn) {
    // TODO I think we need to set up sourcemaps
    // https://docs.sentry.io/platforms/javascript/guides/koa/sourcemaps/uploading/esbuild/
    // TODO warn if no API key
    Sentry.init({
      environment: options.sentryEnv,
      dsn: options.sentryDsn,
      beforeSend(event, hint) {
        const error = hint.originalException as Error | undefined;
        const message = error?.message ?? event.message ?? '';

        if (matchesIgnoredError(message)) {
          return null;
        }

        return event;
      },
    });
    Sentry.setupKoaErrorHandler(app);
  }

  app.use(bodyParser());
  app.use(
    koaLogger((str, _args) => {
      logger.debug(str);
    })
  );

  app.workflows = {};
  app.destroyed = false;

  app.workloops = parseWorkloops(
    options.workloopConfigs ?? getDefaultWorkloopConfig(options.maxWorkflows)
  );
  app.runWorkloopMap = {};

  app.server = app.listen(port);
  logger.success(`Worker ${app.id} listening on ${port}`);

  process.send?.('READY');

  router.get('/livez', healthcheck);

  router.get('/', healthcheck);

  app.options = options;

  // Start a specific workloop (or all if none specified)
  // When called with a specific workloop (e.g. after a run completes), we restart
  // the workloop fresh so it claims immediately rather than waiting in backoff.
  app.resumeWorkloop = (workloop?: Workloop) => {
    if (options.noLoop || app.destroyed) {
      return;
    }

    const targets = workloop ? [workloop] : app.workloops;
    for (const w of targets) {
      if (!w.hasCapacity()) {
        continue;
      }
      if (!w.isStopped()) {
        w.stop('restarting');
      }
      logger.info(`Starting workloop for ${w.id}`);
      w.start(
        app,
        logger,
        options.backoff?.min || MIN_BACKOFF,
        options.backoff?.max || MAX_BACKOFF
      );
    }
  };

  // TODO this probably needs to move into ./api/ somewhere
  app.execute = async ({ id, token }: ClaimRun) => {
    if (app.socket) {
      try {
        const start = Date.now();
        app.workflows[id] = true;

        const { channel: runChannel, run } = await joinRunChannel(
          app.socket,
          token,
          id,
          logger,
          app.options.messageTimeoutSeconds
        );

        const { plan, options, input } = convertRun(run, {
          collectionsVersion: app.options.collectionsVersion,
          monorepoPath: app.options.monorepoDir,
        });
        //logger.debug('converted run body into execution plan:', plan);

        // Setup collections
        if (plan.workflow.credentials?.collections_token) {
          plan.workflow.credentials.collections_token = token;
        }
        if (plan.workflow.credentials?.collections_endpoint) {
          plan.workflow.credentials.collections_endpoint =
            app.options.collectionsUrl;
        }

        // Default the payload limit if it's not otherwise set on the run options
        if (!('payloadLimitMb' in options)) {
          options.payloadLimitMb = app.options.payloadLimitMb;
        }
        // Default the log payload limit if it's not otherwise set on the run options
        if (!('logPayloadLimitMb' in options)) {
          options.logPayloadLimitMb = app.options.logPayloadLimitMb;
        }

        options.noStringifyState = app.options.noStringifyState;
        options.timeoutRetryCount = app.options.timeoutRetryCount;
        options.timeoutRetryDelay =
          app.options.timeoutRetryDelayMs ?? app.options.socketTimeoutSeconds;
        options.eventTimeoutSeconds = app.options.messageTimeoutSeconds;
        options.batchLogs = app.options.batchLogs;
        options.batchInterval = app.options.batchInterval;
        options.batchLimit = app.options.batchLimit;

        // Callback to be triggered when the work is done (including errors)
        const onFinish = () => {
          const duration = (Date.now() - start) / 1000;
          logger.debug(
            `workflow ${id} complete in ${duration}s: releasing worker`
          );
          delete app.workflows[id];
          runChannel.leave();

          // Remove from owning workloop and resume it
          const owningWorkloop = app.runWorkloopMap[id];
          if (owningWorkloop) {
            owningWorkloop.activeRuns.delete(id);
            delete app.runWorkloopMap[id];
            app.events.emit(INTERNAL_RUN_COMPLETE);
            app.resumeWorkloop(owningWorkloop);
          } else {
            app.events.emit(INTERNAL_RUN_COMPLETE);
            app.resumeWorkloop();
          }
        };
        const context = execute(
          runChannel,
          engine,
          logger,
          plan,
          input,
          options,
          onFinish
        );

        app.workflows[id] = context;
      } catch (e) {
        delete app.workflows[id];

        // Clean up from owning workloop
        const owningWorkloop = app.runWorkloopMap[id];
        if (owningWorkloop) {
          owningWorkloop.activeRuns.delete(id);
          delete app.runWorkloopMap[id];
          app.resumeWorkloop(owningWorkloop);
        } else {
          app.resumeWorkloop();
        }

        // Trap errors coming out of the socket
        // These are likely to be comms errors with Lightning
        logger.error(`Unexpected error executing ${id}`);
        logger.error(e);
      }
    } else {
      logger.error('No lightning socket established');
      // TODO something else. Throw? Emit?
    }
  };

  // Debug API to manually trigger a claim on all workloops with capacity
  router.post('/claim', async (ctx) => {
    logger.info('triggering claim from POST request');
    const promises = app.workloops.map((w) => {
      if (w.hasCapacity()) {
        return claim(app, w, logger);
      }
      return Promise.reject(new Error('Workloop at capacity'));
    });
    return Promise.any(promises)
      .then(() => {
        logger.info('claim complete: 1 run claimed');
        ctx.body = 'complete';
        ctx.status = 200;
      })
      .catch(() => {
        logger.info('claim complete: no runs');
        ctx.body = 'no runs';
        ctx.status = 204;
      });
  });

  app.claim = () => {
    const promises = app.workloops.map((w) => {
      if (w.hasCapacity()) {
        return claim(app, w, logger);
      }
      return Promise.reject(new Error('Workloop at capacity'));
    });
    return Promise.any(promises);
  };

  app.pendingClaims = () =>
    app.workloops.reduce((sum, w) => sum + Object.keys(w.openClaims).length, 0);

  app.destroy = (options?: DestroyOptions) => destroy(app, logger, options);

  app.use(router.routes());

  if (options.lightning) {
    setupCollections(options, logger).then((version) => {
      app.options.collectionsVersion = version;
      connect(app, logger, options);
    });
  } else {
    logger.warn('No lightning URL provided');
  }

  let shutdown = false;

  const exit = async (signal: string) => {
    if (!shutdown) {
      shutdown = true;
      logger.always(`${signal} RECEIVED: CLOSING SERVER`);
      await app.destroy();
      process.exit(0);
    }
  };

  process.on('SIGINT', () => exit('SIGINT'));
  process.on('SIGTERM', () => exit('SIGTERM'));

  // TMP doing this for tests but maybe its better done externally?
  // @ts-ignore
  app.on = (...args) => {
    // @ts-ignore
    return engine.on(...args);
  };

  return app;
}

export default createServer;
