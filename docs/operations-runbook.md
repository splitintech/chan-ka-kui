# Operations runbook

## First-time host

```bash
npx splitin-verification init
npx splitin-verification config validate
npx splitin-verification doctor
npx splitin-verification db migrate
npx splitin-verification registry generate
npx splitin-verification provider conformance
```

Doctor checks database URL shape, webhook origin, provider credential shape,
browser keys, and routing. It does not open a production database or create
billable provider objects.

## Sandbox incident

1. Confirm `productionEnabled=false`.
2. Rotate sandbox secrets in the provider dashboard. Update local config. Do
   not paste secrets into tickets or chat.
3. Re-run `config validate` and `doctor`.
4. If webhooks fail, verify signature headers and clock skew
   (`toleranceSeconds`).

## Production (after certification only)

Production remains disabled in this beta. When you later enable it:

- Pin API versions in the adapter manifest
- Use live secrets only in a sealed secret manager
- Keep raw payloads out of logs
- Replay webhooks from the provider dashboard, not from stored bodies

## CLI output contains a secret

That is a bug. File a security advisory. See [SECURITY.md](SECURITY.md).

## Conformance regression

Run `npx splitin-verification provider conformance` and the workspace test
suite. Incomplete adapters must fail with a missing-method diagnostic.

## Qualify a vendor profile

The local quickstart covers PostgreSQL 15 and 16, a synthetic provider, the
HTTP workers and the exported client and operator console. Keep every real
profile unavailable to adopters until its operator records live acceptance.

| US profile | Account-owner prerequisites |
| --- | --- |
| Stripe Identity `human_idv` | Identity-enabled test account, scoped test key, account ID, matching API version, webhook endpoint and signing secret, approved test session path. |
| Persona `human_idv` | Approved sandbox environment and API key, pinned IDV inquiry template and version, API version and webhook signing secret. |
| Persona `associated_person_idv` | Same sandbox prerequisites, approved associated-person inquiry template and version, test association and its required consent. |
| Persona `business_kyb` | Same sandbox prerequisites, pinned transaction type, workflow ID and version, case template and configured field map, approved synthetic business and all workflow consents. |
| Persona `ownership_review` | Same sandbox prerequisites, approved ownership case and workflow configuration, synthetic owner relationship and required consent. |
| Plaid IDV `human_idv` | IDV-enabled sandbox client and secret, approved sandbox template and client name, Link/browser configuration and an authenticated callback validated against Plaid's published verification key. The adapter does not provide cancellation or direct provider redaction. Confirm the approved vendor deletion process and capture its outcome. |

Use a consented vendor test identity or a vendor-issued synthetic resource.
For each row, capture a redacted case reference, final vendor status, how the
host handled redelivery and reordering, the retry or review outcome, and
retention or deletion evidence. The integrated host owner must also verify
session roles, subject scoping and the supported device/browser configurations
with the actual vendor presentation. Recorded protocol fixtures are available
in each adapter test suite.
