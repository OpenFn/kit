import test from 'ava';
import path from 'node:path';

import createPool from '../../src/worker/pool';
import { createMockLogger } from '@openfn/logger';

const workerPath = path.resolve('dist/test/worker-functions.js');

const logger = createMockLogger();

const withDeadline = <T>(p: Promise<T>, ms: number) =>
  Promise.race([
    p,
    new Promise<string>((resolve) => setTimeout(() => resolve('STUCK'), ms)),
  ]);

// A queued task should be picked up when the running task frees its slot,
// whether it frees it by completing or by timing out
test.serial('a queued task runs after the running task times out', async (t) => {
  const pool = createPool(workerPath, { capacity: 1 }, logger);

  // takes the only slot, and will be killed by the timeout
  const first = pool.exec('wait', [1000], { timeout: 20 }).catch(() => 'timeout');

  // no slot free, so this is queued
  const second = pool.exec('test', [22]);
  t.is(pool._queue.length, 1);

  t.is(await first, 'timeout');

  // the slot has been restored, so the queued task should now run
  const result = await withDeadline(second, 2000);
  t.is(result, 22);

  await pool.destroy(true);
});
