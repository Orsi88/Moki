import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from '../scripts/lib/repo.mjs';
import { buildConfigure } from '../scripts/lib/configure-bundle.mjs';

// The installed framework has scripts/ but no desktop/ and no node_modules: `npm run configure` runs the bundle there.
test('configure bundle: snapshot and apply run in a framework copy without desktop/', async (t) => {
  const fw = mkdtempSync(join(tmpdir(), 'moki-fw-'));
  t.after(() => rmSync(fw, { recursive: true, force: true }));
  for (const d of ['AGENTS.md', 'package.json', 'core', 'skills', 'agents', 'activities', 'templates', 'schemas']) cpSync(join(ROOT, d), join(fw, d), { recursive: true });
  mkdirSync(join(fw, 'workspace'), { recursive: true });
  await buildConfigure(join(fw, 'scripts', 'lib', 'configure.bundle.mjs'));
  assert.equal(existsSync(join(fw, 'desktop')), false);
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: fw, USERPROFILE: fw };
  for (const k of ['QA_ROOT', 'QA_WORKSPACE', 'QA_WORKSPACE_DATA_ROOT']) delete env[k]; // the root comes from where the bundle is
  const run = (...args: string[]) => execFileSync(process.execPath, [join(fw, 'scripts', 'lib', 'configure.bundle.mjs'), ...args], { cwd: fw, env, encoding: 'utf8' });
  const snapshot = JSON.parse(run('snapshot')) as { agents: { name: string }[] };
  assert.ok(snapshot.agents.some((a) => a.name === 'configurador'));
  writeFileSync(join(fw, 'plan.json'), JSON.stringify({ steps: [{ kind: 'tag', title: 'Tag do cliente', why: '', data: { name: 'Cliente Y' } }] }));
  assert.match(run('apply', join(fw, 'plan.json')), /✓ Tag do cliente/);
  assert.match(readFileSync(join(fw, 'workspace', 'tags.json'), 'utf8'), /Cliente Y/);
});
