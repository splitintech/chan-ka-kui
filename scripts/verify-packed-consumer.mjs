import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const checkoutModules = join(root, 'node_modules');
const consumer = realpathSync(mkdtempSync(join(tmpdir(), 'verification-consumer-')));
const run = (command, args, options = {}) => execFileSync(command, args, {
  cwd: consumer, env: process.env, stdio: 'inherit', ...options,
});

try {
  const packages = readdirSync(join(root, 'packages'));
  const workspaces = packages.flatMap((folder) => ['--workspace', `packages/${folder}`]);
  const packed = run('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', consumer, ...workspaces], {
    cwd: root, stdio: 'pipe',
  });
  const tarballs = JSON.parse(packed).map((result) => result.filename);
  writeFileSync(join(consumer, 'package.json'), '{"name":"verification-packed-consumer","private":true,"type":"module"}\n');
  const external = ['pg', 'react', 'react-dom', '@types/node'].map((name) => {
    const manifest = JSON.parse(readFileSync(join(checkoutModules, name, 'package.json'), 'utf8'));
    return `${name}@${manifest.version}`;
  });
  run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline', ...tarballs.map((file) => `./${file}`), ...external]);
  for (const folder of packages) {
    const installed = join(consumer, 'node_modules', '@splitin', folder);
    if (realpathSync(installed) !== installed) throw new Error(`${folder} resolved outside the clean installation.`);
  }
  const source = join(root, 'examples', 'fourth-provider', 'src');
  for (const file of ['index.ts', 'conformance.ts']) cpSync(join(source, file), join(consumer, file));
  run(process.execPath, [join(checkoutModules, 'typescript', 'bin', 'tsc'), '--noEmit', '--strict', '--skipLibCheck', '--module', 'NodeNext', '--target', 'ES2022', '--allowImportingTsExtensions', 'index.ts', 'conformance.ts']);
  run(process.execPath, ['--experimental-strip-types', 'conformance.ts']);
  run(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { createRequire } from 'node:module';
    import { readFileSync } from 'node:fs';
    const require = createRequire(import.meta.url);
    const repository = 'https://github.com/splitintech/chan-ka-kui';
    for (const name of ${JSON.stringify(packages)}) {
      const manifest = JSON.parse(readFileSync('node_modules/@splitin/' + name + '/package.json', 'utf8'));
      assert.equal(manifest.name, '@splitin/' + name);
      assert.equal(manifest.version, '0.1.0-beta.1');
      assert.equal(manifest.repository.url, 'git+' + repository + '.git');
      assert.equal(manifest.repository.directory, 'packages/' + name);
      assert.equal(manifest.bugs.url, repository + '/issues');
      assert.equal(manifest.homepage, repository + '/tree/main/packages/' + name + '#readme');
      for (const [key, conditions] of Object.entries(manifest.exports)) {
        const entry = manifest.name + key.slice(1);
        if (conditions.import && !entry.endsWith('.css')) await import(entry);
        if (conditions.require && !entry.endsWith('.css')) require(entry);
        require.resolve(entry);
      }
    }
  `]);
  run(join(consumer, 'node_modules', '.bin', 'splitin-verification'), ['init']);
  run(join(consumer, 'node_modules', '.bin', 'splitin-verification'), ['config', 'validate']);
  run(join(consumer, 'node_modules', '.bin', 'splitin-verification'), ['provider', 'conformance']);
  console.log(`Clean installation, provenance metadata, public imports and CLI verified for ${packages.length} packages.`);

  if (process.env.VERIFICATION_WORKFLOW_DATABASE_URL) {
    cpSync(join(root, 'scripts', 'fixtures', 'verification-host.mjs'), join(consumer, 'host.mjs'));
    if (process.env.VERIFICATION_CHROME) {
      cpSync(join(root, 'scripts', 'fixtures', 'verification-browser.mjs'), join(consumer, 'browser.mjs'));
      run(join(checkoutModules, '.bin', 'esbuild'), ['browser.mjs', '--bundle', '--platform=browser', '--outfile=browser.js']);
    }
    run(process.execPath, ['host.mjs']);
  }
} finally {
  rmSync(consumer, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
}
