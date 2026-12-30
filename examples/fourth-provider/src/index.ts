import { pathToFileURL } from 'node:url';

import {
  ProviderError,
  VERIFICATION_ADAPTER_CONTRACT_VERSION,
  createDefaultRuntime,
  defineProviderManifest,
  secretStringProperty,
} from '@splitin/verification-adapter-sdk';
import type {
  NormalizedProviderEvent,
  NormalizedProviderSnapshot,
  ProviderAttemptCommand,
  ProviderAttemptResult,
  ProviderLaunchEnvelope,
  ProviderOperationResult,
  ProviderRedactionCommand,
  ProviderRedactionResult,
  ProviderResourceCommand,
  ProviderRetryCommand,
  ProviderRuntimeContext,
  VerificationAdapterV1,
  VerificationCanonicalStatus,
  VerifiedWebhookEnvelope,
} from '@splitin/verification-adapter-sdk';

export const CUSTOM_PACKAGE = 'com.example.employee_check';

type FixtureConfiguration = { fixtureAccessToken?: string };
type FixtureOutcome = 'processing' | 'verified' | 'declined';

export const employeeCheckManifest = defineProviderManifest({
  contractVersion: VERIFICATION_ADAPTER_CONTRACT_VERSION,
  adapterVersion: '1.0.0',
  engineCompatibility: '1.0.0',
  provider: 'example_employee_check',
  displayName: 'Example Employee Check',
  supportedPackages: [CUSTOM_PACKAGE],
  supportedCountries: ['US'],
  environments: ['sandbox'],
  capabilities: {
    presentations: ['hosted'],
    canResume: true,
    canRetry: true,
    canCancel: true,
    canRedact: true,
  },
  launcherKeys: ['hosted'],
  launchPresentations: ['hosted'],
  configurationSchemaVersion: 'urn:example:employee-check:config:v1',
  configurationSchema: {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    additionalProperties: false,
    required: ['fixtureAccessToken'],
    properties: { fixtureAccessToken: secretStringProperty() },
  },
  webhook: { protocol: 'none', eventFamilies: [] },
  dataPolicy: {
    classifications: ['normalized_status'],
    prohibitedPersistence: ['raw_webhook', 'launch_secret', 'document', 'selfie'],
    rawPayloadPersistence: false,
    browserSecretPersistence: false,
    governmentIdentifierPersistence: false,
  },
  retry: { sameResourceWhenResumable: false, newAttemptAfterTerminal: true },
  cancellation: { supported: true, terminal: true },
  redaction: { supported: true, asynchronous: false },
  apiHosts: ['127.0.0.1'],
  testedApiVersions: ['example-1'],
});

export class EmployeeCheckAdapter implements VerificationAdapterV1<FixtureConfiguration> {
  readonly contractVersion = VERIFICATION_ADAPTER_CONTRACT_VERSION;
  readonly manifest = employeeCheckManifest;
  readonly provider = 'example_employee_check';
  readonly environment = 'sandbox' as const;
  readonly runtime: ProviderRuntimeContext<FixtureConfiguration>;

  private readonly outcomes = new Map<string, VerificationCanonicalStatus>();
  private readonly fixtureOutcome: FixtureOutcome;

  constructor(runtime?: ProviderRuntimeContext<FixtureConfiguration>, fixtureOutcome: FixtureOutcome = 'processing') {
    this.runtime = runtime ?? createDefaultRuntime('sandbox', {}, { allowedHosts: ['127.0.0.1'] });
    this.fixtureOutcome = fixtureOutcome;
  }

  validateConfiguration(): void {
    if (this.runtime.environment !== 'sandbox') {
      throw new ProviderError('INVALID_CONFIGURATION', 'This example plugin is sandbox-only.');
    }
    if (!this.runtime.configuration.fixtureAccessToken?.trim()) {
      throw new ProviderError('INVALID_CONFIGURATION', 'A fixture access token is required.');
    }
  }

  async createAttempt(command: ProviderAttemptCommand): Promise<ProviderAttemptResult> {
    this.validateConfiguration();
    if (command.packageCode !== CUSTOM_PACKAGE) {
      throw new ProviderError('UNSUPPORTED_CAPABILITY', 'Unsupported package for this plugin.');
    }
    const providerResourceId = `eec_${command.attemptId}`;
    if (!this.outcomes.has(providerResourceId)) this.outcomes.set(providerResourceId, this.fixtureOutcome);
    return {
      attemptId: command.attemptId,
      providerResourceId,
      providerStatus: 'pending_user_input',
      canonicalStatus: 'pending_user_input',
      launch: this.launch(command.attemptId),
    };
  }

  async resumeAttempt(command: ProviderResourceCommand): Promise<ProviderLaunchEnvelope> {
    this.validateConfiguration();
    return this.launch(command.attemptId);
  }

  async retrieveAttempt(command: ProviderResourceCommand): Promise<NormalizedProviderSnapshot> {
    this.validateConfiguration();
    const status = this.outcomes.get(command.providerResourceId);
    if (!status) throw new ProviderError('TERMINAL_INPUT_FAILURE', 'Unknown fixture resource.');
    return {
      providerResourceId: command.providerResourceId,
      providerStatus: status,
      canonicalStatus: status,
      occurredAt: this.runtime.now().toISOString(),
      normalizedReasonCodes: [],
      safeMetadata: { package: CUSTOM_PACKAGE },
    };
  }

  async retryAttempt(command: ProviderRetryCommand): Promise<ProviderAttemptResult> {
    return this.createAttempt({ ...command, attemptId: `${command.attemptId}_retry` });
  }

  async cancelAttempt(command: ProviderResourceCommand): Promise<ProviderOperationResult> {
    this.validateConfiguration();
    this.outcomes.set(command.providerResourceId, 'canceled');
    return { accepted: true, providerStatus: 'canceled', canonicalStatus: 'canceled' };
  }

  async redactSubject(command: ProviderRedactionCommand): Promise<ProviderRedactionResult> {
    this.validateConfiguration();
    if (command.providerResourceId) this.outcomes.set(command.providerResourceId, 'redacted');
    return { completed: true, retryable: false, disposition: 'redacted' };
  }

  async verifyWebhook(): Promise<VerifiedWebhookEnvelope> {
    throw new ProviderError('UNSUPPORTED_CAPABILITY', 'No webhooks.', { safeCode: 'webhooks_not_supported' });
  }

  async normalizeWebhook(_input: VerifiedWebhookEnvelope): Promise<NormalizedProviderEvent> {
    throw new ProviderError('UNSUPPORTED_CAPABILITY', 'No webhooks.', { safeCode: 'webhooks_not_supported' });
  }

  private launch(attemptId: string): ProviderLaunchEnvelope {
    return {
      attemptId,
      canonicalStatus: 'pending_user_input',
      launcherKey: 'hosted',
      presentation: 'hosted',
      hostedUrl: 'https://127.0.0.1/example-employee-check',
      continuationReference: `cont_${attemptId}`,
    };
  }
}

async function main(): Promise<void> {
  const adapter = new EmployeeCheckAdapter(createDefaultRuntime('sandbox', { fixtureAccessToken: 'local-fixture' }, { allowedHosts: ['127.0.0.1'] }));
  adapter.validateConfiguration();
  const created = await adapter.createAttempt({
    attemptId: 'att_fourth_demo',
    subjectReference: 'sub_opaque_fourth',
    packageCode: CUSTOM_PACKAGE,
    countryCode: 'US',
    idempotencyKey: 'idem_fourth_demo',
    configurationRevision: 'cfg_sandbox',
  });
  process.stdout.write(`${created.canonicalStatus} ${created.providerResourceId}\n`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  void main();
}
