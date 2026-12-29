// Accounts of the AI tools: Claude Code and Codex profiles found in the user folder, the active one per AI applied
// to its environment variable and remembered, hiding, new accounts from a safe name. A made-up user folder stands in.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import type { ChildProcess } from 'node:child_process';
import { accountOf, createAiAccounts, isAccountId, listAccounts, parseAuthStatus, type SpawnTool } from '../desktop/ai-accounts.ts';

const jwt = (claims: object) => `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.y`;

function home(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'moki-ai-accounts-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, '.claude'));
  writeFileSync(join(dir, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'main@example.com' } }));
  mkdirSync(join(dir, '.claude-work'));
  writeFileSync(join(dir, '.claude-work', '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'work@example.com' } }));
  writeFileSync(join(dir, '.claude-work', '.credentials.json'), '{}');
  mkdirSync(join(dir, '.codex'));
  writeFileSync(join(dir, '.codex', 'auth.json'), JSON.stringify({ tokens: { id_token: jwt({ email: 'gpt@example.com' }) } }));
  mkdirSync(join(dir, '.codex-cliente'));
  writeFileSync(join(dir, '.claude-file'), 'not a folder');
  mkdirSync(join(dir, '.codexx'));
  return { dir, settings: join(dir, 'moki', 'ai-accounts.json'), legacy: join(dir, 'moki', 'claude-profile.json') };
}

test('ai accounts: the default and every ~/.<tool>-<name> folder of Claude and Codex, named by the account e-mail', (t) => {
  const { dir } = home(t);
  assert.deepEqual(listAccounts('claude', dir, '.claude-work').map((a) => [a.id, a.name, a.signedIn, a.active]), [
    ['.claude', 'main@example.com', true, false], ['.claude-work', 'work@example.com', true, true],
  ]);
  assert.deepEqual(listAccounts('codex', dir, '.codex').map((a) => [a.id, a.name, a.signedIn, a.active]), [
    ['.codex', 'gpt@example.com', true, true], ['.codex-cliente', '.codex-cliente', false, false],
  ]);
  assert.ok(isAccountId('codex', '.codex-a1') && !isAccountId('codex', '.codexx') && !isAccountId('codex', '.claude') && !isAccountId('claude', '../.claude'));
});

test('ai accounts: choosing one sets that AI\'s variable, the default clears it, each AI on its own, kept after a restart', (t) => {
  const { dir, settings } = home(t);
  const env: NodeJS.ProcessEnv = {};
  const accounts = createAiAccounts(dir, settings, env);
  accounts.use('claude', '.claude-work');
  accounts.use('codex', '.codex-cliente');
  assert.equal(env.CLAUDE_CONFIG_DIR, join(dir, '.claude-work'));
  assert.equal(env.CODEX_HOME, join(dir, '.codex-cliente'));
  const later: NodeJS.ProcessEnv = {};
  const again = createAiAccounts(dir, settings, later);
  assert.deepEqual([again.active('claude'), again.active('codex')], ['.claude-work', '.codex-cliente']);
  assert.equal(later.CODEX_HOME, join(dir, '.codex-cliente'));
  accounts.use('codex', '.codex');
  assert.equal(env.CODEX_HOME, undefined);
  assert.equal(env.CLAUDE_CONFIG_DIR, join(dir, '.claude-work'), 'the other AI keeps its account');
  assert.throws(() => accounts.use('codex', '.codex-missing'), /Unknown account/);
  assert.throws(() => accounts.use('gemini', '.gemini'), /no accounts in Moki/);
});

test('ai accounts: the first version\'s Claude choice is kept; an outside folder set by the person is left as it is', (t) => {
  const { dir, settings, legacy } = home(t);
  mkdirSync(join(dir, 'moki'));
  writeFileSync(legacy, JSON.stringify({ profile: '.claude-work' }));
  const env: NodeJS.ProcessEnv = {};
  assert.equal(createAiAccounts(dir, settings, env, legacy).active('claude'), '.claude-work');
  assert.equal(env.CLAUDE_CONFIG_DIR, join(dir, '.claude-work'));
  const outside = { CODEX_HOME: join(tmpdir(), 'elsewhere') };
  const accounts = createAiAccounts(dir, join(dir, 'moki', 'other.json'), outside);
  assert.equal(outside.CODEX_HOME, join(tmpdir(), 'elsewhere'));
  assert.ok(accounts.list().find((g) => g.tool === 'codex')!.accounts.every((a) => !a.active));
  assert.equal(accountOf('codex', dir, undefined), '.codex');
});

test('ai accounts: hiding keeps the folder and never the account in use; a new account is an empty folder, the one in use stays', (t) => {
  const { dir, settings } = home(t);
  const env: NodeJS.ProcessEnv = {};
  const accounts = createAiAccounts(dir, settings, env);
  assert.throws(() => accounts.hide('claude', '.claude', true), /before hiding the one in use/);
  const hidden = accounts.hide('claude', '.claude-work', true).find((g) => g.tool === 'claude')!;
  assert.equal(hidden.accounts.find((a) => a.id === '.claude-work')?.hidden, true);
  assert.ok(existsSync(join(dir, '.claude-work')));
  assert.deepEqual(JSON.parse(readFileSync(settings, 'utf8')).hidden.claude, ['.claude-work']);
  accounts.use('claude', '.claude-work');
  assert.equal(accounts.list().find((g) => g.tool === 'claude')!.accounts.find((a) => a.id === '.claude-work')?.hidden, false, 'using it shows it again');
  const added = accounts.add('codex', '  Trabalho Cliente ').find((g) => g.tool === 'codex')!;
  assert.ok(existsSync(join(dir, '.codex-trabalho-cliente')));
  assert.ok(added.accounts.some((a) => a.id === '.codex-trabalho-cliente'));
  assert.equal(added.accounts.find((a) => a.active)?.id, '.codex', 'signing in to the new account comes next; the account in use stays');
  assert.equal(env.CODEX_HOME, undefined);
  assert.throws(() => accounts.add('codex', 'trabalho cliente'), /already an account/);
  for (const bad of ['', '../..', '***', 42]) assert.throws(() => accounts.add('claude', bad), /letters or numbers/);
});

// What the tools answered on a real computer (Claude Code 2.1, Codex 0.166), trimmed.
test('ai accounts: the tools\' own status read as signed in, signed out, expired or unavailable', () => {
  const now = Date.parse('2026-12-25T12:00:00Z');
  const claude = (o: object) => JSON.stringify({ authMethod: 'claude.ai', apiProvider: 'firstParty', ...o }, null, 2);
  assert.equal(parseAuthStatus('claude', claude({ loggedIn: true, loginExpiresAt: '2027-01-13T19:05:42.077Z' }), now), 'signed-in');
  assert.equal(parseAuthStatus('claude', claude({ loggedIn: true }), now), 'signed-in');
  assert.equal(parseAuthStatus('claude', claude({ loggedIn: false, authMethod: 'none' }), now), 'signed-out');
  assert.equal(parseAuthStatus('claude', claude({ loggedIn: true, loginExpiresAt: '2026-12-01T00:00:00Z' }), now), 'expired');
  assert.equal(parseAuthStatus('claude', `Warning: something\n${claude({ loggedIn: true })}`, now), 'signed-in', 'a line before the JSON');
  for (const odd of ['', 'error: unknown command \'auth\'', '{ broken', claude({})]) assert.equal(parseAuthStatus('claude', odd, now), 'unavailable');
  assert.equal(parseAuthStatus('codex', 'Logged in using ChatGPT\n'), 'signed-in');
  assert.equal(parseAuthStatus('codex', 'WARNING: proceeding, even though we could not create PATH aliases\nNot logged in\n'), 'signed-out');
  for (const odd of ['', 'error: unrecognized subcommand \'status\'']) assert.equal(parseAuthStatus('codex', odd), 'unavailable');
});

// A made-up tool: each start is recorded and answers what the test says, so no real AI runs.
function fakeTools(t: TestContext, answer: (args: string[], env: NodeJS.ProcessEnv) => string | null) {
  const bin = mkdtempSync(join(tmpdir(), 'moki-ai-bin-'));
  t.after(() => rmSync(bin, { recursive: true, force: true }));
  for (const name of ['claude', 'codex']) writeFileSync(join(bin, process.platform === 'win32' ? `${name}.exe` : name), '', { mode: 0o755 });
  const starts: { args: string[]; env: NodeJS.ProcessEnv; child: ChildProcess; stdin: string }[] = [];
  const start: SpawnTool = (_file, args, env) => {
    const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(), pid: undefined, kill: () => { child.emit('close', null); return true; } }) as unknown as ChildProcess;
    const record = { args, env, child, stdin: '' };
    child.stdin!.on('data', (d: Buffer) => { record.stdin += d.toString(); });
    starts.push(record);
    const out = answer(args, env);
    if (out !== null) setImmediate(() => { (child.stdout as PassThrough).write(out); child.emit('close', 0); });
    return child;
  };
  return { env: { PATH: bin, PATHEXT: '.EXE' } as NodeJS.ProcessEnv, starts, start };
}

test('ai accounts: the status is asked with that account\'s profile, kept a while, and unavailable without the tool', async (t) => {
  const { dir, settings } = home(t);
  const tools = fakeTools(t, (_args, env) => JSON.stringify({ loggedIn: env.CLAUDE_CONFIG_DIR === join(dir, '.claude-work') }));
  const accounts = createAiAccounts(dir, settings, tools.env, undefined, tools.start);
  assert.equal((await accounts.status('claude', '.claude-work')).state, 'signed-in');
  assert.equal((await accounts.status('claude', '.claude')).state, 'signed-out');
  assert.equal(tools.starts[1].env.CLAUDE_CONFIG_DIR, undefined, 'the default profile runs without the variable');
  assert.deepEqual(tools.starts[0].args, ['auth', 'status', '--json']);
  await accounts.status('claude', '.claude-work');
  assert.equal(tools.starts.length, 2, 'kept');
  await accounts.status('claude', '.claude-work', true);
  assert.equal(tools.starts.length, 3, 'asked again on request');
  await assert.rejects(accounts.status('claude', '../x'), /Unknown account/);
  const none = createAiAccounts(dir, settings, {}, undefined, tools.start);
  assert.equal((await none.status('codex', '.codex')).state, 'unavailable', 'no tool on the PATH is never "signed out"');
});

test('ai accounts: signing in runs the tool\'s login for that account, keeps the one in use, takes a code and can be cancelled', async (t) => {
  const { dir, settings } = home(t);
  const tools = fakeTools(t, (args) => (args[0] === 'login' && args.length === 1 ? null : 'Not logged in'));
  const accounts = createAiAccounts(dir, settings, tools.env, undefined, tools.start);
  accounts.add('codex', 'novo');
  accounts.login('codex', '.codex-novo');
  const login = tools.starts.at(-1)!;
  assert.deepEqual(login.args, ['login']);
  assert.equal(login.env.CODEX_HOME, join(dir, '.codex-novo'));
  assert.equal(accounts.active('codex'), '.codex');
  (login.child.stdout as PassThrough).write('Open this page to sign in: https://auth.example.com/oauth?state=x\n');
  await new Promise((r) => setImmediate(r));
  const running = await accounts.status('codex', '.codex-novo');
  assert.equal(running.login?.url, 'https://auth.example.com/oauth?state=x');
  accounts.login('codex', '.codex-novo');
  assert.equal(tools.starts.filter((s) => s.args.length === 1).length, 1, 'one sign-in at a time per account');
  assert.throws(() => accounts.loginCode('codex', '.codex-novo', 'a b; rm'), /Paste the code/);
  accounts.loginCode('codex', '.codex-novo', ' abc-123#XYZ ');
  assert.equal(login.stdin, 'abc-123#XYZ\n');
  accounts.cancelLogin('codex', '.codex-novo');
  assert.equal((await accounts.status('codex', '.codex-novo')).login, undefined);
  assert.throws(() => accounts.loginCode('codex', '.codex-novo', 'abcd'), /No sign-in is running/);
});

test('ai accounts: a status that never answers is unavailable after the wait, never "signed out"', async (t) => {
  const { dir, settings } = home(t);
  const tools = fakeTools(t, () => null); // the tool starts and says nothing
  const killed: ChildProcess[] = [];
  const start: SpawnTool = (file, args, env) => {
    const child = tools.start(file, args, env);
    Object.assign(child, { kill: () => { killed.push(child); return true; } }); // a real process closes later, not inside kill()
    return child;
  };
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const accounts = createAiAccounts(dir, settings, tools.env, undefined, start);
  const pending = accounts.status('claude', '.claude');
  t.mock.timers.tick(20_000);
  assert.equal((await pending).state, 'unavailable');
  assert.equal(killed.length, 1, 'the silent tool is stopped');
});
