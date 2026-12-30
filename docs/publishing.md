# Publishing

See [repository release setup](repository-release.md) before enabling publishing. Configure npm trusted publishing with owner `splitintech`, repository `chan-ka-kui`, and workflow file `verification-adapter-sdk-publish.yml` for each public workspace package. The packaged `repository.url` uses `git+https://github.com/splitintech/chan-ka-kui.git` to match the GitHub workflow identity for npm provenance. Preserve the `@splitin` scope and existing package names.

Run `npm run release:verify` and `npm run pack:consumer` after the build to check source and installed package metadata. When npm trusted publishing has been configured and the release is authorized, create a signed tag matching the package version from the standalone repository root.

```bash
version=$(node -p "require('./package.json').version")
node scripts/assert-release-tag.mjs --tag "verification-adapter-sdk-v$version" --prefix verification-adapter-sdk-v --workspace-root .
git tag -s "verification-adapter-sdk-v$version" -m "verification-adapter-sdk $version"
git push origin "verification-adapter-sdk-v$version"
```

Do this only with a clean working tree and configured Git signing. The workflow requires `NPM_TRUSTED_PUBLISHING_ENABLED=true`, publishes with provenance, and skips versions already in the registry. Existing hub release tags remain historical references.
