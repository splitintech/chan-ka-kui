# Database and workers

Adapters never open Postgres, Redis, or a queue. The host injects durable
storage.

## Schema

`splitin-verification db migrate` writes SQL under `migrations/verification`
for a `verification` schema. The packed `@splitin/verification-postgres`
includes the same forward and rollback migrations. PostgreSQL 15 and 16 are
the supported test matrix. Apply the forward migrations in numerical order.
On an installation at `002_seed.sql`, apply `003_retention.sql` in place.

- `schema_migrations`
- `attempts` (opaque ids, package, canonical status, idempotency key)
- `webhook_events` (provider event key, body SHA-256, timestamps)
- `webhook_leases`, `reconciliation_jobs` and `redaction_jobs` (scheduled work)
- `decisions`, `review_cases`, `manual_decision_proposals` and `audit_events` (decisions and operator history)

Rollback records the inverse locally. The CLI does not apply SQL to production.

## What not to store

- Raw webhook payloads
- `transientSecret` / launch credentials
- Documents, selfies, government identifiers
- Vendor SDK objects

## Workers

Mount the server's webhook endpoint with its raw request body. The engine
authenticates the event through the selected adapter, normalizes the event,
and durably records its event key and body digest. Only the normalized record
enters the work queue. A same-body redelivery can recover an interrupted
enqueue.

1. Use a host-authenticated worker to call `POST /v1/workers/claim` with the
   queue name and an `Idempotency-Key` header.
2. Send both `jobId` and `leaseId` to `POST /v1/workers/process` with a fresh
   idempotency key. After expiry, a new claim gets a new lease ID.
3. Use `retrieveAttempt` through engine reconciliation when a provider
   snapshot is required. A webhook status transition, provider decision and
   receipt settlement share a database transaction. Operator and subject
   requests read the persisted attempt.

For a concurrent Node host, give the Postgres store a `pg.Pool` so it can pin
each transaction to a connection. An injected `pg.Client` should be dedicated
to an execution context that serializes database work.

Hono and Cloudflare workers receive an injected durable store. See
`examples/hono-worker`.
