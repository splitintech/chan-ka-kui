# Local workspace walkthrough

This walkthrough uses packages built from the workspace checkout. The
qualification command can install their tarballs into a separate consumer.

## 1. Install workspace dependencies

```bash
npm ci
```

## 2. Build packages

```bash
npm run build
```

## 3. Initialize the CLI

```bash
npx splitin-verification init
npx splitin-verification config validate
```

`init` writes `verification.config.json` with `productionEnabled: false` and
empty credential placeholders. The CLI never prints `sk_`, `rk_`, `whsec_`, or
tokens.

## 4. Fake adapter launch (print-only)

```bash
npx splitin-verification dev --print-only
```

This prints the sandbox listener bind address. It does not start a long-running
process and does not call Stripe, Persona, or Plaid.

## 5. Conformance

```bash
npx splitin-verification provider conformance
```

Runs `runAdapterConformance` against the sandbox fake adapter. Pass
`--module <path>` to dynamic-import a local adapter module (default or
`createAdapter` / `createAdapterForScenario` export) instead of the fake.

Optional OpenAPI drift check:

```bash
npm run openapi:check
```

## 6. Run the exact packed packages

Use Node.js 22 and `npm run pack:consumer` after building. The command packs
all workspace packages, installs the tarballs outside the repository, checks
their public imports, compiles and runs the example adapter against the packed
SDK, and invokes the installed CLI.

Set `VERIFICATION_WORKFLOW_DATABASE_URL` to an empty disposable PostgreSQL 15
or 16 database to run the HTTP and worker workflow. The command writes the
`verification` schema and fixture rows into that database. Set
`VERIFICATION_CHROME` to an installed Chrome executable to run the packed
browser controller and operator console in headless Chrome against the host.
The host runs on loopback, exercises only generated identities, and rejects
production routes. For live qualification, follow the vendor prerequisites in
the [operations runbook](operations-runbook.md).
