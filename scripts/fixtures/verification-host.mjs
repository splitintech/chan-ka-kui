/* global fetch, URLSearchParams, AbortController */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { clearTimeout } from 'node:timers';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { createFakeAdapterForScenario, ProviderError } from '@splitin/verification-adapter-sdk';
import { createProviderRegistry, createVerificationPlatform } from '@splitin/verification-engine';
import { createPostgresQueue, createPostgresStore } from '@splitin/verification-postgres';
import { createEngineServerPlatform, createVerificationFetchHandler } from '@splitin/verification-server';

const connectionString = process.env.VERIFICATION_WORKFLOW_DATABASE_URL;
const chromePath = process.env.VERIFICATION_CHROME;
const require = createRequire(import.meta.url);
const migrationPath = join(dirname(require.resolve('@splitin/verification-postgres')), '..', 'migrations');
const key = `fixture-${randomUUID()}`;
let time = new Date();
const now = () => time;
const sessions = new Map([
  ['alice', { actorType: 'user', roles: ['subject'], authorizedSubjectScope: ['subject_alice'] }],
  ['bob', { actorType: 'user', roles: ['subject'], authorizedSubjectScope: ['subject_bob'] }],
  ['reviewer', { actorType: 'operator', roles: ['reviewer'], authorizedSubjectScope: [] }],
  ['approver', { actorType: 'operator', roles: ['approver'], authorizedSubjectScope: [] }],
  ['worker-a', { actorType: 'system', roles: ['worker'], authorizedSubjectScope: [] }],
  ['worker-b', { actorType: 'system', roles: ['worker'], authorizedSubjectScope: [] }],
]);

const makeStore = (pool) => createPostgresStore(pool, { hashSecret: key, now });
function makePlatform(store) {
  const adapter = createFakeAdapterForScenario('input_required');
  // This adapter accepts only fixture events. The real vendor adapters exercise
  // their signature protocols in their own contract suites.
  adapter.verifyWebhook = async (request) => {
    if (request.headers.get('x-fixture-key') !== key) throw new ProviderError('SIGNATURE_INVALID', 'Invalid fixture credential.');
    const opaquePayload = new Uint8Array(await request.arrayBuffer());
    return {
      providerEventKey: JSON.parse(Buffer.from(opaquePayload)).id,
      receivedAt: now().toISOString(),
      opaquePayload,
      bodySha256: createHash('sha256').update(opaquePayload).digest('hex'),
    };
  };
  adapter.normalizeWebhook = async ({ opaquePayload, providerEventKey, receivedAt }) => {
    const fixture = JSON.parse(Buffer.from(opaquePayload));
    return {
      providerEventKey,
      providerResourceId: fixture.resource,
      canonicalStatus: fixture.status,
      eventType: 'fixture.status',
      providerEventType: 'fixture.status',
      occurredAt: receivedAt,
      normalizedReasonCodes: [],
      safeMetadata: { providerStatus: fixture.status },
    };
  };
  return createVerificationPlatform({
    registry: createProviderRegistry({ adapters: [adapter] }), store, queue: createPostgresQueue(store),
    runtime: { now, webhookLeaseSeconds: 10, defaultDecisionTtlSeconds: 90, productionEnabled: false },
    async authorize(actor, operation, resource) {
      if (actor.actorType === 'system') return ['ingest_webhook', 'process_webhook', 'reconcile'].includes(operation);
      if (actor.actorType === 'operator') return operation.startsWith('admin.') || ['review', 'reconcile'].includes(operation);
      if (operation === 'start' || operation === 'evaluate_protected_action') return true;
      if (resource.type !== 'attempt' || !resource.id) return false;
      const attempt = await store.getAttempt(actor.tenantKey, resource.id);
      const owner = await store.hashSubject(actor.tenantKey, actor.authorizedSubjectScope[0]);
      return attempt?.subjectHash === owner;
    },
  });
}

async function migrate(pool, name) {
  await pool.query(await readFile(join(migrationPath, name), 'utf8'));
}

let pool = new pg.Pool({ connectionString });
let secondPool;
let server;
let chrome;
let chromeExit;
let chromeProfile;
let handler;
let workerHandler;
let browserResult;
let origin;
const browserReported = new Promise((resolve) => { browserResult = resolve; });

function bindHandler(platform) {
  return createVerificationFetchHandler(createEngineServerPlatform(platform), {
    allowedOrigins: [origin],
    async resolveActor(request) {
      const actorId = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
      const session = sessions.get(actorId);
      return { tenantKey: session ? 'default' : '', actorId: session ? actorId : '', ...session,
        actorType: session?.actorType ?? 'user', roles: session?.roles ?? [], authorizedSubjectScope: session?.authorizedSubjectScope ?? [] };
    },
  });
}

async function request(path, actor, body, expected = 200, extras = {}) {
  const response = await fetch(origin + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(actor ? { authorization: `Bearer ${actor}` } : {}),
      'content-type': 'application/json', 'idempotency-key': randomUUID(), ...extras,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json = await response.json();
  assert.equal(response.status, expected, `${path}: ${JSON.stringify(json)}`);
  return json;
}
const create = (actor, extras, expected = 200) => request('/v1/sessions', actor, { packageCode: 'human_idv', countryCode: 'US' }, expected, extras);
const status = (id, actor, expected) => request(`/v1/sessions/${id}`, actor, undefined, expected);
const processJob = (actor, lease) => request('/v1/workers/process', actor, { jobId: lease.jobId, leaseId: lease.leaseId });
const claim = async (actor, limit = 1) => (await request('/v1/workers/claim', actor, { queue: 'webhook', limit })).leases;
const action = (actor) => request('/v1/protected-actions/evaluate', actor, { action: 'application.continue', resourceReference: 'fixture-resource' });
const checkState = async (id, actor, state) => assert.equal((await status(id, actor)).status, state);

async function callback(id, attempt, state) {
  const stored = await makeStore(pool).getAttempt('default', attempt);
  return request('/v1/webhooks/test_fake', null, { id, resource: stored.providerResourceId, status: state }, 202, { 'x-fixture-key': key });
}

try {
  const database = await pool.query('SELECT version(), to_regnamespace(\'verification\') AS existing');
  assert.equal(database.rows[0].existing, null, 'Supply an empty disposable database.');
  await migrate(pool, '001_init.sql');
  await migrate(pool, '002_seed.sql');
  const oldStore = makeStore(pool);
  const legacySubject = await oldStore.hashSubject('default', 'subject_alice');
  await pool.query(`INSERT INTO verification.attempts (
    tenant_key, id, subject_hash, package_code, country_code, provider, environment,
    adapter_version, manifest_digest, configuration_revision, policy_version, canonical_status,
    status_version, idempotency_key, route_id, selection_reason, created_at, updated_at
  ) VALUES ('default','att_legacy_fixture',$1,'human_idv','US','test_fake','sandbox','1.0.0',$2,
    'cfg_sandbox_example','pol_sandbox_example','expired',4,'legacy_fixture',
    'rte_sandbox_example_human_idv','primary',now(),now())`, [legacySubject, 'b'.repeat(64)]);
  await migrate(pool, '003_retention.sql');
  assert.equal((await oldStore.getAttempt('default', 'att_legacy_fixture')).statusVersion, 4);
  assert.equal((await oldStore.getActivePolicy('default', 'sandbox')).legalHold, false);

  server = createServer(async (incoming, outgoing) => {
    try {
      const chunks = [];
      for await (const chunk of incoming) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      const url = new URL(incoming.url, origin);
      if (url.pathname === '/browser') {
        outgoing.setHeader('content-type', 'text/html');
        outgoing.end('<!doctype html><meta charset="utf-8"><main id="host"></main><script src="/browser.js"></script>');
      } else if (url.pathname === '/browser.js') {
        outgoing.setHeader('content-type', 'text/javascript');
        outgoing.end(await readFile('browser.js'));
      } else if (url.pathname === '/browser-result' && incoming.method === 'POST') {
        browserResult(JSON.parse(body));
        outgoing.end();
      } else {
        const select = incoming.headers.authorization === 'Bearer worker-b' ? workerHandler : handler;
        const reply = await select(new Request(url, { method: incoming.method, headers: incoming.headers, body: body.length ? body : undefined }));
        outgoing.writeHead(reply.status, Object.fromEntries(reply.headers));
        outgoing.end(Buffer.from(await reply.arrayBuffer()));
      }
    } catch (error) {
      console.error(error);
      outgoing.writeHead(500).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  secondPool = new pg.Pool({ connectionString });
  handler = bindHandler(makePlatform(oldStore));
  workerHandler = bindHandler(makePlatform(makeStore(secondPool)));
  await checkState('att_legacy_fixture', 'alice', 'expired');

  const aliceKey = randomUUID();
  const alice = await create('alice', { 'idempotency-key': aliceKey });
  const bob = await create('bob');
  assert.notEqual(alice.attemptId, bob.attemptId);
  await create('bob', { 'idempotency-key': aliceKey }, 403);
  await status(alice.attemptId, 'bob', 403);
  await status(bob.attemptId, 'alice', 403);
  await request('/v1/admin/review', 'alice', undefined, 403);
  await request('/v1/workers/claim', 'alice', { queue: 'webhook' }, 403);
  await request('/v1/production/sessions', 'approver', {}, 404);
  await request('/v1/webhooks/test_fake', null, { id: 'forged' }, 409);

  assert.equal((await request(`/v1/sessions/${alice.attemptId}/pause`, 'alice', {})).paused, true);
  const resumed = await request(`/v1/sessions/${alice.attemptId}/resume`, 'alice', {});
  assert.equal(resumed.attemptId, alice.attemptId);
  assert.ok(resumed.launch);
  await callback('fixture-expiry', alice.attemptId, 'expired');
  const claimed = await Promise.all([claim('worker-a'), claim('worker-b')]);
  assert.equal(claimed.flat().length, 1);
  const stale = claimed.flat()[0];
  time = new Date(time.getTime() + 11_000);

  // Recreate the server platform and its connection pool after the claim.
  await pool.end();
  pool = new pg.Pool({ connectionString });
  handler = bindHandler(makePlatform(makeStore(pool)));
  const [reclaimed] = await claim('worker-a');
  assert.equal(reclaimed.jobId, stale.jobId);
  assert.notEqual(reclaimed.leaseId, stale.leaseId);
  assert.equal((await processJob('worker-b', stale)).disposition, 'duplicate');
  assert.equal((await processJob('worker-a', reclaimed)).disposition, 'completed');
  const aliceAfterExpiry = await status(alice.attemptId, 'alice');
  assert.equal(aliceAfterExpiry.canRetry, true);
  assert.equal(aliceAfterExpiry.status, 'expired');
  const retry = await request(`/v1/sessions/${alice.attemptId}/retry`, 'alice', {});
  assert.notEqual(retry.attemptId, alice.attemptId);
  assert.equal((await makeStore(pool).getAttempt('default', retry.attemptId)).parentAttemptId, alice.attemptId);

  await callback('fixture-review', retry.attemptId, 'manual_review_required');
  assert.equal((await callback('fixture-review', retry.attemptId, 'manual_review_required')).duplicate, true);
  const [reviewLease] = await claim('worker-a');
  await processJob('worker-a', reviewLease);
  await checkState(retry.attemptId, 'alice', 'manual_review_required');

  const before = await makeStore(pool).getAttempt('default', bob.attemptId);
  await callback('fixture-verification-a', bob.attemptId, 'verified');
  await callback('fixture-verification-b', bob.attemptId, 'verified');
  const [first] = await claim('worker-a');
  const [second] = await claim('worker-b');
  await Promise.all([processJob('worker-a', first), processJob('worker-b', second)]);
  await callback('fixture-out-of-order', bob.attemptId, 'pending_user_input');
  const [late] = await claim('worker-b');
  await processJob('worker-b', late);
  const after = await makeStore(pool).getAttempt('default', bob.attemptId);
  assert.equal(after.statusVersion, before.statusVersion + 1);
  assert.equal((await makeStore(pool).listDecisions('default', after.subjectHash)).length, 1);
  await checkState(bob.attemptId, 'bob', 'verified');
  console.log(`Database upgrades, distinct concurrent callbacks, redelivery and restart qualified on ${database.rows[0].version.split(' on ')[0]}.`);

  const reviewPath = '/v1/admin/review';
  const proposal = await request(reviewPath, 'reviewer', {
    operation: 'propose_manual_exception', requestId: retry.attemptId, reasonCode: 'fixture_review',
    expiresAt: new Date(time.getTime() + 60_000).toISOString(),
  });
  const selfApproval = await request(reviewPath, 'reviewer', { operation: 'approve_manual_exception', requestId: proposal.proposalId }, 403);
  assert.equal(selfApproval.safeErrorCode, 'SEPARATION_OF_DUTIES');
  assert.equal((await action('alice')).allowed, false);

  if (chromePath) {
    chromeProfile = await mkdtemp(join(tmpdir(), 'verification-chrome-'));
    chromeExit = new Promise((resolve, reject) => {
      const query = new URLSearchParams({ alice: retry.attemptId, bob: bob.attemptId });
      chrome = spawn(chromePath, ['--headless=new', '--disable-dev-shm-usage', '--no-first-run', '--disable-background-networking',
        '--disable-breakpad', '--disable-crash-reporter', '--remote-debugging-pipe',
        `--user-data-dir=${chromeProfile}`, `${origin}/browser?${query}`], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
      chrome.stdio[3].on('error', () => chrome.kill());
      chrome.stdio[4].resume();
      chrome.once('error', reject);
      chrome.once('exit', (code) => resolve({ error: `Chrome exited (${code}) before reporting.` }));
    });
    const abort = new AbortController();
    try {
      const proof = await Promise.race([browserReported, chromeExit,
        delay(45_000, { error: 'Browser fixture did not finish.' }, { signal: abort.signal })]);
      assert.equal(proof.ok, true, proof.error);
    } finally {
      abort.abort();
    }
    console.log('Chrome used the packed browser controller and operations console against the actual host, then reloaded both views.');
  } else {
    await request(reviewPath, 'approver', { operation: 'approve_manual_exception', requestId: proposal.proposalId });
    console.log('Operator HTTP workflow passed. Set VERIFICATION_CHROME to run the browser workflow.');
  }
  assert.equal((await request(reviewPath, 'approver')).manualExceptions.find((row) => row.id === proposal.proposalId).status, 'approved');
  await checkState(retry.attemptId, 'alice', 'verified');
  assert.equal((await action('alice')).allowed, true);
  time = new Date(time.getTime() + 61_000);
  assert.equal((await action('alice')).allowed, false);
  assert.equal((await action('bob')).allowed, true);
  assert.equal((await request('/v1/admin/attempts', 'approver')).attempts.find((row) => row.id === retry.attemptId).status, 'verified');
  assert.ok((await request('/v1/admin/audit', 'approver')).audit.some((row) => row.operation === 'review.decide'));
  console.log('Account ownership, operator history, manual approval and decision expiry verified over HTTP.');
} finally {
  server?.close();
  const closed = Promise.all([pool.end(), secondPool?.end()]);
  if (chrome?.pid && chrome.exitCode === null && chrome.signalCode === null) {
    const force = setTimeout(() => chrome.kill('SIGKILL'), 5_000);
    try {
      chrome.stdio[3].end(`${JSON.stringify({ id: 1, method: 'Browser.close' })}\0`);
      await chromeExit;
    } finally {
      clearTimeout(force);
    }
  }
  if (chromeProfile) {
    await rm(chromeProfile, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 }).catch((error) => {
      if (error.code !== 'ENOTEMPTY' && error.code !== 'EBUSY') throw error;
      console.warn(`Chrome still holds its disposable profile at ${chromeProfile}.`);
    });
  }
  await closed;
}
