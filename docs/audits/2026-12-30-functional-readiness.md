# chan-ka-kui functional readiness audit

30 December 2026 · Reviewed `main` at [8eacb33597](https://github.com/splitintech/chan-ka-kui/commit/8eacb33597e781c60253ad806ef335c315a3b027).

**Self-hosted verification engine, HTTP service and adapter SDK verified with fixtures.**

Two catalog entries point here. The SDK defines provider contracts. The engine runs cases, the HTTP layer exposes them, and the project provides database workers and operator UI. A host integrates identity and chooses its vendors.

## User workflows and backend coverage

| Workflow | Evidence at this revision | Remaining boundary |
| --- | --- | --- |
| Write an adapter | The SDK suite exercised its exported contract. A contract-compatible adapter can be used by the verification engine. | Vendor onboarding, credentials, scopes and eligibility are separate for each real provider. |
| Run a verification | Engine and HTTP server tests exercised orchestration and request handling. Current GitHub checks also ran against PostgreSQL 15 and 16. | Use a consented test identity to capture submission, authenticated callback, operator review and retention behavior for each intended provider. |
| Embed the UI | The workspace exports browser components and an operations console. The demo uses local records. | Integrating hosts must supply sessions and enforce access to results. A rendered review screen cannot confirm identity verification succeeded. |

## Verification record

| Check | Entry point | Observed result |
| --- | --- | --- |
| build | `npm run build` | Passed |
| verification-adapter-sdk | `npm test --workspace @splitin/verification-adapter-sdk` | Passed · 12 passed (12) |
| verification-engine | `npm test --workspace @splitin/verification-engine` | Passed · 17 passed (17) |
| verification-server | `npm test --workspace @splitin/verification-server` | Passed · 8 passed (8) |

GitHub reported **success** on the reviewed commit.

- [check (20)](https://github.com/splitintech/chan-ka-kui/actions/runs/51585367844/job/159437326115) — success.
- [Analyze JavaScript/TypeScript](https://github.com/splitintech/chan-ka-kui/actions/runs/51585367846/job/159437325259) — success.
- [import-smoke](https://github.com/splitintech/chan-ka-kui/actions/runs/51585368093/job/159437326417) — success.
- [check (22)](https://github.com/splitintech/chan-ka-kui/actions/runs/51585367844/job/159437326861) — success.
- [postgres (15)](https://github.com/splitintech/chan-ka-kui/actions/runs/51585367844/job/159437326855) — success.
- [hono-worker](https://github.com/splitintech/chan-ka-kui/actions/runs/51585368093/job/159437326866) — success.
- [postgres (16)](https://github.com/splitintech/chan-ka-kui/actions/runs/51585367844/job/159437326616) — success.
- [coverage](https://github.com/splitintech/chan-ka-kui/actions/runs/51585367844/job/159437326591) — success.

## Distribution and hosted evidence

GitHub listed no published release for this repository at the time of review. The source revision is identified above.

| Exact package checked | Registry response |
| --- | --- |
| [@splitin/verification-adapter-sdk@0.1.0-beta.1](https://registry.npmjs.org/@splitin%2Fverification-adapter-sdk/0.1.0-beta.1) | HTTP 404 · version unavailable from the public registry |
| [@splitin/verification-server@0.1.0-beta.1](https://registry.npmjs.org/@splitin%2Fverification-server/0.1.0-beta.1) | HTTP 404 · version unavailable from the public registry |

The [public engineering page](https://www.splitin.net/engineering/open-internal-tools/chan-ka-kui) returned HTTP 200 with Vercel’s `react-request-ssr` response header and a heading in the original HTML. This checks the product page. The workflow results above describe the executable itself.

## Acceptance still open

Run one end-to-end provider case including failure, human review, redelivery and a retention purge on a deployed ephemeral stack.

## Reviewed source

- [docs/adapter-authoring.md](https://github.com/splitintech/chan-ka-kui/blob/8eacb33597e781c60253ad806ef335c315a3b027/docs/adapter-authoring.md)
- [docs/database-workers.md](https://github.com/splitintech/chan-ka-kui/blob/8eacb33597e781c60253ad806ef335c315a3b027/docs/database-workers.md)
- [docs/operations-runbook.md](https://github.com/splitintech/chan-ka-kui/blob/8eacb33597e781c60253ad806ef335c315a3b027/docs/operations-runbook.md)
- [docs/quickstart-walkthrough.md](https://github.com/splitintech/chan-ka-kui/blob/8eacb33597e781c60253ad806ef335c315a3b027/docs/quickstart-walkthrough.md)
- [docs/privacy-retention.md](https://github.com/splitintech/chan-ka-kui/blob/8eacb33597e781c60253ad806ef335c315a3b027/docs/privacy-retention.md)
