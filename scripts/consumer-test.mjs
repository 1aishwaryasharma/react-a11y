#!/usr/bin/env node
// Installs the four published packages into an empty project outside this
// workspace and scans with the installed binary, the way an outside team would.
//
//   node scripts/consumer-test.mjs               pack this checkout (build first)
//   node scripts/consumer-test.mjs --npm         install this checkout's version from npm
//   node scripts/consumer-test.mjs --npm latest  install a version or dist-tag from npm

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));
const workspaces = ['core', 'rules-web', 'rules-native', 'cli'];
const manifest = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
const names = workspaces.map((dir) => manifest(path.join(repo, 'packages', dir)).name);
const checkoutVersion = manifest(path.join(repo, 'packages/cli')).version;

const args = process.argv.slice(2);
const fromNpm = args[0] === '--npm';
const spec = fromNpm ? (args[1] ?? checkoutVersion) : undefined;

function fail(message) {
  throw new Error(message);
}

function npm(cwd, ...npmArgs) {
  try {
    return execFileSync('npm', npmArgs, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  } catch {
    fail(`npm ${npmArgs[0]} did not complete`);
  }
}

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'react-a11y-consumer-'));
try {
  if (args.length > 0 && !fromNpm) fail(`unknown argument ${args[0]}`);
  const consumer = path.join(scratch, 'app');
  fs.mkdirSync(consumer);
  fs.writeFileSync(path.join(consumer, 'package.json'), JSON.stringify({ name: 'consumer', version: '1.0.0', private: true }));

  let sources;
  if (fromNpm) {
    sources = [`${names.at(-1)}@${spec}`];
  } else {
    if (!fs.existsSync(path.join(repo, 'packages/cli/dist/index.js'))) fail('run `npm run build` first');
    sources = workspaces.map((dir) => {
      const [packed] = JSON.parse(npm(path.join(repo, 'packages', dir), 'pack', '--json', '--ignore-scripts', '--pack-destination', scratch));
      return path.join(scratch, packed.filename);
    });
  }
  npm(consumer, 'install', '--save-dev', '--ignore-scripts', '--no-audit', '--no-fund', ...sources);

  const expected = fromNpm ? (/^\d+\.\d+\.\d+/.test(spec) ? spec : undefined) : checkoutVersion;
  const installed = names.map((name) => [name, manifest(path.join(consumer, 'node_modules', name)).version]);
  for (const [name, version] of installed) {
    console.log(`${name}@${version}`);
    if (version !== (expected ?? installed.at(-1)[1])) fail(`${name} resolved to ${version}, expected ${expected ?? installed.at(-1)[1]}`);
  }

  const bin = path.join(consumer, 'node_modules/.bin/react-a11y');
  const cases = [
    { name: 'named button', jsx: '<button type="button">Save</button>', exit: 0, rules: [] },
    { name: 'unnamed button', jsx: '<button type="button" />', exit: 1, rules: ['button-has-accessible-name'] },
  ];
  for (const { name, jsx, exit, rules } of cases) {
    fs.writeFileSync(path.join(consumer, 'Profile.tsx'), `export const Profile = () => ${jsx};\n`);
    const run = spawnSync(bin, ['.', '--platform', 'web', '--format', 'json'], { cwd: consumer, encoding: 'utf8' });
    if (!run.stdout.trim()) fail(`${name}: no report (exit ${run.status})\n${run.stderr}`);
    const found = JSON.parse(run.stdout).issues.map((issue) => issue.ruleId);
    if (run.status !== exit || found.join() !== rules.join()) {
      fail(`${name}: exit ${run.status} with [${found}], expected exit ${exit} with [${rules}]`);
    }
    console.log(`${name}: exit ${run.status}, findings [${found}]`);
  }
  console.log(`consumer test passed (${fromNpm ? `npm ${spec}` : 'local tarballs'})`);
} catch (error) {
  console.error(`consumer test failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}
