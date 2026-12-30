# Repository release setup

The migration does not publish a package or transfer external credentials. Public package names, extension identity and existing tag prefixes are preserved. Old releases remain available in the hub and registry. Do not recreate a previously published version merely to change repository metadata.

Publishing is disabled until repository variable `NPM_TRUSTED_PUBLISHING_ENABLED` is set to `true`. An npm scope administrator configures trusted publishing for each public package using owner `splitintech`, repository `chan-ka-kui` and workflow file `verification-adapter-sdk-publish.yml`. The job uses GitHub OIDC credentials. Verify all standalone CI and packed-consumer checks before enabling publication and creating a new signed release tag. The old hub publishing workflow must be retired before switching authority.

Use the existing publish workflow in `.github/workflows/`. Its working paths now start at repository root. The historical migration snapshot is not a live-provider or production qualification.
