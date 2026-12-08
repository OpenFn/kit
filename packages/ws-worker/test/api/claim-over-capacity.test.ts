import test from 'ava';
import EventEmitter from 'node:events';
import { createMockLogger } from '@openfn/logger';
import { generateKeys } from '@openfn/lightning-mock/src/util';
import * as jose from 'jose';
import crypto from 'node:crypto';

import claim from '../../src/api/claim';
import { Workloop } from '../../src/api/workloop';
import { mockChannel } from '../../src/mock/sockets';
import { CLAIM } from '../../src';
import type { ServerApp } from '../../src/server';

const logger = createMockLogger();

const sign = async (id: string, privateKey: string) =>
  new jose.SignJWT({ id })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer('Lightning')
    .setIssuedAt()
    .setExpirationTime('2h')
    .sign(crypto.createPrivateKey(privateKey));

// While a claim reply is awaiting token verification, its open claim has been
// deleted but the runs are not yet in activeRuns, so the workloop looks empty
test('claim: should never claim more runs than capacity while a token is being verified', async (t) => {
  const keys = await generateKeys();
  const workloop = new Workloop({ id: 'w', queues: ['*'], capacity: 1 });

  let n = 0;
  const claimed: string[] = [];
  const executed: string[] = [];
  const channel = mockChannel({
    [CLAIM]: async () => {
      const id = `run-${++n}`;
      claimed.push(id);
      return { runs: [{ id, token: await sign(id, keys.private) }] };
    },
  });
  const app = {
    options: { runPublicKey: keys.public },
    queueChannel: channel,
    workloops: [workloop],
    runWorkloopMap: {},
    execute: (run: any) => executed.push(run.id),
    events: new EventEmitter(),
  } as unknown as ServerApp;

  const first = claim(app, workloop, logger);

  // wait for the reply to land (open claim cleared) but not yet registered as active
  while (Object.keys(workloop.openClaims).length === 0) {
    await new Promise((r) => setImmediate(r));
  }
  while (Object.keys(workloop.openClaims).length > 0) {
    await new Promise((r) => setImmediate(r));
  }
  t.is(workloop.activeRuns.size, 0, 'precondition: run not yet registered');

  // eg a WORK_AVAILABLE message arrives right now
  const second = claim(app, workloop, logger);
  await Promise.allSettled([first, second]);

  t.is(claimed.length, 1, 'only 1 run should be claimed at capacity 1');
  t.is(executed.length, 1);
});
