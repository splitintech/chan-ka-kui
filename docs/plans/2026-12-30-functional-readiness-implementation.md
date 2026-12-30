# chan-ka-kui implementation and acceptance plan

30 December 2026 · Proposed work · [Functional readiness audit](https://github.com/splitintech/chan-ka-kui/blob/ae6154280ac86ac3b80f96b984b5637097cf1589/docs/audits/2026-12-30-functional-readiness.md) · [Planning baseline](https://github.com/splitintech/chan-ka-kui/commit/ae6154280ac86ac3b80f96b984b5637097cf1589).

**Starting point.** Self-hosted verification engine, HTTP service and adapter SDK verified with fixtures.

**Accountable roles.** SDK, orchestration and database maintainers own their contracts. The integrating service and each vendor account owner sign off live verification.

**Prepare before starting.** Prepare PostgreSQL 15 and 16 fixtures, a clean packed SDK consumer, a test operator identity and an authorised sandbox for each verification adapter selected for release.

## Remaining audit items

| Audited workflow | Open work recorded in the audit | Steps |
| --- | --- | --- |
| Write an adapter | Vendor onboarding, credentials, scopes and eligibility are separate for each real provider. | 1, 3, 5 |
| Run a verification | Use a consented test identity to capture submission, authenticated callback, operator review and retention behavior for each intended provider. | 2, 3, 4, 5 |
| Embed the UI | Integrating hosts must supply sessions and enforce access to results. A rendered review screen cannot confirm identity verification succeeded. | 1, 4, 5 |

The public version queries returned [@splitin/verification-adapter-sdk@0.1.0-beta.1](https://registry.npmjs.org/@splitin%2Fverification-adapter-sdk/0.1.0-beta.1) (HTTP 404), [@splitin/verification-server@0.1.0-beta.1](https://registry.npmjs.org/@splitin%2Fverification-server/0.1.0-beta.1) (HTTP 404). The release steps below use those results as the starting point.

## Implementation sequence

### 1. Freeze the adapter contract

Inventory the registered adapters, capabilities, normalised case states, callback input and terminal decisions. Turn the existing example adapter into a consumer test for missing credentials, in-progress, success, refusal and retry. Compare generated HTTP/OpenAPI and public TypeScript definitions with the checked-in contracts.

**Acceptance.** A third-party adapter built against the packed SDK passes its contract suite and advertises only its implemented operations.

### 2. Qualify workers and schema upgrades

Apply the migrations to empty databases and a prior supported schema on both supported PostgreSQL versions. Exercise case creation, queue claim/reclaim, duplicate delivery, worker restart and terminal persistence.

**Acceptance.** Two workers cannot finalize the same transition twice. After restart a stored case and operator-visible history agree with the HTTP response.

### 3. Complete one vendor at a time

For each enabled adapter such as Stripe Identity, Persona or Plaid IDV, use a test account to create a case, receive the authenticated callback, handle duplicate or reordered notifications and reconcile by provider ID. Where multiple profiles share a vendor, test each distinct workflow and consent requirement.

**Acceptance.** Each enabled provider/profile has a redacted case ID, authoritative final status, retry or manual-review result and evidence of retention/deletion. Unqualified profiles remain explicitly unavailable.

### 4. Trace the host and operator UI

Integrate host identity, create a case from two separate test accounts and open the exported operator console with permitted and unprivileged roles. Run interrupted verification, retry, decision refresh and expiry through the actual HTTP server.

**Acceptance.** A user sees only their own case, the operator sees the allowed review queue, and both views converge on the same stored decision after reload.

### 5. Release and observe the exact package set

Run packing, imports, compatibility and schema checks across SDK, engine, server and browser entry points. Choose the release channel for independently installed packages. Verify the registry versions if publishing, then exercise the documented self-hosted quickstart from a clean environment.

**Acceptance.** A new host installs the advertised versions, starts the service/worker and completes the tested sandbox case. The operator guide identifies supported profiles, database versions and outstanding vendor gates.

## Verification

- Compile the workspace. `npm run build`.
- Run the adapter contract. `npm test --workspace @splitin/verification-adapter-sdk`.
- Verify HTTP behavior. `npm test --workspace @splitin/verification-server`.
- Run the repository release checks. `npm run release:verify`.

## Recovery and handoff

Pause the affected adapter before rollback. Preserve the case and upstream identity, reconcile in-flight decisions and restore application and schema versions known to read the same records.

## Source and test references

- [docs/adapter-authoring.md](https://github.com/splitintech/chan-ka-kui/blob/ae6154280ac86ac3b80f96b984b5637097cf1589/docs/adapter-authoring.md)
- [docs/database-workers.md](https://github.com/splitintech/chan-ka-kui/blob/ae6154280ac86ac3b80f96b984b5637097cf1589/docs/database-workers.md)
- [docs/operations-runbook.md](https://github.com/splitintech/chan-ka-kui/blob/ae6154280ac86ac3b80f96b984b5637097cf1589/docs/operations-runbook.md)
- [docs/quickstart-walkthrough.md](https://github.com/splitintech/chan-ka-kui/blob/ae6154280ac86ac3b80f96b984b5637097cf1589/docs/quickstart-walkthrough.md)
- [docs/privacy-retention.md](https://github.com/splitintech/chan-ka-kui/blob/ae6154280ac86ac3b80f96b984b5637097cf1589/docs/privacy-retention.md)
