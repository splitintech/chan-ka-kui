# Five-minute quickstart

Self-hosted verification adapters. No telemetry to SplitIn. The initial
provider manifests cover the United States. See [NOT_COMPLIANCE.md](NOT_COMPLIANCE.md).

Working from this unpublished workspace? Use the
[local walkthrough](quickstart-walkthrough.md) (`npm ci`, build, CLI init,
`dev --print-only`, conformance). Registry `npm install` is not required.

## 1. Install from a published release

```bash
npm install @splitin/verification-adapter-sdk@0.1.0-beta.1 @splitin/verification-cli@0.1.0-beta.1
```

## 2. Initialize a sandbox workspace

```bash
npx splitin-verification init
npx splitin-verification config validate
npx splitin-verification doctor
```

`init` writes `verification.config.json` with `productionEnabled: false` and
empty credential placeholders. The CLI never prints `sk_`, `rk_`, `whsec_`, or
tokens.

## 3. Run conformance against the fake provider

```ts
import {
  createFakeAdapterForScenario,
  runAdapterConformance,
} from '@splitin/verification-adapter-sdk';

const adapter = createFakeAdapterForScenario('input_required');
const results = await runAdapterConformance(adapter, {
  attemptId: 'att_quickstart',
  subjectReference: 'sub_opaque_quickstart',
  packageCode: 'human_idv',
  countryCode: 'US',
  idempotencyKey: 'idem_quickstart',
  configurationRevision: 'cfg_sandbox',
});
```

Or: `npx splitin-verification provider conformance`.

## 4. Scaffold a fourth-party plugin

```bash
npx splitin-verification provider scaffold
```

The stub serves `com.example.employee_check` in sandbox only.

## 5. Keep production off

Keep `productionEnabled` false and production HTTP routes disabled until the
host and vendor sandbox certification is complete. See [publishing.md](publishing.md).
