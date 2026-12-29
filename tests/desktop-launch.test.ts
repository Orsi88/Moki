// The desktop service: launching and finding the AI tools, the app bridge. The fixture is tests/desktop-fixture.ts; this file has a folder of its own.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { callService, createService, ServiceError } from '../desktop/service.ts';
import { launchInTerminal, pluginArgs, scriptFor, windowsStartArgs, type LaunchResult } from '../desktop/launcher.ts';
import type { TermSpec } from '../desktop/terminals.ts';
import { ROOT } from '../scripts/lib/repo.mjs';
import { createProject, installPlan, nodeInstallPlan, TOOLS, windowsSafePrompt, type ToolKey } from '../scripts/lib/core.ts';
import { desktopFixture, type DesktopService, RUN } from './desktop-fixture.ts';

// A command the PATH lookup finds: name.cmd on Windows (PATHEXT), an executable file elsewhere.
const fakeCommand = (bin: string, name: string): string => { const f = join(bin, process.platform === 'win32' ? `${name}.cmd` : name); writeFileSync(f, process.platform === 'win32' ? '@echo off\r\n' : '#!/bin/sh\n', { mode: 0o755 }); return f; };

const fx = desktopFixture();
const { root, launched } = fx;
let service: DesktopService;
before(() => { service = fx.service; }); // after the fixture's own before()

test('launch validates every choice against fixed lists', () => {
  const base = { project: 'acme', activity: 'review', tool: 'claude', files: ['us-1.md'], language: 'English', note: '' };
  assert.throws(() => service.launch({ ...base, project: '../acme' }), /Unknown project/);
  assert.throws(() => service.launch({ ...base, activity: 'rm -rf' }), /Unknown activity/);
  assert.throws(() => service.launch({ ...base, tool: 'powershell' }), /Unknown tool/);
  assert.throws(() => service.launch({ ...base, files: ['../../secret.txt'] }), /Not in the project inbox/);
  assert.throws(() => service.launch({ ...base, files: [] }), /needs at least one file/);
  assert.throws(() => service.launch({ ...base, activity: 'automation' }), /not available yet/);
  assert.throws(() => service.launch({ ...base, activity: 'resume', run: 'x' }), /open activity/);
  assert.equal(launched.length, 0);
});

test('calling into a terminal uses the validated launch request without launching another tool', () => {
  const pasted: { project: string; id: string; prompt: string }[] = [];
  const svc = createService(root, {
    launch: () => { throw new Error('must not start a tool'); },
    openFolder: () => undefined,
    openPath: () => undefined,
    pasteRequest: (project, id, prompt) => { pasted.push({ project, id, prompt }); return id === 'ai-1'; },
  });
  const req = { project: 'acme', activity: 'review', tool: 'claude', files: ['us-1.md'], language: 'English', note: 'Check permissions', trackingId: 'b'.repeat(32) };
  const runs = svc.activityRuns('acme');
  const result = svc.invokeInTerminal(req, 'ai-1');
  assert.equal(result.prepared, true);
  assert.deepEqual(pasted, [{ project: 'acme', id: 'ai-1', prompt: result.prompt }]);
  assert.match(result.prompt, /requirements-review skill/);
  assert.match(result.prompt, /workspace\/projects\/acme\/inbox\/us-1.md/);
  assert.match(result.prompt, /Check permissions/);
  assert.match(result.prompt, /--activity review/);
  assert.match(result.prompt, /moki-b{32}/);
  assert.deepEqual(svc.activityRuns('acme'), runs);
  assert.throws(() => svc.invokeInTerminal({ ...req, files: [] }, 'ai-1'), /needs at least one file/);
  assert.throws(() => svc.invokeInTerminal({ ...req, project: '../acme' }, 'ai-1'), /Unknown project/);
  assert.throws(() => svc.invokeInTerminal({ ...req, files: ['../../secret.txt'] }, 'ai-1'), /Not in the project inbox/);
  assert.throws(() => svc.invokeInTerminal({ ...req, activity: 'skill', skill: 'missing' }, 'ai-1'), /Choose a skill that can run/);
  assert.throws(() => svc.invokeInTerminal(req, null), /running AI terminal/);
  assert.equal(pasted.length, 1, 'invalid choices never reach the terminal');
  assert.throws(() => svc.invokeInTerminal(req, 'closed'), /running AI terminal/);
  assert.throws(() => service.invokeInTerminal(req, 'ai-1'), /running AI terminal/);
});

test('launch builds the request; Word files are extracted', () => {
  const r = service.launch({ project: 'acme', activity: 'review', tool: 'claude', files: ['us-1.md', 'us-2.docx'], language: 'Portuguese (pt-BR)', note: 'line1\nline2' });
  assert.equal(r.opened, true);
  assert.equal(launched.length, 1);
  assert.match(r.prompt, /requirements-review skill .*inbox\/us-1\.md.*\.extracted\/us-2\.docx\.md/);
  // The note and the language close the request; then, as the tracking slug, where a run made for it came from.
  assert.match(r.prompt, /Additional instructions: line1 line2\. Talk to me in Portuguese \(pt-BR\)\. If this request creates a run, record the activity it came from: add --activity review /);
  const chat = service.launch({ project: 'acme', activity: 'resume', run: RUN, tool: 'chat', files: [], language: 'English', note: '' });
  assert.equal(chat.opened, false);
  assert.ok((chat as { upload: string[] }).upload.some((u) => u.endsWith('state.json')));
  assert.equal(launched.length, 1, 'chat does not launch anything');
});

test('plugins per project: caveman is saved in project.json and reaches only that project\'s launches', async () => {
  assert.deepEqual((await service.projects()).find((p) => p.id === 'acme')?.plugins, []);
  assert.throws(() => service.setProjectPlugins('acme', ['ponytail']), /Unknown plugin/);
  assert.deepEqual(service.setProjectPlugins('acme', ['caveman', 'caveman']).plugins, ['caveman']);
  service.launch({ project: 'acme', activity: 'open', tool: 'claude', files: [], language: 'English', note: '' });
  assert.deepEqual(launched.at(-1)?.plugins, ['caveman']);
  assert.deepEqual(service.setProjectPlugins('acme', []).plugins, []);
  service.launch({ project: 'acme', activity: 'open', tool: 'claude', files: [], language: 'English', note: '' });
  assert.deepEqual(launched.at(-1)?.plugins, []);
});

const noLaunch = { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {} };

test('workspace scratch files: a project\'s --mcp-config files go with its last terminal, everything goes otherwise', () => {
  const tmp = join(root, 'workspace', 'temporary');
  rmSync(tmp, { recursive: true, force: true }); // what earlier tests left
  mkdirSync(tmp, { recursive: true });
  const names = ['mcp-acme-20261114-101500.json', 'mcp-acme-site-20261114-101500.json', 'open-claude-x.json', 'request-20261114-101500.md'];
  for (const name of names) writeFileSync(join(tmp, name), '{}');
  assert.deepEqual(service.cleanWorkspaceScratch('acme'), ['mcp-acme-20261114-101500.json'], 'another project\'s file stays');
  assert.deepEqual(service.cleanWorkspaceScratch().sort(), names.slice(1).sort());
  assert.deepEqual(readdirSync(tmp), []);
});

test('non-ASCII prompts reach Windows tools through a UTF-8 request file', () => {
  const prompt = 'Review it. Additional instructions: permissões & ação "crítica".';
  assert.equal(windowsSafePrompt('plain ascii', 'acme', root, 'win32'), 'plain ascii');
  assert.equal(windowsSafePrompt(prompt, 'acme', root, 'linux'), prompt);
  const pointer = windowsSafePrompt(prompt, 'acme', root, 'win32');
  assert.match(pointer, /^[\x20-\x7e]+$/);
  const file = pointer.match(/workspace\/projects\/acme\/temporary\/request-[^ ]+\.md/)?.[0];
  assert.ok(file);
  assert.equal(readFileSync(join(root, file), 'utf8').trim(), prompt);
});

test('app plugins load only in app sessions: Claude by folder, Codex as one line of instructions', () => {
  const bin = mkdtempSync(join(tmpdir(), 'qa-bin-'));
  const rtk = fakeCommand(bin, 'rtk');
  const path = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${path}`; // keeps node and which; rtk is the fake one, or none once removed
  try {
    const dir = join('/home/u/qa', 'adapters', 'app-plugins');
    assert.deepEqual(pluginArgs('claude', '/home/u/qa'), ['--plugin-dir', join(dir, 'ponytail'), '--plugin-dir', join(dir, 'rtk')]);
    const codex = pluginArgs('codex', '/home/u/qa');
    assert.equal(codex[0], '--no-daemon');
    assert.equal(codex[1], '-c');
    assert.match(codex[2], /^developer_instructions=Ponytail .*SKILL\.md.* MCP servers: moki .* rtk /);
    assert.doesNotMatch(codex[2], /["\n%<>|&^]/); // survives launcher scripts and cmd.exe quoting
    assert.deepEqual(pluginArgs('gemini', '/home/u/qa'), []);
    // caveman only when the project turned it on
    assert.deepEqual(pluginArgs('claude', '/home/u/qa', ['caveman']).slice(-2), ['--plugin-dir', join(dir, 'caveman')]);
    assert.doesNotMatch(codex[2], /caveman/i);
    assert.match(pluginArgs('codex', '/home/u/qa', ['caveman'])[2], /Caveman .*caveman.*SKILL\.md/);
    assert.deepEqual(pluginArgs('claude', '/home/u/qa', ['superpowers']).slice(-2), ['--plugin-dir', join(dir, 'superpowers')]);
    assert.doesNotMatch(codex[2], /superpowers/i);
    assert.match(pluginArgs('codex', '/home/u/qa', ['superpowers'])[2], /Superpowers .*using-superpowers.*SKILL\.md/);
    rmSync(rtk);
    process.env.PATH = (path ?? '').split(delimiter).filter((d) => !existsSync(join(d, 'rtk')) && !existsSync(join(d, 'rtk.exe')) && !existsSync(join(d, 'rtk.cmd'))).join(delimiter);
    assert.deepEqual(pluginArgs('claude', '/home/u/qa'), ['--plugin-dir', join(dir, 'ponytail')]);
    assert.doesNotMatch(pluginArgs('codex', '/home/u/qa')[2], /rtk/);
  } finally {
    process.env.PATH = path;
    rmSync(bin, { recursive: true, force: true });
  }
});

test('app plugins: codegraph loads only with its command, and not twice when the AI tool already has the server', () => {
  const bin = mkdtempSync(join(tmpdir(), 'qa-bin-'));
  const home = mkdtempSync(join(tmpdir(), 'qa-home-'));
  const path = process.env.PATH;
  const codexHome = process.env.CODEX_HOME;
  process.env.PATH = [bin, ...(path ?? '').split(delimiter).filter((d) => !['codegraph', 'codegraph.exe', 'codegraph.cmd'].some((n) => existsSync(join(d, n))))].join(delimiter); // keeps node; codegraph is the fake one, or none
  process.env.CODEX_HOME = join(home, '.codex');
  try {
    const dir = join('/home/u/qa', 'adapters', 'app-plugins');
    const plugin = ['--plugin-dir', join(dir, 'codegraph')];
    const hasPlugin = (args: string[]): boolean => args.some((a, i) => a === plugin[0] && args[i + 1] === plugin[1]);
    const lines = (args: string[]): string[] => args.filter((a) => a.startsWith('mcp_servers.codegraph.'));
    // no command: nothing, even when the project turned it on
    assert.ok(!hasPlugin(pluginArgs('claude', '/home/u/qa', ['codegraph'], home)));
    assert.doesNotMatch(pluginArgs('codex', '/home/u/qa', ['codegraph'], home)[2], /CodeGraph/);
    assert.deepEqual(lines(pluginArgs('codex', '/home/u/qa', ['codegraph'], home)), []);
    // command found, plugin on, nothing registered by the person
    fakeCommand(bin, 'codegraph');
    assert.ok(hasPlugin(pluginArgs('claude', '/home/u/qa', ['codegraph'], home)));
    assert.ok(!hasPlugin(pluginArgs('claude', '/home/u/qa', [], home)), 'only when the project turned it on');
    const codex = pluginArgs('codex', '/home/u/qa', ['codegraph'], home);
    assert.deepEqual(codex.slice(0, 2), ['--no-daemon', '-c']);
    assert.match(codex[2], /^developer_instructions=.*CodeGraph .*projectPath/);
    assert.doesNotMatch(codex[2], /["\n%]/);
    assert.ok(codex.includes('mcp_servers.codegraph.command="codegraph"'));
    assert.ok(codex.some((a) => a.startsWith('mcp_servers.codegraph.args=') && a.includes('--no-telemetry')));
    assert.ok(codex.includes('mcp_servers.codegraph.env={ CODEGRAPH_TELEMETRY = "0", DO_NOT_TRACK = "1" }'));
    assert.deepEqual(pluginArgs('codex', '/home/u/qa', [], home).filter((a) => /codegraph/i.test(a)), []);
    // the person's own config already has the server: Moki does not load a second one
    writeFileSync(join(home, '.claude.json'), '{ not json');
    assert.ok(hasPlugin(pluginArgs('claude', '/home/u/qa', ['codegraph'], home)), 'an unreadable file counts as not registered');
    writeFileSync(join(home, '.claude.json'), JSON.stringify({ mcpServers: { other: {} } }));
    assert.ok(hasPlugin(pluginArgs('claude', '/home/u/qa', ['codegraph'], home)));
    writeFileSync(join(home, '.claude.json'), JSON.stringify({ mcpServers: { codegraph: { command: 'codegraph' } } }));
    assert.ok(!hasPlugin(pluginArgs('claude', '/home/u/qa', ['codegraph'], home)));
    mkdirSync(join(home, '.codex'));
    writeFileSync(join(home, '.codex', 'config.toml'), '[mcp_servers.other]\ncommand = "x"\n');
    assert.ok(lines(pluginArgs('codex', '/home/u/qa', ['codegraph'], home)).length > 0);
    writeFileSync(join(home, '.codex', 'config.toml'), '[mcp_servers.other]\ncommand = "x"\n\n[mcp_servers.codegraph]\ncommand = "codegraph"\n');
    const own = pluginArgs('codex', '/home/u/qa', ['codegraph'], home);
    assert.deepEqual(lines(own), []);
    assert.match(own[2], /CodeGraph .*projectPath/, 'the instruction stays');
  } finally {
    process.env.PATH = path;
    if (codexHome === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = codexHome;
    rmSync(bin, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});

// A project linked to a fresh folder, and a service that records what Moki asks codegraph to do.
function codegraphFixture(id: string, which: (c: string) => string | null, writeAllowed = true) {
  createProject(id, id, root);
  const file = join(root, 'workspace', 'projects', id, 'project.json');
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'qa-repo-')));
  const link = (allowed = writeAllowed): void => writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), repositories: [{ name: 'app', localPath: repo, writeAllowed: allowed, linkedFolder: true }] }));
  const calls: { command: string; args: string[]; env?: Record<string, string> }[] = [];
  const gate = { release: () => {} };
  const svc = createService(root, {
    launch: (): LaunchResult => ({ opened: true, message: 'fake' }),
    openFolder: () => {},
    openPath: () => {},
    which,
    // like `codegraph init`: the index folder appears when it finishes
    runCommand: async (command, args, _timeout, env) => {
      calls.push({ command, args, env });
      await new Promise<void>((done) => { gate.release = done; });
      mkdirSync(join(repo, '.codegraph'));
      return '';
    },
  });
  return { svc, repo, link, calls, gate };
}

const tick = (): Promise<void> => new Promise((done) => setImmediate(done));

const messageOf = (r: { opened: boolean }): string | undefined => ('message' in r ? String(r.message) : undefined); // the chat launch has none

test('plugins per project: codegraph needs a linked folder, indexes it once and reaches only that project\'s launches', async () => {
  const { svc, repo, link, calls, gate } = codegraphFixture('cg1', (c) => (c === 'codegraph' ? '/bin/codegraph' : null));
  try {
    assert.throws(() => svc.setProjectPlugins('cg1', ['codegraph']), /link a folder/);
    link(false);
    assert.throws(() => svc.setProjectPlugins('cg1', ['codegraph']), /writeAllowed/);
    assert.deepEqual((await svc.projects()).find((p) => p.id === 'cg1')?.plugins, [], 'nothing saved when refused');
    link(true);
    assert.deepEqual(svc.setProjectPlugins('cg1', ['codegraph']).plugins, ['codegraph']);
    assert.deepEqual(calls, [{ command: 'codegraph', args: ['init', '--local-only', '--yes', repo], env: { CODEGRAPH_TELEMETRY: '0', DO_NOT_TRACK: '1' } }]);
    svc.setProjectPlugins('cg1', []); // off and on again while the first index is still being built
    svc.setProjectPlugins('cg1', ['codegraph']);
    assert.equal(calls.length, 1, 'a folder being indexed is not started twice');
    gate.release();
    await tick();
    assert.ok(existsSync(join(repo, '.codegraph')));
    assert.match(readFileSync(join(root, 'workspace', 'logs', 'mcp.log'), 'utf8'), /"action":"codegraph-init","project":"cg1","ok":true/);
    svc.setProjectPlugins('cg1', []);
    svc.setProjectPlugins('cg1', ['codegraph']);
    assert.equal(calls.length, 1, 'an existing index is not built again');
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('plugins per project: codegraph without its command is saved, the launch says how to install it, and indexing starts once it is there', async () => {
  let installed = false;
  const { svc, repo, link, calls, gate } = codegraphFixture('cg2', (c) => (c === 'codegraph' && installed ? '/bin/codegraph' : null));
  try {
    link();
    assert.deepEqual(svc.setProjectPlugins('cg2', ['codegraph']).plugins, ['codegraph'], 'not installed is not a refusal');
    assert.equal(calls.length, 0);
    const open = { project: 'cg2', activity: 'open', tool: 'claude', files: [] as string[], language: 'English', note: '' };
    const missing = svc.launch(open);
    assert.equal(missing.opened, true);
    assert.match(String(messageOf(missing)), /^fake codegraph is not installed, so this session runs without the code index\..*npm i -g @colbymchenry\/codegraph/);
    assert.equal(calls.length, 0, 'Moki never installs it');
    installed = true;
    const found = svc.launch(open);
    assert.equal(messageOf(found), 'fake');
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].args, ['init', '--local-only', '--yes', repo]);
    gate.release();
    await tick();
    svc.launch(open);
    assert.equal(calls.length, 1, 'once the index exists the launch does not build it again');
    svc.setProjectPlugins('cg2', []);
    installed = false;
    assert.equal(messageOf(svc.launch(open)), 'fake', 'a project without the plugin gets no notice');
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('plugins per project: codegraphPrepare (the in-app AI terminal) indexes once, returns the install notice when the command is missing, and is silent with the plugin off', async () => {
  let installed = false;
  const { svc, repo, link, calls, gate } = codegraphFixture('cg3', (c) => (c === 'codegraph' && installed ? '/bin/codegraph' : null));
  try {
    link();
    assert.equal(svc.codegraphPrepare('cg3'), '', 'plugin off: nothing');
    svc.setProjectPlugins('cg3', ['codegraph']);
    assert.match(svc.codegraphPrepare('cg3'), /^codegraph is not installed, so this session runs without the code index\..*npm i -g @colbymchenry\/codegraph/);
    assert.equal(calls.length, 0, 'Moki never installs it');
    installed = true;
    assert.equal(svc.codegraphPrepare('cg3'), '');
    assert.equal(calls.length, 1);
    assert.equal(svc.codegraphPrepare('cg3'), '');
    assert.equal(calls.length, 1, 'a folder being indexed is not started twice');
    gate.release();
    await tick();
    assert.equal(svc.codegraphPrepare('cg3'), '');
    assert.equal(calls.length, 1, 'an existing index is not built again');
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('launcher keeps user text out of any shell command line', () => {
  const sh = scriptFor('gemini', ['-i', "it's $(rm -rf ~) `x` ação"], '/home/u/qa', 'QA');
  assert.ok(sh.split('\n').includes("cd '/home/u/qa' || exit 1"));
  assert.ok(sh.split('\n').includes("gemini '-i' 'it'\\''s $(rm -rf ~) `x` ação'"));
  const win = windowsStartArgs('C:\\Program Files\\nodejs\\node.exe', 'C:\\Users\\Júlia\\qa\\run-tool.mjs', 'C:\\t\\open.json', 'Moki - "X"');
  assert.equal(win, '/d /s /c "start "Moki - X" "C:\\Program Files\\nodejs\\node.exe" "C:\\Users\\Júlia\\qa\\run-tool.mjs" "C:\\t\\open.json""');
});

test('install plans: fixed vendor commands per system for every terminal AI; editors are downloaded, not installed', () => {
  assert.deepEqual(installPlan('claude', 'linux'), { file: '/bin/sh', args: ['-c', 'curl -fsSL https://claude.ai/install.sh | bash'], shown: 'curl -fsSL https://claude.ai/install.sh | bash' });
  assert.equal(installPlan('claude', 'win32')?.file, 'powershell.exe');
  assert.equal(installPlan('claude', 'win32')?.shown, 'irm https://claude.ai/install.ps1 | iex');
  assert.equal(installPlan('codex', 'darwin')?.shown, 'npm install -g @openai/codex');
  assert.equal(installPlan('gemini', 'win32')?.shown, 'npm install -g @google/gemini-cli');
  assert.equal(installPlan('cursor-agent', 'linux')?.shown, 'curl https://cursor.com/install -fsS | bash');
  assert.equal(installPlan('cursor-agent', 'win32')?.shown, "irm 'https://cursor.com/install?win32=true' | iex");
  assert.equal(installPlan('antigravity', 'darwin')?.shown, 'curl -fsSL https://antigravity.google/cli/install.sh | bash');
  assert.equal(installPlan('antigravity', 'win32')?.shown, 'irm https://antigravity.google/cli/install.ps1 | iex');
  for (const t of ['cursor', 'vscode', 'chat', 'print'] as ToolKey[]) assert.equal(installPlan(t, 'linux'), null);
  for (const t of Object.values(TOOLS)) if (t.install) assert.match(t.install.docs, /^https:\/\//);
  for (const t of [TOOLS.cursor, TOOLS.vscode]) assert.match(t.download ?? '', /^https:\/\//);
  assert.equal(TOOLS.vscode.mokiExtension, 'supported');
  assert.equal(TOOLS.cursor.mokiExtension, 'unverified');
});

test('install plans: Node.js comes from winget or Homebrew only; the tools installed through npm declare it', () => {
  const found = (c: string) => `/bin/${c}`;
  const none = () => null;
  assert.equal(nodeInstallPlan('win32', found)?.shown, 'winget install --id OpenJS.NodeJS.LTS --exact --source winget');
  assert.equal(nodeInstallPlan('win32', found)?.file, 'powershell.exe');
  assert.equal(nodeInstallPlan('win32', none), null);
  for (const p of ['darwin', 'linux']) {
    assert.deepEqual(nodeInstallPlan(p, found), { file: '/bin/sh', args: ['-c', 'brew install node'], shown: 'brew install node' });
    assert.equal(nodeInstallPlan(p, none), null);
  }
  assert.equal(TOOLS.codex.install?.needs, 'npm');
  assert.equal(TOOLS.gemini.install?.needs, 'npm');
  assert.equal(TOOLS.claude.install?.needs, undefined);
});

// The next three fake a missing tool with an empty PATH. On Windows the lookup also checks the fixed
// install folders under the user profile, so an installed AI is still found: they run on macOS and Linux.
// The Windows side is covered by the install plans above and by the terminal-tab test below (run-tool request).
test('a missing installable tool opens run-tool in the tab; the request carries the tool and one prompt argument', { skip: process.platform === 'win32' }, () => {
  const bin = mkdtempSync(join(tmpdir(), 'qa-empty-'));
  const home = mkdtempSync(join(tmpdir(), 'qa-home-'));
  const root = mkdtempSync(join(tmpdir(), 'qa-root-'));
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, SHELL: process.env.SHELL };
  process.env.PATH = bin; process.env.HOME = home; process.env.SHELL = '/bin/false';
  try {
    const specs: TermSpec[] = [];
    const r = launchInTerminal('claude', 'olá mundo', root, (spec) => { specs.push(spec); return 't1'; });
    assert.equal(r.opened, true);
    assert.equal(specs[0].file, process.execPath);
    assert.equal(specs[0].env?.ELECTRON_RUN_AS_NODE, '1');
    const req = JSON.parse(readFileSync(specs[0].args[1], 'utf8'));
    assert.equal(req.tool, 'claude');
    assert.equal(req.command, 'claude');
    assert.equal(req.args.at(-1), 'olá mundo');
    // Every terminal AI has an install plan now: a missing Gemini opens run-tool too, with its own request.
    const gemini: TermSpec[] = [];
    assert.equal(launchInTerminal('gemini', 'x', root, (spec) => { gemini.push(spec); return 't2'; }).opened, true);
    assert.equal(JSON.parse(readFileSync(gemini[0].args[1], 'utf8')).tool, 'gemini');
  } finally {
    for (const [k, v] of Object.entries(env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    for (const d of [bin, home, root]) rmSync(d, { recursive: true, force: true });
  }
});

test('run-tool: a missing tool shows the instructions and asks; anything but y installs nothing', { skip: process.platform === 'win32' }, () => {
  const bin = mkdtempSync(join(tmpdir(), 'qa-empty-'));
  const dir = mkdtempSync(join(tmpdir(), 'qa-req-'));
  const file = join(dir, 'req.json');
  writeFileSync(file, JSON.stringify({ command: 'claude', args: ['--', 'x'], cwd: dir, title: 'Claude Code', tool: 'claude' }));
  try {
    const r = spawnSync(process.execPath, [join(ROOT, 'desktop', 'run-tool.ts'), file], { input: 'n\n\n', encoding: 'utf8', env: { PATH: bin, HOME: dir, SHELL: '/bin/false' } });
    assert.match(r.stdout, /Installation instructions: https:\/\/code\.claude\.com\/docs\/en\/setup/);
    assert.match(r.stdout, /Install Claude Code\? \[y\/N\]/);
    assert.match(r.stderr, /Not installed/);
    assert.equal(r.status, 1);
  } finally {
    rmSync(bin, { recursive: true, force: true }); rmSync(dir, { recursive: true, force: true });
  }
});

test('run-tool: a missing npm tool offers Node.js first, and says so when it cannot install it', { skip: process.platform === 'win32' || ['/usr/local/bin/npm', '/opt/homebrew/bin/npm', '/opt/homebrew/bin/brew', '/usr/local/bin/brew', '/home/linuxbrew/.linuxbrew/bin/brew'].some(existsSync) }, () => {
  const bin = mkdtempSync(join(tmpdir(), 'qa-empty-'));
  const dir = mkdtempSync(join(tmpdir(), 'qa-req-'));
  const file = join(dir, 'req.json');
  writeFileSync(file, JSON.stringify({ command: 'codex', args: ['x'], cwd: dir, title: 'Codex', tool: 'codex' }));
  try {
    const r = spawnSync(process.execPath, [join(ROOT, 'desktop', 'run-tool.ts'), file], { input: '\n', encoding: 'utf8', env: { PATH: bin, HOME: dir, SHELL: '/bin/false' } });
    assert.match(r.stdout, /Node\.js is not installed/);
    assert.match(r.stdout, /https:\/\/nodejs\.org\/en\/download/);
    assert.match(r.stderr, /cannot install Node\.js/);
    assert.doesNotMatch(r.stdout, /Install .*\[y\/N\]/);
    assert.equal(r.status, 1);
  } finally {
    rmSync(bin, { recursive: true, force: true }); rmSync(dir, { recursive: true, force: true });
  }
});

test('terminal tabs start only the chosen tool, in the framework root, with the prompt as one argument', () => {
  const bin = mkdtempSync(join(tmpdir(), 'qa-bin-'));
  const root = mkdtempSync(join(tmpdir(), 'qa-root-'));
  fakeCommand(bin, 'claude');
  const path = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${path}`;
  try {
    const specs: TermSpec[] = [];
    const r = launchInTerminal('claude', "it's $(rm -rf ~)\nação", root, (spec) => { specs.push(spec); return 't7'; });
    assert.deepEqual(r.terminal, { id: 't7', title: 'Claude Code', tool: 'claude' });
    launchInTerminal('claude', '', root, (spec) => { specs.push(spec); return 't8'; }); // "+" menu: the tool alone
    const plugins = pluginArgs('claude', root);
    // The prompt after "--" (never read as an option); the tab is named after the tool.
    const prompt = [...plugins, '--', "it's $(rm -rf ~) ação"];
    if (process.platform === 'win32') {
      // Windows: the tab runs run-tool with a UTF-8 request file, so the prompt never passes through cmd.exe.
      for (const [spec, args] of [[specs[0], prompt], [specs[1], plugins]] as const) {
        assert.equal(spec.cwd, root);
        assert.equal(spec.env?.ELECTRON_RUN_AS_NODE, '1');
        assert.match(spec.args[0], /run-tool\.(mjs|ts)$/);
        assert.deepEqual(JSON.parse(readFileSync(spec.args[1], 'utf8')), { command: 'claude', args, cwd: root, title: 'Claude Code', tool: 'claude' });
      }
    } else {
      assert.deepEqual(specs, [
        { file: 'claude', args: prompt, cwd: root, title: 'Claude Code', tool: 'claude' },
        { file: 'claude', args: plugins, cwd: root, title: 'Claude Code', tool: 'claude' },
      ] as TermSpec[]);
    }
    assert.throws(() => launchInTerminal('vscode', 'x', root, () => 'never'), /does not run in a terminal/);
  } finally {
    process.env.PATH = path;
    for (const d of [bin, root]) rmSync(d, { recursive: true, force: true });
  }
});

test('UI requests run only service methods and return their errors as messages', async () => {
  const listed = await callService(service, 'projects', []);
  assert.ok(listed.ok);
  assert.ok((listed.value as { id: string }[]).some((p) => p.id === 'acme'));
  for (const method of ['nope', 'constructor', '__proto__', 'toString', 42, null]) {
    assert.deepEqual(await callService(service, method, []), { ok: false, error: 'Unknown action.' }, String(method));
  }
  const failed = await callService(service, 'run', ['nope', RUN]);
  assert.ok(!failed.ok && failed.error && failed.error !== 'Unknown action.');
});

// Settings › My AIs: where each AI is and its version, and the Moki extension of the app's version in the editors.
{
  const BODY = Buffer.from('pretend vsix');
  const SHA = createHash('sha256').update(BODY).digest('hex');
  const NAME = 'moki-9.9.9.vsix'; // the fixture's package.json is 9.9.9
  const found = { claude: true, codex: false, 'cursor-agent': false, gemini: false, antigravity: false, cursor: false, vscode: true, chat: true, print: true };
  const mk = (digest: string | null = SHA, takes = true) => { // takes: the editor really keeps what it installs
    const runs: string[][] = [];
    const urls: string[] = [];
    let extension = '';
    const svc = createService(root, {
      ...noLaunch,
      detectTools: () => found as Record<ToolKey, boolean>,
      which: (command) => `/bin/${command}`,
      fetch: (async (url: string | URL | Request) => {
        const u = String(url);
        urls.push(u);
        if (u.endsWith('/releases/tags/v9.9.9')) return Response.json({ tag_name: 'v9.9.9', assets: [{ name: NAME, size: BODY.length, ...(digest ? { digest: `sha256:${digest}` } : {}) }] });
        return new Response(BODY);
      }) as typeof fetch,
      runCommand: async (command, args) => {
        runs.push([command, ...args]);
        if (args[0] === '--version') return command === 'claude' ? '2.1.0 (Claude Code)\n' : '1.99.0\nabc123\n';
        if (args[0] === '--list-extensions') return `ms-python.python@2026.1.0\n${extension}`;
        if (args[0] === '--install-extension') {
          if (!readFileSync(args[1]).equals(BODY)) return null;
          if (takes) extension = 'orsi88.moki@9.9.9';
          return 'Extension installed.';
        }
        return '';
      },
    });
    return { svc, runs, urls };
  };

  test('my AIs: path and version of the installed tools, nothing run for the missing ones', async () => {
    const { svc, runs } = mk();
    const list = await svc.aiTools();
    assert.deepEqual(list.map((s) => s.id), ['claude', 'codex', 'cursor-agent', 'gemini', 'antigravity', 'cursor', 'vscode']);
    assert.deepEqual(list.find((s) => s.id === 'claude'), { id: 'claude', available: true, path: '/bin/claude', version: '2.1.0 (Claude Code)', extension: '' });
    assert.deepEqual(list.find((s) => s.id === 'codex'), { id: 'codex', available: false, path: '', version: '', extension: '' });
    assert.deepEqual(list.find((s) => s.id === 'vscode'), { id: 'vscode', available: true, path: '/bin/code', version: '1.99.0', extension: '' });
    assert.ok(runs.every(([command]) => command === 'claude' || command === 'code'));
    const info = (await svc.integrations()).find((t) => t.id === 'vscode');
    assert.equal(info?.download, 'https://code.visualstudio.com/Download');
    assert.equal(info?.mokiExtension, 'supported');
  });

  test('my AIs: the Moki extension of the app version is downloaded, verified, installed and the editor opens', async () => {
    const { svc, runs, urls } = mk();
    const r = await svc.installMokiExtension('vscode', 'acme');
    assert.deepEqual(r, { version: '9.9.9', folder: root, installed: true });
    assert.ok(urls[0].endsWith('/repos/Orsi88/moki/releases/tags/v9.9.9'));
    assert.ok(urls.includes(`https://github.com/Orsi88/moki/releases/download/v9.9.9/${NAME}`));
    const install = runs.find((a) => a[1] === '--install-extension');
    assert.deepEqual(install?.slice(0, 2), ['code', '--install-extension']);
    assert.equal(install?.[3], '--force');
    assert.equal(existsSync(install![2]), false); // the download is removed
    assert.ok(runs.some((a) => a[0] === 'code' && a[1] === root));
    // Then the extension's view in that window, with the project picked: its icon is there without searching.
    const opened = runs.findIndex((a) => a[0] === 'code' && a[1] === root);
    assert.deepEqual(runs[opened + 1], ['code', '--open-url', 'vscode://orsi88.moki/open?project=acme']);
    assert.equal((await svc.aiTools()).find((s) => s.id === 'vscode')?.extension, '9.9.9');
  });

  test('IDE shortcut installs once and reuses the matching companion on later opens', async () => {
    const { svc, runs, urls } = mk();
    await svc.openMokiInEditor('vscode', 'acme');
    const downloads = urls.length;
    await svc.openMokiInEditor('vscode', 'acme');
    assert.equal(urls.length, downloads);
    assert.equal(runs.filter((a) => a[1] === '--install-extension').length, 1);
    assert.equal(runs.filter((a) => a[0] === 'code' && a[1] === root).length, 2);
    await assert.rejects(svc.openMokiInEditor('../code', 'acme'), /does not take/);
  });

  test('IDE shortcut: an install the editor does not keep is reported, and the editor is not opened as if ready', async () => {
    const { svc, runs } = mk(SHA, false);
    await assert.rejects(svc.openMokiInEditor('vscode', 'acme'), /did not take the Moki extension 9\.9\.9 \(it lists none\)/);
    assert.equal(runs.filter((a) => a[1] === '--install-extension').length, 1);
    assert.ok(!runs.some((a) => a[0] === 'code' && a[1] === root));
  });

  test('my AIs: only installed editors that take the extension, and only a vsix GitHub vouches for', async () => {
    const { svc, runs } = mk();
    await assert.rejects(svc.installMokiExtension('claude'), /does not take the Moki extension/);
    await assert.rejects(svc.installMokiExtension('../x'), /does not take the Moki extension/);
    await assert.rejects(svc.installMokiExtension('cursor'), /not installed on this computer/);
    await assert.rejects(svc.installMokiExtension('vscode', 'nope'));
    const bad = mk(null);
    await assert.rejects(bad.svc.installMokiExtension('vscode'), /publishes no SHA-256 for moki-9\.9\.9\.vsix/);
    const wrong = mk('0'.repeat(64));
    await assert.rejects(wrong.svc.installMokiExtension('vscode'), /Integrity check failed/);
    assert.deepEqual([...runs, ...bad.runs, ...wrong.runs].filter((a) => a[1] === '--install-extension'), []);
  });

  test('my AIs: in a checkout, the vsix built in release/ is installed without downloading', async () => {
    mkdirSync(join(root, 'release'), { recursive: true });
    writeFileSync(join(root, 'release', NAME), BODY);
    try {
      const { svc, urls, runs } = mk();
      await svc.installMokiExtension('vscode');
      assert.deepEqual(urls, []);
      assert.ok(runs.some((a) => a[1] === '--install-extension' && a[2] === join(root, 'release', NAME)));
      assert.ok(existsSync(join(root, 'release', NAME))); // the built one stays
    } finally { rmSync(join(root, 'release'), { recursive: true, force: true }); }
  });
}

// Finding the AI tools: no detectTools fake, so the real PATH lookup runs, kept 30 s by the service.
test('my AIs: tools are found through PATH, kept while it is the same, and aiTools looks again', async () => {
  const bin = mkdtempSync(join(tmpdir(), 'qa-tools-'));
  const savedPath = process.env.PATH;
  const exe = join(bin, process.platform === 'win32' ? 'claude.cmd' : 'claude');
  writeFileSync(exe, '#!/bin/sh\nexit 0\n');
  chmodSync(exe, 0o755);
  process.env.PATH = bin;
  try {
    const svc = createService(root, { ...noLaunch, runCommand: async () => '1.0.0\n' });
    const claude = async () => (await svc.integrations()).find((t) => t.id === 'claude')?.available;
    assert.equal(await claude(), true);
    assert.equal((await svc.integrations()).find((t) => t.id === 'codex')?.available, false);
    rmSync(exe);
    assert.equal(await claude(), true, 'kept: the folder is not scanned again within 30 s');
    assert.equal((await svc.aiTools()).find((t) => t.id === 'claude')?.available, false, 'aiTools forgets and looks again');
    assert.equal(await claude(), false);
    writeFileSync(exe, '#!/bin/sh\nexit 0\n');
    chmodSync(exe, 0o755);
    assert.equal(await claude(), false, 'still kept');
    process.env.PATH = `${bin}${process.platform === 'win32' ? ';' : ':'}${tmpdir()}`; // a new PATH is a new lookup
    assert.equal(await claude(), true);
  } finally { process.env.PATH = savedPath; rmSync(bin, { recursive: true, force: true }); }
});

test('my AIs: the + menu asks for a fresh look, and integrations() without it keeps the cache', async () => {
  const bin = mkdtempSync(join(tmpdir(), 'qa-tools-'));
  const savedPath = process.env.PATH;
  const exe = join(bin, process.platform === 'win32' ? 'claude.cmd' : 'claude');
  process.env.PATH = bin;
  let reads = 0;
  try {
    // The PATH read installs the tool: it appears after the app started, outside Moki.
    const svc = createService(root, { ...noLaunch, fixPath: () => { reads++; writeFileSync(exe, '#!/bin/sh\nexit 0\n'); chmodSync(exe, 0o755); } });
    const claude = async (fresh?: boolean) => (await svc.integrations(fresh)).find((t) => t.id === 'claude')?.available;
    assert.equal(await claude(), false);
    assert.equal(await claude(false), false, 'not fresh: cached, the PATH is not read');
    assert.equal(reads, 0);
    assert.equal(await claude(true), true, 'fresh: the PATH is read again and the cache forgotten');
    assert.equal(reads, 1);
    assert.equal(await claude('yes' as unknown as boolean), true, 'only true asks for a fresh read');
    assert.equal(reads, 1);
  } finally { process.env.PATH = savedPath; rmSync(bin, { recursive: true, force: true }); }
});

test('my AIs: Copy diagnostic lists where each command was looked for, and copies it', async () => {
  const copied: string[] = [];
  let reads = 0;
  const svc = createService(root, { ...noLaunch, fixPath: () => { reads++; }, which: (c) => (c === 'claude' ? '/opt/bin/claude' : null), copy: (text) => { copied.push(text); } });
  const text = await svc.toolDiagnostic();
  assert.equal(reads, 1, 'the PATH is read again first');
  assert.match(text, /claude: \/opt\/bin\/claude/);
  assert.match(text, /codex: not found/);
  assert.match(text, /node: not found/);
  assert.match(text, /Folders searched/);
  assert.deepEqual(copied, [text]);
});

test('an activity effort level goes to the AI as its own flag; an AI without one starts with its default', () => {
  const sent: { tool: ToolKey; extra: string[] }[] = [];
  const svc = createService(root, { launch: (tool, _p, _r, _pl, extra = []) => { sent.push({ tool, extra }); return { opened: true, message: '' }; }, openFolder: () => {}, openPath: () => {} });
  assert.throws(() => svc.saveActivity({ label: 'Deep', description: '', category: '', kind: 'prompt', target: '', files: 'none', note: '', tags: [], template: 'Think.', effort: 'huge' }), /effort/);
  const own = svc.saveActivity({ label: 'Deep think', description: '', category: '', kind: 'prompt', target: '', files: 'none', note: '', tags: [], template: 'Think hard.', effort: 'max' });
  try {
    assert.equal(own.effort, 'max');
    const req = { project: 'acme', activity: own.id, files: [], language: 'English', note: '' };
    for (const tool of ['claude', 'codex', 'gemini']) svc.launch({ ...req, tool });
    const flags = (tool: string) => sent.find((s) => s.tool === tool)!.extra.slice(-2);
    assert.deepEqual(flags('claude'), ['--effort', 'max']);
    assert.deepEqual(flags('codex'), ['-c', 'model_reasoning_effort="high"'], 'Codex has no max');
    assert.ok(!sent.find((s) => s.tool === 'gemini')!.extra.some((a) => /effort/.test(a)));
    sent.length = 0;
    svc.launch({ ...req, activity: 'review', files: ['us-1.md'], tool: 'claude' });
    assert.ok(!sent[0].extra.includes('--effort'), 'no effort set: the AI default');
  } finally { svc.deleteActivity(own.id); }
});

test('files mentioned with @ go as context: the project files and the linked folder code, checked like the panel ▶', async () => {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'qa-mention-')));
  mkdirSync(join(repo, 'src'), { recursive: true });
  writeFileSync(join(repo, 'src', 'cart.ts'), 'export const total = 1;');
  writeFileSync(join(repo, 'src', 'keys.ts'), `const key = "${'AKIA'}${'ABCDEFGHIJKLMNOP'}";`); // split: the repository's own secret check
  writeFileSync(join(repo, 'src', 'logo.png'), 'png');
  const svc = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {}, pickFolder: async () => repo });
  try {
    await svc.pickFolder();
    const made = svc.createProject('Mention shop', 'minimal', repo, []);
    const req = { project: made.id, activity: 'open', tool: 'print', files: [], language: 'English', note: 'see @@folder/src/cart.ts' };
    const { prompt } = svc.launch({ ...req, context: ['@folder/src/cart.ts'] });
    assert.match(prompt, new RegExp(`Files I point you to as context for this request[^.]*: ${repo.split(sep).join('/')}/src/cart\\.ts\\.`));
    assert.doesNotMatch(svc.launch(req).prompt, /Files I point you to/);
    assert.throws(() => svc.launch({ ...req, context: ['@folder/src/keys.ts'] }), /credential/);
    assert.throws(() => svc.launch({ ...req, context: ['@folder/src/logo.png'] }), /cannot be used this way/);
    assert.throws(() => svc.launch({ ...req, context: ['@folder/../secret.txt'] }), ServiceError);
    assert.throws(() => svc.launch({ ...req, context: Array.from({ length: 21 }, (_, i) => `f${i}.md`) }), /at most 20/);
    rmSync(join(root, 'workspace', 'projects', made.id), { recursive: true, force: true });
  } finally { rmSync(repo, { recursive: true, force: true }); }
});
