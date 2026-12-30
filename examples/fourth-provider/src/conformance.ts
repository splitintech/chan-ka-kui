import assert from 'node:assert/strict';
import { createDefaultRuntime, ProviderError, runAdapterConformance } from '@splitin/verification-adapter-sdk';

import { CUSTOM_PACKAGE, EmployeeCheckAdapter } from './index.ts';

const command = {
  attemptId: 'att_fourth_conformance',
  subjectReference: 'sub_opaque_fourth',
  packageCode: CUSTOM_PACKAGE,
  countryCode: 'US',
  idempotencyKey: 'idem_fourth_conformance',
  configurationRevision: 'cfg_sandbox',
};
const runtime = createDefaultRuntime('sandbox', { fixtureAccessToken: 'local-fixture' }, { allowedHosts: ['127.0.0.1'] });

async function main(): Promise<void> {
  const missing = new EmployeeCheckAdapter();
  await assert.rejects(missing.createAttempt(command), (error) => error instanceof ProviderError && error.code === 'INVALID_CONFIGURATION');
  process.stdout.write('pass missing_credentials\n');

  for (const outcome of ['processing', 'verified', 'declined'] as const) {
    const adapter = new EmployeeCheckAdapter(runtime, outcome);
    assert.equal(adapter.manifest.webhook.protocol, 'none');
    assert.equal(adapter.manifest.retry.sameResourceWhenResumable, false);
    const results = await runAdapterConformance(adapter, command);
    for (const result of results) {
      assert.ok(result.passed, `${outcome} ${result.name} ${result.detail ?? ''}`);
      process.stdout.write(`pass ${outcome} ${result.name}\n`);
    }

    const check = new EmployeeCheckAdapter(runtime, outcome);
    const created = await check.createAttempt(command);
    const resource = { ...command, providerResourceId: created.providerResourceId };
    assert.equal((await check.retrieveAttempt(resource)).canonicalStatus, outcome);
    const retried = await check.retryAttempt({ ...command, previousProviderResourceId: created.providerResourceId });
    assert.notEqual(retried.providerResourceId, created.providerResourceId);
    assert.equal((await check.retrieveAttempt(resource)).canonicalStatus, outcome);
    await assert.rejects(check.verifyWebhook(), (error) => error instanceof ProviderError && error.code === 'UNSUPPORTED_CAPABILITY');
  }
}

await main();
