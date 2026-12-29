// Chat protocols, process lifecycle and project isolation; scripts stand in for real, billable AI tools.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { claudeAdapter, codexAdapter, createChatSession, npmShim, toolSummary, type ChatEvent, type ChatSession } from '../desktop/chat.ts';
import { createConversations } from '../desktop/chat-conversations.ts';
import { chatModel, chatModels } from '../desktop/chat-models.ts';
import { chatFileRefs, resolveChatFile } from '../desktop/chat-files.ts';
import { keepChatImage, newChatImages } from '../desktop/chat-images.ts';
import { IMAGE_LIMIT } from '../desktop/fs-guard.ts';
import { CHATS_DIR, chatAssetsDir, chatTranscript, isChatId, listChats, newChat, readChat, removeChat, saveChat } from '../desktop/chat-store.ts';
import { isArtifactUrl, isViewerUrl, viewerBounds } from '../desktop/artifact-viewer.ts';
import { createService } from '../desktop/service.ts';
import { searchWorkspace, searchWorkspaceExpanded } from '../desktop/search.ts';
import { createProject, buildStartPrompt } from '../scripts/lib/core.ts';
import { CHAT_ANSWER_GUIDE } from '../scripts/lib/chat-guide.ts';
import { ROOT, readJson, setWorkspaceDir } from '../scripts/lib/repo.mjs';
import { validateSchema } from '../scripts/lib/schema.mjs';

const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };
const emit = "const emit=x=>process.stdout.write(JSON.stringify(x)+'\\n');";
const reader = "require('node:readline').createInterface({input:process.stdin}).on('line',line=>{const message=JSON.parse(line).message.content;";
const init = "emit({type:'system',subtype:'init',session_id:'session-1'});";
const text = "emit({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text:message}}});";
const result = "emit({type:'result',subtype:'success'});";
const echo = `${emit}${init}${reader}${text}${result}});`;
const delay = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

async function until(check: () => boolean, timeout = 7000) {
  const end = Date.now() + timeout;
  while (!check()) { if (Date.now() > end) throw new Error('Chat test timed out.'); await delay(15); }
}
function temp(t: TestContext) {
  const base = realpathSync(tmpdir());
  const dir = mkdtempSync(join(base, 'moki-chat-test-'));
  t.after(async () => {
    const rel = relative(base, realpathSync(dir));
    assert.ok(rel && !rel.startsWith('..') && !isAbsolute(rel));
    // Windows releases the child's current directory asynchronously, and later still when the whole suite loads the
    // machine. Let its close event run between attempts (up to about 5 s).
    for (let attempt = 0; ; attempt++) {
      try { rmSync(dir, { recursive: true, force: true }); break; }
      catch (e) { if (attempt === 10) throw e; await delay(500); }
    }
  });
  return dir;
}
function rig(t: TestContext, script = echo, resume?: string, command?: (args: string[], n: number) => string) {
  const events: ChatEvent[] = [], starts: string[][] = [], setup: boolean[] = [];
  const session = createChatSession({ file: process.execPath, adapter: claudeAdapter, cwd: process.cwd(), env, sessionId: resume,
    setup: ({ lost }) => { setup.push(lost); return { contextFile: 'context.md', extra: [] }; },
    onEvent: (event) => events.push(event),
    command: (args) => { starts.push(args); return { file: process.execPath, args: ['-e', command?.(args, starts.length) ?? script] }; },
  });
  t.after(() => session.close());
  return { session, events, starts, setup, turns: () => events.filter((event) => event.kind === 'turn-end') };
}

test('chat: fixed Claude flags, UTF-8 stdin messages, resume and project arguments', () => {
  const args = claudeAdapter.args({ resume: 'session-1', contextFile: 'a path/context.md', extra: ['--mcp-config', 'mcp.json'], effort: 'high' });
  assert.ok(args.includes('--include-partial-messages') && args.includes('--dangerously-skip-permissions'));
  assert.equal(args[args.indexOf('--resume') + 1], 'session-1');
  assert.equal(args[args.indexOf('--append-system-prompt-file') + 1], 'a path/context.md');
  assert.deepEqual(args.slice(-2), ['--mcp-config', 'mcp.json']);
  assert.ok(!claudeAdapter.args({ contextFile: 'c.md', extra: [] }).includes('--resume'));
  const message = 'ação\n"quoted" & %PATH% $(command)';
  assert.equal(JSON.parse(claudeAdapter.encode(message)).message.content, message);
  assert.ok(!args.includes(message));
});

test('chat: the recorded Claude stream shapes yield text, tool progress and turn outcomes', () => {
  // Synthetic values, preserving the event shapes captured from Claude Code 2.1.327.
  const stream = [
    { type: 'system', subtype: 'init', session_id: 'session-1' },
    { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'be' } } },
    { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'ta' } } },
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'read-1', name: 'Read', input: { file_path: 'inbox/note.txt' } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'read-1', is_error: false }] } },
    { type: 'result', subtype: 'success', is_error: false, result: 'beta' },
  ];
  assert.deepEqual(stream.flatMap((line) => claudeAdapter.parse(JSON.stringify(line))), [
    { kind: 'session', id: 'session-1' }, { kind: 'text', delta: 'be' }, { kind: 'text', delta: 'ta' },
    { kind: 'tool', id: 'read-1', name: 'Read', summary: 'inbox/note.txt' }, { kind: 'tool-done', id: 'read-1', ok: true }, { kind: 'turn-end', ok: true },
  ]);
  assert.deepEqual(claudeAdapter.parse('{bad'), []);
  assert.deepEqual(claudeAdapter.parse(JSON.stringify({ ...stream[1], parent_tool_use_id: 'subagent-1' })), []);
  assert.deepEqual(claudeAdapter.parse(JSON.stringify({ type: 'rate_limit_event' })), []);
  assert.deepEqual(claudeAdapter.parse(JSON.stringify({ type: 'result', subtype: 'error', result: 'not logged in' })), [{ kind: 'turn-end', ok: false, error: 'not logged in' }]);
  assert.equal(toolSummary({ command: 'npm\n test' }), 'npm test');
  assert.equal(toolSummary({ prompt: 'x'.repeat(200) }).length, 120);
});

test('chat: two turns share one process, messages stay on stdin and overlapping sends are refused', async (t) => {
  const r = rig(t);
  r.session.send('ação\nfirst');
  assert.throws(() => r.session.send('overlap'), /Wait/);
  await until(() => r.turns().length === 1);
  r.session.send('second');
  await until(() => r.turns().length === 2);
  assert.equal(r.starts.length, 1);
  assert.equal(r.events.filter((e) => e.kind === 'text').map((e) => e.delta).join('|'), 'ação\nfirst|second');
  assert.ok(!r.session.busy());
  assert.equal(r.session.sessionId(), 'session-1');
});

test('chat: stopping a turn resumes its session on the next send', async (t) => {
  const r = rig(t, `${emit}${init}${reader}${text}if(message!=='wait'){${result}}});`);
  r.session.send('wait');
  await until(() => r.events.some((e) => e.kind === 'text'));
  r.session.stop();
  await until(() => r.turns().length === 1);
  assert.deepEqual(r.turns()[0], { kind: 'turn-end', ok: false, error: 'stopped' });
  r.session.send('continue');
  await until(() => r.turns().length === 2);
  assert.equal(r.starts[1][r.starts[1].indexOf('--resume') + 1], 'session-1');
});

test('chat: a lost resumed session retries once with the transcript, even after init', async (t) => {
  const lost = `${emit}${init}process.stderr.write('No conversation found with session ID old');process.exit(1);`;
  const r = rig(t, echo, 'old-session', (_args, n) => n === 1 ? lost : echo);
  r.session.send('retained message');
  await until(() => r.turns().length === 1);
  assert.deepEqual(r.setup, [false, true]);
  assert.ok(!r.starts[1].includes('--resume'));
  assert.deepEqual(r.events.filter((e) => e.kind === 'text'), [{ kind: 'text', delta: 'retained message' }]);
  assert.equal(r.turns()[0].kind, 'turn-end');
  assert.ok(r.turns()[0].kind === 'turn-end' && r.turns()[0].ok);
});

test('chat: stderr failures finish once, ordinary resumed errors do not wait for process exit', async (t) => {
  const r = rig(t, `${emit}${init}${reader}emit({type:'result',subtype:'error',result:'quota exceeded'});});`, 'session-1');
  r.session.send('hello');
  await until(() => r.turns().length === 1);
  assert.deepEqual(r.turns()[0], { kind: 'turn-end', ok: false, error: 'quota exceeded' });
  const dead = rig(t, "process.stderr.write('not logged in\\n');process.exit(2)");
  dead.session.send('hello');
  await until(() => dead.turns().length === 1);
  assert.match(JSON.stringify(dead.turns()), /not logged in/);
});

test('chat: incomplete stdout chunks and the last line without a newline are processed', async (t) => {
  const script = "process.stdin.once('data',()=>{process.stdout.write('{\"type\":\"res');setTimeout(()=>process.stdout.end('ult\",\"subtype\":\"success\"}'),20);process.stdin.destroy();});";
  const r = rig(t, script);
  r.session.send('hello');
  await until(() => r.turns().length === 1);
  assert.deepEqual(r.turns(), [{ kind: 'turn-end', ok: true }]);
});

test('chat: close is final, stops busy state and suppresses later events', async (t) => {
  const r = rig(t);
  r.session.send('hello');
  r.session.close();
  const count = r.events.length;
  await delay(100);
  assert.equal(r.events.length, count);
  assert.equal(r.session.busy(), false);
  assert.throws(() => r.session.send('again'), /closed/);
});

test('chat: missing sessions never start an unbounded retry loop', async (t) => {
  const r = rig(t, `${emit}${init}process.stderr.write('No conversation found with session ID old');process.exit(1);`, 'old-session');
  r.session.send('hello');
  await until(() => r.turns().length === 1);
  assert.equal(r.starts.length, 2);
  assert.ok(r.turns()[0].kind === 'turn-end' && !r.turns()[0].ok);
});

// A stand-in for codex exec: reads the whole message from stdin, answers with it and exits (one process per message).
const codexEmit = "const emit=x=>process.stdout.write(JSON.stringify(x)+'\\n');";
const codexEcho = `${codexEmit}let input='';process.stdin.setEncoding('utf8');process.stdin.on('data',c=>input+=c);process.stdin.on('end',()=>{`
  + "emit({type:'thread.started',thread_id:'thread-1'});emit({type:'turn.started'});"
  + "emit({type:'item.completed',item:{id:'item_0',type:'agent_message',text:input}});emit({type:'turn.completed',usage:{}});});";
function codexRig(t: TestContext, script = codexEcho, resume?: string, command?: (args: string[], n: number) => string) {
  const contextFile = join(temp(t), 'context.md');
  writeFileSync(contextFile, 'Project: acme\n', 'utf8');
  const events: ChatEvent[] = [], starts: string[][] = [], setup: boolean[] = [];
  const session = createChatSession({ file: process.execPath, adapter: codexAdapter, cwd: process.cwd(), env, sessionId: resume,
    setup: ({ lost }) => { setup.push(lost); return { contextFile, extra: ['--no-daemon'] }; },
    onEvent: (event) => events.push(event),
    command: (args) => { starts.push(args); return { file: process.execPath, args: ['-e', command?.(args, starts.length) ?? script] }; },
  });
  t.after(() => session.close());
  return { session, events, starts, setup,
    texts: () => events.flatMap((e) => e.kind === 'text' ? [e.delta] : []), turns: () => events.filter((e) => e.kind === 'turn-end') };
}
const CONTEXT = '<project-context>\nProject: acme\n</project-context>\n\n';

test('chat: fixed Codex flags, global options before exec, resume by session and the message on stdin', () => {
  const fresh = codexAdapter.args({ contextFile: 'c.md', extra: ['--no-daemon', '-c', 'mcp_servers.moki.command="node"'], effort: 'max' });
  assert.deepEqual(fresh.slice(0, 3), ['--no-daemon', '-c', 'mcp_servers.moki.command="node"']);
  assert.ok(fresh.indexOf('model_reasoning_effort=xhigh') < fresh.indexOf('exec'));
  assert.ok(fresh.includes('--json') && fresh.includes('--dangerously-bypass-approvals-and-sandbox') && !fresh.includes('resume'));
  assert.equal(fresh.at(-1), '-');
  const resumed = codexAdapter.args({ resume: 'thread-1', contextFile: 'c.md', extra: [] });
  assert.deepEqual(resumed.slice(0, 2), ['exec', 'resume']);
  assert.deepEqual(resumed.slice(-2), ['thread-1', '-']);
  const message = 'ação\n"quoted" & %PATH% $(command)';
  assert.equal(codexAdapter.encode(message), message);
  assert.equal(codexAdapter.encode(message, 'Project: acme\n'), `${CONTEXT}${message}`);
  assert.ok(!fresh.includes(message));
});

test('chat: the recorded Codex event shapes yield whole messages, tool progress and turn outcomes', () => {
  // Synthetic values, preserving the event shapes captured from codex-cli 0.166.
  const stream = [
    { type: 'thread.started', thread_id: 'thread-1' },
    { type: 'turn.started' },
    { type: 'item.completed', item: { id: 'item_0', type: 'agent_message', text: 'Running it.' } },
    { type: 'item.started', item: { id: 'item_1', type: 'command_execution', command: 'npm\n test', aggregated_output: '', exit_code: null, status: 'in_progress' } },
    { type: 'item.completed', item: { id: 'item_1', type: 'command_execution', command: 'npm\n test', aggregated_output: 'ok', exit_code: 0, status: 'completed' } },
    { type: 'item.completed', item: { id: 'item_2', type: 'reasoning', text: 'hidden' } },
    { type: 'item.completed', item: { id: 'item_3', type: 'agent_message', text: 'OK' } },
    { type: 'turn.completed', usage: { input_tokens: 1 } },
  ];
  assert.deepEqual(stream.flatMap((line) => codexAdapter.parse(JSON.stringify(line))), [
    { kind: 'session', id: 'thread-1' }, { kind: 'text', delta: 'Running it.', whole: true },
    { kind: 'tool', id: 'item_1', name: 'Shell', summary: 'npm test' },
    { kind: 'tool', id: 'item_1', name: 'Shell', summary: 'npm test' }, { kind: 'tool-done', id: 'item_1', ok: true },
    { kind: 'text', delta: 'OK', whole: true }, { kind: 'turn-end', ok: true },
  ]);
  assert.deepEqual(codexAdapter.parse(JSON.stringify({ type: 'item.completed', item: { id: 'f', type: 'file_change', changes: [{ path: 'notes/a.md', kind: 'add' }], status: 'completed' } })),
    [{ kind: 'tool', id: 'f', name: 'Edit', summary: 'notes/a.md' }, { kind: 'tool-done', id: 'f', ok: true }]);
  assert.deepEqual(codexAdapter.parse(JSON.stringify({ type: 'item.completed', item: { id: 'c', type: 'command_execution', command: 'x', exit_code: 1, status: 'failed' } }))[1],
    { kind: 'tool-done', id: 'c', ok: false });
  assert.deepEqual(codexAdapter.parse(JSON.stringify({ type: 'turn.failed', error: { message: 'usage limit' } })), [{ kind: 'turn-end', ok: false, error: 'usage limit' }]);
  assert.deepEqual(codexAdapter.parse('{bad'), []);
  assert.ok(codexAdapter.lost('Error: thread/resume: thread/resume failed: no rollout found for thread id 0000 (code -32600)'));
});

test('chat: Codex runs one process per message, resumes its session and sends the context only to a new session', async (t) => {
  const r = codexRig(t);
  r.session.send('ação first');
  await until(() => r.turns().length === 1);
  assert.ok(!r.session.busy());
  r.session.send('second');
  await until(() => r.turns().length === 2);
  assert.equal(r.starts.length, 2);
  assert.ok(!r.starts[0].includes('resume'));
  assert.deepEqual(r.starts[1].slice(-2), ['thread-1', '-']);
  assert.deepEqual(r.texts(), [`${CONTEXT}ação first`, 'second']);
  assert.equal(r.session.sessionId(), 'thread-1');
});

test('chat: a lost Codex session starts over once with the context and the same message', async (t) => {
  const lost = "process.stdin.resume();process.stdin.on('end',()=>{process.stderr.write('Error: thread/resume: thread/resume failed: no rollout found for thread id old');process.exit(1);});";
  const r = codexRig(t, codexEcho, 'old-thread', (_args, n) => n === 1 ? lost : codexEcho);
  r.session.send('retained');
  await until(() => r.turns().length === 1);
  assert.deepEqual(r.setup, [false, true]);
  assert.ok(r.starts[0].includes('resume') && !r.starts[1].includes('resume'));
  assert.deepEqual(r.texts(), [`${CONTEXT}retained`]);
  assert.ok(r.turns()[0].kind === 'turn-end' && r.turns()[0].ok);
});

test('chat: stopping a Codex answer ends the turn and the next message resumes the session', async (t) => {
  const hang = `${codexEmit}process.stdin.resume();process.stdin.on('end',()=>{emit({type:'thread.started',thread_id:'thread-1'});setInterval(()=>{},1000);});`;
  const r = codexRig(t, codexEcho, undefined, (_args, n) => n === 1 ? hang : codexEcho);
  r.session.send('wait');
  await until(() => r.events.some((e) => e.kind === 'session'));
  r.session.stop();
  await until(() => r.turns().length === 1);
  assert.deepEqual(r.turns()[0], { kind: 'turn-end', ok: false, error: 'stopped' });
  r.session.send('continue');
  await until(() => r.turns().length === 2);
  assert.deepEqual(r.starts[1].slice(-2), ['thread-1', '-']);
});

// A session the test drives by hand: what the AI says is whatever the test emits.
function handSession(onSend: () => void = () => {}) {
  let emit: (event: ChatEvent) => void = () => {};
  let working = false;
  const factory = (_record: unknown, onEvent: (event: ChatEvent) => void): ChatSession => {
    emit = (event) => { if (event.kind === 'turn-end') working = false; onEvent(event); };
    return { send: () => { onSend(); working = true; }, stop: () => {}, close: () => {}, busy: () => working, sessionId: () => undefined };
  };
  return { factory, emit: (event: ChatEvent) => emit(event) };
}

test('chat conversations: text after a tool call starts its own paragraph; an answer of tools only is not "stopped"', (t) => {
  const dir = temp(t);
  const conversations = createConversations();
  const hand = handSession();
  const id = conversations.send(dir, undefined, 'claude', 'read it', hand.factory).record.id;
  for (const event of [{ kind: 'text', delta: 'Let me read' }, { kind: 'text', delta: ' the file.' }, { kind: 'tool', id: 't1', name: 'Read', summary: 'a.md' },
    { kind: 'tool-done', id: 't1', ok: true }, { kind: 'text', delta: 'It says X.' }, { kind: 'turn-end', ok: true }] as ChatEvent[]) hand.emit(event);
  assert.equal(readChat(dir, id).messages[1].text, 'Let me read the file.\n\nIt says X.');
  const second = handSession();
  const quiet = conversations.send(dir, undefined, 'claude', 'write it', second.factory).record.id;
  for (const event of [{ kind: 'tool', id: 'w1', name: 'Write', summary: 'b.md' }, { kind: 'tool-done', id: 'w1', ok: true }, { kind: 'turn-end', ok: true }] as ChatEvent[]) second.emit(event);
  conversations.close(dir);
  assert.equal(conversations.state(dir, quiet).record.messages[1].error, undefined);
});

test('chat conversations: an answer that ends tells it once (a notice), with its error; the person\'s own stop does not', (t) => {
  const dir = temp(t);
  const told: [string, string][] = [];
  const conversations = createConversations(undefined, undefined, (_dir, record, error) => told.push([record.messages.at(-1)?.text ?? '', error]));
  const hand = handSession();
  conversations.send(dir, undefined, 'claude', 'review it', hand.factory);
  hand.emit({ kind: 'text', delta: 'Done.' } as ChatEvent);
  assert.deepEqual(told, [], 'nothing while it answers');
  hand.emit({ kind: 'turn-end', ok: true } as ChatEvent);
  const failing = handSession();
  conversations.send(dir, undefined, 'claude', 'again', failing.factory);
  failing.emit({ kind: 'turn-end', ok: false, error: 'Not logged in' } as ChatEvent);
  const stopped = handSession();
  conversations.send(dir, undefined, 'claude', 'long', stopped.factory);
  stopped.emit({ kind: 'turn-end', ok: false, error: 'stopped' } as ChatEvent);
  conversations.close(dir);
  assert.deepEqual(told, [['Done.', ''], ['', 'Not logged in']]);
});

test('chat conversations: leaving a workspace ends only the idle ones; an answer still coming finishes and is saved', (t) => {
  const dir = temp(t);
  const conversations = createConversations();
  const answering = handSession();
  const idle = handSession();
  const busyId = conversations.send(dir, undefined, 'claude', 'long task', answering.factory).record.id;
  const idleId = conversations.send(dir, undefined, 'claude', 'quick', idle.factory).record.id;
  idle.emit({ kind: 'turn-end', ok: true } as ChatEvent);
  assert.deepEqual(conversations.busyDirs(), [dir]);
  conversations.closeIdle();
  assert.equal(conversations.state(dir, busyId).busy, true, 'still answering after the switch');
  assert.equal(conversations.state(dir, idleId).busy, false);
  answering.emit({ kind: 'text', delta: 'Done.' } as ChatEvent);
  answering.emit({ kind: 'turn-end', ok: true } as ChatEvent);
  assert.equal(readChat(dir, busyId).messages[1].text, 'Done.');
  assert.equal(readChat(dir, busyId).messages[1].error, undefined, 'not marked stopped');
  assert.deepEqual(conversations.busyDirs(), []);
});

test('chat files: references an answer writes, resolved in the project; gone, other projects and outside are told apart', (t) => {
  const root = temp(t);
  const projects = join(root, 'workspace', 'projects');
  mkdirSync(join(projects, 'demo', 'runs', 'r1', 'outputs'), { recursive: true });
  mkdirSync(join(projects, 'other', 'context'), { recursive: true });
  writeFileSync(join(projects, 'demo', 'runs', 'r1', 'outputs', 'vendas.png'), 'png');
  writeFileSync(join(projects, 'other', 'context', 'secret.md'), '# secret');
  const answer = `Saved \`runs/r1/outputs/vendas.png\`, also ![chart](runs/r1/outputs/vendas.png) and ${join(projects, 'demo', 'runs', 'r1', 'outputs', 'vendas.png')}.`
    + ' Old one: runs/r0/outputs/old.png. See workspace/projects/other/context/secret.md and https://example.com/a.png.';
  const refs = chatFileRefs(answer);
  assert.ok(!refs.some((r) => r.startsWith('https://')), 'web addresses are not files');
  const files = refs.map((ref) => resolveChatFile(projects, 'demo', 'workspace', ref));
  const ok = files.filter((f) => f.status === 'ok');
  assert.ok(ok.length >= 2 && ok.every((f) => f.path === 'runs/r1/outputs/vendas.png' && f.image && f.name === 'vendas.png'));
  assert.deepEqual(files.find((f) => f.name === 'old.png')?.status, 'missing');
  assert.deepEqual(files.find((f) => f.name === 'secret.md')?.status, 'other-project');
  assert.equal(resolveChatFile(projects, 'demo', 'workspace', join(projects, 'other', 'context', 'secret.md')).status, 'other-project');
  assert.equal(resolveChatFile(projects, 'demo', 'workspace', '../../outside.txt').status, 'outside');
  assert.equal(resolveChatFile(projects, 'demo', 'workspace', join(root, 'elsewhere.txt')).status, 'outside');
});

test('chat attachments: kept apart from the text, given to the AI by full path, and a message may be only attachments', (t) => {
  const dir = temp(t);
  const conversations = createConversations();
  const got: string[] = [];
  const hand = handSession();
  const factory = (record: unknown, onEvent: (event: ChatEvent) => void) => {
    const session = hand.factory(record, onEvent);
    return { ...session, send: (text: string) => { got.push(text); session.send(text); } };
  };
  const id = conversations.send(dir, undefined, 'claude', '', factory, undefined, ['temporary/attachments/print.png']).record.id;
  const saved = readChat(dir, id);
  assert.deepEqual([saved.messages[0].text, saved.messages[0].attachments], ['', ['temporary/attachments/print.png']]);
  assert.equal(saved.title, 'print.png');
  assert.match(got[0], /^Attached files \(read them before answering\):\n- .*temporary[\\/]attachments[\\/]print\.png$/);
  assert.throws(() => conversations.send(dir, undefined, 'claude', '  ', handSession().factory), /Write a message first/);
});

test('chat images: a generated image belongs to its conversation and survives source cleanup and project relocation', (t) => {
  const root = temp(t), project = join(root, 'project'), home = join(root, 'home with spaces');
  const thread = join(home, '.codex', 'generated_images', 'thread-1');
  mkdirSync(project); mkdirSync(thread, { recursive: true });
  const source = join(thread, 'orange (1).png');
  const ref = pathToFileURL(source).href;
  const record = newChat('codex');
  record.sessionId = 'thread-1';
  record.messages = [{ role: 'assistant', at: record.created, text: `Here is [the orange](<${ref}>).` }];
  saveChat(project, record);
  writeFileSync(source, 'image bytes');
  assert.deepEqual(chatFileRefs(record.messages[0].text), [decodeURI(ref)]);
  const imageRef = chatFileRefs(record.messages[0].text)[0];
  const kept = keepChatImage(project, record, imageRef, home, {});
  assert.ok(kept);
  assert.ok(kept.startsWith(`${CHATS_DIR}/${record.id}/`));
  assert.equal(readFileSync(join(project, kept), 'utf8'), 'image bytes');
  assert.equal(keepChatImage(project, record, imageRef, home, {}), kept);
  rmSync(source);
  const moved = join(root, 'moved');
  cpSync(project, moved, { recursive: true });
  assert.equal(keepChatImage(moved, readChat(moved, record.id), imageRef, '/no-longer-the-active-profile', {}), kept);
  assert.equal(readFileSync(join(moved, kept), 'utf8'), 'image bytes');
  removeChat(moved, record.id);
  assert.ok(!existsSync(chatAssetsDir(moved, record.id)));
  assert.deepEqual(listChats(moved), []);
  assert.ok(existsSync(join(project, kept)), 'removing one copy of the project leaves the other alone');
});

test('chat images: other sessions, arbitrary files, user-only references and oversized outputs are not imported', (t) => {
  const root = temp(t), project = join(root, 'project'), home = join(root, 'home');
  const thread = join(home, '.codex', 'generated_images', 'thread-1');
  const other = join(home, '.codex', 'generated_images', 'thread-2');
  mkdirSync(project); mkdirSync(thread, { recursive: true }); mkdirSync(other);
  const record = newChat('codex');
  record.sessionId = 'thread-1';
  const own = join(thread, 'orange.png'), foreign = join(other, 'orange.png'), arbitrary = join(root, 'private.png');
  const big = join(thread, 'too-large.png'), empty = join(thread, 'empty.png'), missing = join(thread, 'missing.png');
  for (const file of [own, foreign, arbitrary]) writeFileSync(file, 'image');
  writeFileSync(big, Buffer.alloc(IMAGE_LIMIT + 1)); writeFileSync(empty, '');
  record.messages = [{ role: 'user', at: record.created, text: `\`${own}\`` },
    { role: 'assistant', at: record.created, text: [foreign, arbitrary, big, empty, missing].map((f) => `\`${f}\``).join('\n') }];
  saveChat(project, record);
  for (const file of [own, foreign, arbitrary, big, empty, missing]) assert.equal(keepChatImage(project, record, file, home, {}), null);
  record.messages[1].text += `\n\`${own}\``;
  assert.equal(keepChatImage(project, { ...record, sessionId: '../thread-1' }, own, home, {}), null);
  assert.equal(keepChatImage(project, { ...record, tool: 'claude' }, own, home, {}), null);
  assert.ok(!existsSync(chatAssetsDir(project, record.id)));
});

test('chat images: junctions cannot redirect the source thread or the conversation image folder', (t) => {
  const root = temp(t), project = join(root, 'project'), profile = join(root, 'profile');
  const generated = join(profile, 'generated_images'), other = join(generated, 'thread-2');
  mkdirSync(project); mkdirSync(other, { recursive: true });
  writeFileSync(join(other, 'image.png'), 'private');
  symlinkSync(other, join(generated, 'thread-1'), process.platform === 'win32' ? 'junction' : 'dir');
  const record = newChat('codex'); record.sessionId = 'thread-1';
  const ref = join(generated, 'thread-1', 'image.png');
  record.messages = [{ role: 'assistant', at: record.created, text: `\`${ref}\`` }];
  saveChat(project, record);
  assert.equal(keepChatImage(project, record, ref, root, { CODEX_HOME: profile }), null);
  symlinkSync(other, chatAssetsDir(project, record.id), process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(keepChatImage(project, record, ref, root, { CODEX_HOME: profile }), null);
  assert.throws(() => removeChat(project, record.id), /Conversation links/);
  assert.equal(readFileSync(join(other, 'image.png'), 'utf8'), 'private');
  assert.ok(existsSync(join(project, CHATS_DIR, `${record.id}.json`)));
});

test('chat service: Codex image outputs are kept when the answer ends and resolved only in that project conversation', async (t) => {
  const root = temp(t), home = join(root, 'home'), profile = join(home, 'active-profile');
  const thread = join(profile, 'generated_images', 'thread-1');
  mkdirSync(thread, { recursive: true });
  const oldProfile = process.env.CODEX_HOME;
  process.env.CODEX_HOME = profile;
  t.after(() => { if (oldProfile === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = oldProfile; });
  for (const folder of ['templates', 'agents']) cpSync(join(ROOT, folder), join(root, folder), { recursive: true });
  createProject('alpha', 'Alpha', root, 'blank'); createProject('beta', 'Beta', root, 'blank');
  const dir = join(root, 'workspace', 'projects', 'alpha');
  const source = join(thread, 'exec-orange.png'); writeFileSync(source, 'image');
  const answer = `[Open the orange](${source.replace(/\\/g, '/')})`;
  const service = createService(root, { home, launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {},
    chatCommand: () => ({ file: process.execPath, args: ['-e', codexEcho] }) });
  t.after(() => service.closeChats());
  const sent = await service.chatSend('alpha', undefined, 'codex', answer, 'English');
  await until(() => !service.chatState('alpha', sent.record.id).busy);
  assert.equal(readdirSync(chatAssetsDir(dir, sent.record.id)).length, 1, 'copied at turn end before a preview is requested');
  rmSync(source);
  service.closeChats(); // resolve the persisted transcript, including conversations made by older app versions
  const files = service.chatAnswerFiles('alpha', answer, sent.record.id);
  assert.equal(files.length, 1); assert.equal(files[0].status, 'ok'); assert.ok(files[0].image);
  assert.equal((await service.readFile('alpha', files[0].path)).kind, 'image');
  assert.equal(service.chatFiles('alpha', [files[0].ref], sent.record.id)[0].path, files[0].path);
  assert.equal(service.chatAnswerFiles('alpha', answer)[0].status, 'outside');
  assert.throws(() => service.chatAnswerFiles('beta', answer, sent.record.id), /Unknown conversation/);
  assert.equal(service.chatFiles('beta', [join(dir, files[0].path)])[0].status, 'other-project');
});

test('chat service: an attachment is saved from its bytes in the project, and only files of the project can be attached', async (t) => {
  const root = temp(t);
  for (const folder of ['templates', 'agents']) cpSync(join(ROOT, folder), join(root, folder), { recursive: true });
  createProject('alpha', 'Alpha', root, 'blank');
  createProject('beta', 'Beta', root, 'blank');
  const service = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {}, chatCommand: () => ({ file: process.execPath, args: ['-e', echo] }) });
  t.after(() => service.closeChats());
  const path = service.saveAttachment('alpha', '../../evil name?.xlsx', new Uint8Array([1, 2, 3]));
  assert.equal(path, 'temporary/attachments/evil name_.xlsx');
  assert.equal(service.saveAttachment('alpha', 'evil name_.xlsx', new Uint8Array([4])), 'temporary/attachments/evil name_-2.xlsx');
  assert.throws(() => service.saveAttachment('alpha', 'a.txt', new Uint8Array()), /empty/);
  assert.deepEqual(service.chatFiles('alpha', [path, 'workspace/projects/beta/project.json', 'gone.pdf']).map((f) => f.status), ['ok', 'other-project', 'missing']);
  await assert.rejects(service.chatSend('alpha', undefined, 'claude', 'see', 'English', undefined, ['gone.pdf']), /not in this project any more/);
  const sent = await service.chatSend('alpha', undefined, 'claude', 'see', 'English', undefined, [path]);
  assert.deepEqual(sent.record.messages[0].attachments, [path]);
  assert.ok(service.chatAnswerFiles('alpha', `Done: \`${path}\``).some((f) => f.status === 'ok' && f.path === path));
  service.closeChats(); // before the folder is removed: the stand-in AI must not hold it
});

test('chat conversations: a request from Call… keeps its full text for the AI, its name titles the conversation', (t) => {
  const dir = temp(t);
  const conversations = createConversations();
  const hand = handSession();
  const id = conversations.send(dir, undefined, 'claude', 'Follow AGENTS.md. Project: acme. A very long request…', hand.factory, 'Prepare the project').record.id;
  const saved = readChat(dir, id);
  assert.equal(saved.title, 'Prepare the project');
  assert.deepEqual([saved.messages[0].label, saved.messages[0].text], ['Prepare the project', 'Follow AGENTS.md. Project: acme. A very long request…']);
  const plain = conversations.send(dir, undefined, 'claude', 'What is left to test?', handSession().factory).record.id;
  assert.equal(readChat(dir, plain).messages[0].label, undefined);
  assert.equal(readChat(dir, plain).title, 'What is left to test?');
});

test('chat conversations: a new conversation whose first message cannot start leaves no history entry', (t) => {
  const dir = temp(t);
  const conversations = createConversations();
  const failing = handSession(() => { throw new Error('Invalid AI tool argument.'); });
  assert.throws(() => conversations.send(dir, undefined, 'codex', 'hello', failing.factory), /Invalid AI tool argument/);
  assert.deepEqual(listChats(dir), []);
  assert.equal(conversations.busy(dir), false);
});

test('chat service: a lost session gets the transcript without the message being answered (sent again on its own)', (t) => {
  const root = temp(t);
  for (const folder of ['templates', 'agents']) cpSync(join(ROOT, folder), join(root, folder), { recursive: true });
  createProject('alpha', 'Alpha', root, 'blank');
  const dir = join(root, 'workspace', 'projects', 'alpha');
  const record = newChat('claude');
  const at = new Date().toISOString();
  record.messages.push({ role: 'user', text: 'first-question', at }, { role: 'assistant', text: 'first-answer', at },
    { role: 'user', text: 'pending-question', at }, { role: 'assistant', text: '', at });
  saveChat(dir, record);
  const service = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {} });
  const context = readFileSync(service.chatSetup('alpha', 'claude', 'English', record.id).contextFile, 'utf8');
  assert.match(context, /first-question[\s\S]*first-answer/);
  assert.doesNotMatch(context, /pending-question/);
});

test('chat: an npm wrapper on Windows runs its script on Node, without cmd.exe', { skip: process.platform !== 'win32' }, (t) => {
  const dir = temp(t);
  mkdirSync(join(dir, 'node_modules', '@openai', 'codex', 'bin'), { recursive: true });
  writeFileSync(join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js'), '');
  const wrapper = join(dir, 'codex.cmd');
  writeFileSync(wrapper, '@ECHO off\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*\r\n');
  assert.deepEqual(npmShim(wrapper, 'C:\\node\\node.exe'), { node: 'C:\\node\\node.exe', script: join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js') });
  writeFileSync(join(dir, 'node.exe'), '');
  assert.equal(npmShim(wrapper, 'C:\\node\\node.exe')?.node, join(dir, 'node.exe'));
  assert.equal(npmShim(join(dir, 'codex.exe'), 'node'), null);
  writeFileSync(join(dir, 'other.cmd'), '@ECHO off\r\n"%~dp0\\bin\\other.exe" %*\r\n');
  assert.equal(npmShim(join(dir, 'other.cmd'), 'node'), null);
});

test('chat: Windows npm wrappers preserve spaces, Unicode and literal shell metacharacters', { skip: process.platform !== 'win32' }, async (t) => {
  const root = temp(t);
  const driver = join(root, 'driver.cjs');
  const wrapper = join(root, 'tool & %MOKI_CHAT_TRAP% ! ação.cmd');
  const contextFile = 'a path/context & %MOKI_CHAT_TRAP% ! ação.md';
  writeFileSync(driver, `${emit}${reader}message=JSON.stringify(process.argv.slice(2));${text}${result}});`.replace('const message=', 'let message='));
  writeFileSync(wrapper, `@echo off\r\n"${process.execPath}" "${driver}" %*\r\n`);
  const events: ChatEvent[] = [];
  const session = createChatSession({ file: wrapper, adapter: claudeAdapter, cwd: process.cwd(), env: { ...env, MOKI_CHAT_TRAP: 'must-not-expand' },
    setup: () => ({ contextFile, extra: [] }), onEvent: (event) => events.push(event) });
  t.after(() => session.close());
  session.send('message stays off the command line');
  await until(() => events.some((event) => event.kind === 'turn-end'));
  assert.deepEqual(events.filter((event) => event.kind === 'turn-end'), [{ kind: 'turn-end', ok: true }]);
  const answer = events.find((event) => event.kind === 'text');
  assert.ok(answer?.kind === 'text');
  assert.ok(JSON.parse(answer.delta).includes(contextFile));
  assert.ok(!answer.delta.includes('must-not-expand'));
  session.close();
});

test('chat store: conversations are atomic, ordered and isolated by project; corrupt records are omitted', (t) => {
  const root = temp(t), alpha = join(root, 'alpha'), beta = join(root, 'beta');
  mkdirSync(alpha); mkdirSync(beta);
  const r = newChat('claude', new Date('2026-11-18T10:00:00Z'));
  assert.ok(isChatId(r.id));
  r.messages.push({ role: 'user', text: 'A title\nmore', at: r.created });
  saveChat(alpha, r);
  assert.equal(readChat(alpha, r.id).title, 'A title');
  assert.deepEqual(listChats(beta), []);
  assert.throws(() => readChat(beta, r.id), /Unknown/);
  r.messages.push({ role: 'assistant', text: 'answer', at: r.created });
  saveChat(alpha, r);
  assert.equal(readChat(alpha, r.id).messages.length, 2);
  assert.deepEqual(readdirSync(join(alpha, CHATS_DIR)), [`${r.id}.json`]);
  for (const id of ['../other', '/etc/file', 'C:/file', null]) assert.throws(() => readChat(alpha, id), /Unknown/);
  writeFileSync(join(alpha, CHATS_DIR, `${r.id}.json`), JSON.stringify({ ...r, messages: [{ role: 'assistant', text: 'bad', tools: 'bad' }] }));
  assert.deepEqual(listChats(alpha), []);
  assert.throws(() => readChat(alpha, r.id), /damaged/);
  removeChat(alpha, r.id);
  assert.deepEqual(listChats(alpha), []);
});

test('chat store: a junction or symlink cannot redirect a conversation outside its project', (t) => {
  const root = temp(t), project = join(root, 'project'), outside = join(root, 'outside');
  mkdirSync(project); mkdirSync(outside);
  symlinkSync(outside, join(project, CHATS_DIR), process.platform === 'win32' ? 'junction' : 'dir');
  const r = newChat('claude');
  for (const action of [() => saveChat(project, r), () => readChat(project, r.id), () => removeChat(project, r.id), () => listChats(project)]) assert.throws(action, /outside|links/i);
  assert.deepEqual(readdirSync(outside), []);
});

test('chat transcript: recent messages survive the budget, including one oversized message', () => {
  const r = newChat('claude');
  r.messages = [{ role: 'user', text: 'older', at: r.created }, { role: 'assistant', text: 'x'.repeat(100) + 'latest', at: r.created }];
  const text = chatTranscript(r, 30);
  assert.equal(text.length, 30);
  assert.ok(text.startsWith('AI: …') && text.endsWith('latest'));
  assert.doesNotMatch(text, /older/);
  assert.equal(chatTranscript(r, 0), '');
});

test('artifact viewer: only Claude artifact links open, sign-in pages may load, other addresses and bad areas are refused', () => {
  for (const url of ['https://claude.ai/artifact/abc123', 'https://claude.ai/code/artifact/0b5c-41aa', 'https://claude.ai/artifacts/xyz']) {
    assert.ok(isArtifactUrl(url), url);
  }
  const syntheticCredentials = new URL('https://claude.ai/artifact/abc');
  syntheticCredentials.username = 'synthetic-user';
  syntheticCredentials.password = 'synthetic-password'; // qa-agents:allow-secret synthetic URL fixture, never used for authentication
  for (const url of ['https://claude.ai/new', 'https://claude.ai/artifact/', 'http://claude.ai/artifact/abc', 'https://claude.ai.evil.test/artifact/abc',
    'https://evil.test/artifact/abc', 'https://claude.ai:8080/artifact/abc', syntheticCredentials.href, 'javascript:alert(1)', 42]) {
    assert.equal(isArtifactUrl(url), false, String(url));
  }
  for (const url of ['https://claude.ai/login', 'https://accounts.google.com/o/oauth2', 'https://www.anthropic.com/']) assert.ok(isViewerUrl(url), url);
  for (const url of ['https://chatgpt.com/', 'file:///etc/passwd', 'https://claude.ai.evil.test/']) assert.equal(isViewerUrl(url), false, url);
  assert.deepEqual(viewerBounds({ x: 1.4, y: 2, width: 400, height: 300 }), { x: 1, y: 2, width: 400, height: 300 });
  for (const bounds of [null, {}, { x: -1, y: 0, width: 10, height: 10 }, { x: 0, y: 0, width: NaN, height: 10 }, { x: 0, y: 0, width: 0, height: 10 }]) assert.throws(() => viewerBounds(bounds), /Invalid/);
});

test('chat service: context, MCP configuration and transcripts stay in the active workspace and project', async (t) => {
  const root = temp(t);
  for (const folder of ['templates', 'agents']) cpSync(join(ROOT, folder), join(root, folder), { recursive: true });
  setWorkspaceDir(root, join(root, 'other-workspace'));
  t.after(() => setWorkspaceDir(root, null));
  createProject('alpha', 'Alpha', root, 'blank'); createProject('beta', 'Beta', root, 'blank');
  const alpha = join(root, 'other-workspace', 'projects', 'alpha');
  const calls: unknown[] = [];
  const changed: string[] = [];
  const service = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {},
    chatCommand: () => ({ file: process.execPath, args: ['-e', echo] }),
    chatChanged: (project, id) => changed.push(`${project}/${id}`),
    artifactViewer: { show: (scope, url, bounds) => { calls.push({ scope, url, bounds }); return { url, loading: false, error: '' }; }, hide: () => {}, close: () => {}, reload: () => {} },
  });
  t.after(() => service.closeChats());
  setWorkspaceDir(root, join(root, 'other-workspace'));
  // Context and MCP files go to the active workspace's scratch folder, out of the project's file tree.
  const scratch = join(root, 'other-workspace', 'temporary');
  const setup = service.chatSetup('alpha', 'claude', 'English');
  assert.equal(relative(scratch, setup.contextFile).startsWith('chat-alpha-'), true);
  assert.match(readFileSync(setup.contextFile, 'utf8'), /Project: alpha\./);
  assert.doesNotMatch(readFileSync(setup.contextFile, 'utf8'), /say in one or two lines/);
  const mcp = setup.extra[setup.extra.indexOf('--mcp-config') + 1];
  assert.equal(relative(scratch, mcp).startsWith('mcp-alpha-'), true);
  assert.deepEqual(setup.scratch, [setup.contextFile, mcp]);
  assert.equal(existsSync(join(root, 'workspace', 'temporary')), false);
  assert.equal(existsSync(join(alpha, 'temporary')) && readdirSync(join(alpha, 'temporary')).some((name) => name.startsWith('chat-') || name.startsWith('mcp-')), false);
  const before = new Set(readdirSync(scratch));
  const sent = await service.chatSend('alpha', undefined, 'claude', 'unique-chat-text', 'English');
  // The question is saved at once, before the answer ends.
  assert.equal(service.chat('alpha', sent.record.id).messages[0].text, 'unique-chat-text');
  await until(() => !service.chatState('alpha', sent.record.id).busy);
  assert.equal(service.chat('alpha', sent.record.id).messages[1].text, 'unique-chat-text');
  assert.ok(changed.includes(`alpha/${sent.record.id}`), 'the window is told the conversation changed');
  // The files written for this start are deleted once the tool started its session.
  await until(() => readdirSync(scratch).every((name) => before.has(name)));
  assert.throws(() => service.chat('beta', sent.record.id), /Unknown/);
  assert.ok(!(await searchWorkspace(root, 'unique-chat-text')).files.length);
  assert.ok(!(await searchWorkspaceExpanded(root, 'unique-chat-text')).files.length);
  assert.ok(!(await service.tree('alpha')).some((node) => node.path === CHATS_DIR));
  assert.throws(() => service.showArtifact('missing', 'https://claude.ai/artifact/abc', {}), /Unknown project/);
  assert.throws(() => service.showArtifact('alpha', 'https://evil.test/artifact/abc', { x: 0, y: 0, width: 300, height: 200 }), /not a Claude artifact/);
  assert.throws(() => service.showArtifact('alpha', 'https://claude.ai/artifact/abc', { x: 0, y: 0, width: 0, height: 200 }), /Invalid/);
  service.showArtifact('alpha', 'https://claude.ai/artifact/abc', { x: 0, y: 0, width: 300, height: 200 });
  assert.deepEqual(calls, [{ scope: alpha, url: 'https://claude.ai/artifact/abc', bounds: { x: 0, y: 0, width: 300, height: 200 } }]);
  service.closeChats();
});

test('chat context always identifies the project, even without defaults, and keeps terminal behavior intact', () => {
  assert.equal(buildStartPrompt({ project: 'alpha', defaults: [], root: ROOT }), '');
  const prompt = buildStartPrompt({ project: 'alpha', defaults: [], root: ROOT, chat: true });
  assert.match(prompt, /Project: alpha\./);
  assert.match(prompt, /answer each of my messages here/);
  assert.doesNotMatch(prompt, /do not start any work/);
  // The answer guide: reading structure and every resource the chat draws, in the chat only.
  assert.ok(prompt.includes(CHAT_ANSWER_GUIDE));
  for (const resource of ['Answer first', 'numbered sections', '> **Note:**', '```mermaid', '```chart', '```kpi', '```steps', 'Say each thing once', '"questions"', '```choices', '```approval', 'path#page=N']) assert.ok(prompt.includes(resource), resource);
  assert.ok(prompt.indexOf(CHAT_ANSWER_GUIDE) < prompt.indexOf('Talk to me in English.'));
  const terminal = buildStartPrompt({ project: 'alpha', defaults: [], root: ROOT, instructions: 'Use the staging data.' });
  assert.ok(terminal && !terminal.includes('```chart') && !terminal.includes('Answer first'));
});

test('chat models: aliases, active-profile catalog, missing catalogs and bounded custom identifiers', (t) => {
  const home = temp(t);
  const profile = join(home, 'codex-profile');
  mkdirSync(profile);
  assert.deepEqual(chatModels('claude', home, {}).map((m) => m.id), ['opus', 'sonnet', 'haiku']);
  assert.deepEqual(chatModels('codex', home, {}), []);
  writeFileSync(join(profile, 'models_cache.json'), JSON.stringify({ models: [
    { slug: 'example-model', display_name: 'Example model', visibility: 'list' },
    { slug: 'example-model', visibility: 'list' },
    { slug: 'hidden-model', visibility: 'hide' },
    { slug: '--bad', visibility: 'list' },
    { slug: 'other-model', display_name: 'bad\nlabel', visibility: 'list' },
    null,
  ] }));
  assert.deepEqual(chatModels('codex', home, { CODEX_HOME: profile }), [
    { id: 'example-model', label: 'Example model' }, { id: 'other-model', label: 'other-model' },
  ]);
  writeFileSync(join(profile, 'models_cache.json'), '{broken');
  assert.deepEqual(chatModels('codex', home, { CODEX_HOME: profile }), []);
  for (const model of ['', 'sonnet', 'opus[1m]', 'vendor/model-1.2', 'arn:aws:bedrock:example/model']) assert.equal(chatModel(model), model);
  for (const model of [null, 7, {}, '--model=other', 'two models', 'model\nextra', 'model"', 'm'.repeat(201)]) assert.throws(() => chatModel(model), /Invalid model/);
});

test('chat model: the previous Claude process exits before resuming its session with another model', async (t) => {
  const script = `${emit}emit({type:'system',subtype:'init',session_id:String(process.pid)});${reader}${text}${result}});`;
  const r = rig(t, script, undefined, (args, n) => {
    if (n > 1) {
      const previous = Number(args[args.indexOf('--resume') + 1]);
      assert.ok(previous > 0);
      assert.throws(() => process.kill(previous, 0), 'the previous process has released the session');
    }
    return script;
  });
  r.session.send('first', 'sonnet');
  await until(() => r.turns().length === 1);
  r.session.send('second', 'opus');
  await until(() => r.turns().length === 2);
  assert.equal(r.starts.length, 2);
  assert.deepEqual(r.events.flatMap((event) => event.kind === 'text' ? [event.delta] : []), ['first', 'second']);
  assert.ok(r.turns().every((event) => event.kind === 'turn-end' && event.ok));
  r.session.close();
});

for (const tool of ['claude', 'codex'] as const) test(`chat model: ${tool} keeps its transcript and session when the next message changes model`, async (t) => {
  const root = temp(t);
  for (const folder of ['templates', 'agents']) cpSync(join(ROOT, folder), join(root, folder), { recursive: true });
  createProject('alpha', 'Alpha', root, 'blank'); createProject('beta', 'Beta', root, 'blank');
  const starts: string[][] = [];
  const service = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {},
    chatCommand: (args) => { starts.push(args); return { file: process.execPath, args: ['-e', tool === 'claude' ? echo : codexEcho] }; },
  });
  t.after(() => service.closeChats());
  try {
    const first = await service.chatSend('alpha', undefined, tool, 'First model', 'English', undefined, [], 'example-model');
    const id = first.record.id;
    // Settings cannot change a response that is already running, even through IPC.
    assert.throws(() => service.chatModel('alpha', id, 'other-model'), /Wait for the answer/);
    await until(() => !service.chatState('alpha', id).busy);
    const session = service.chat('alpha', id).sessionId;
    const flag = tool === 'claude' ? '--model' : '-m';
    assert.equal(starts[0][starts[0].indexOf(flag) + 1], 'example-model');
    assert.equal(service.chat('alpha', id).model, 'example-model');
    assert.throws(() => service.chatModel('beta', id, 'other-model'), /Unknown conversation/);
    assert.throws(() => service.chatModel('alpha', id, '--invalid'), /Invalid model/);
    service.chatModel('alpha', id, 'other-model');
    assert.equal(service.chat('alpha', id).model, 'other-model', 'selection is saved before the next message');
    assert.equal(starts.length, 1, 'changing the selection does not send a message');
    await service.chatSend('alpha', id, tool, 'Second model', 'English');
    await until(() => !service.chatState('alpha', id).busy);
    assert.equal(starts.length, 2);
    assert.equal(starts[1][starts[1].indexOf(flag) + 1], 'other-model');
    assert.ok(starts[1].includes(session!), 'the existing session is resumed');
    if (tool === 'codex') assert.ok(starts[1].indexOf('-m') < starts[1].indexOf('exec'));
    const saved = service.chat('alpha', id);
    assert.equal(saved.id, id);
    assert.equal(saved.sessionId, session);
    assert.deepEqual(saved.messages.filter((m) => m.role === 'user').map((m) => m.text), ['First model', 'Second model']);
    assert.ok(saved.messages.every((m) => !m.error));
    // The same model reuses Claude's process; Codex deliberately starts once per message.
    await service.chatSend('alpha', id, tool, 'Same model', 'English');
    await until(() => !service.chatState('alpha', id).busy);
    assert.equal(starts.length, tool === 'claude' ? 2 : 3);
    service.chatModel('alpha', id, '');
    assert.equal(service.chat('alpha', id).model, undefined);
    await service.chatSend('alpha', id, tool, 'Default model', 'English');
    await until(() => !service.chatState('alpha', id).busy);
    assert.ok(!starts.at(-1)!.includes(flag));
    service.closeChats();
    assert.equal(service.chatState('alpha', id).record.messages.length, 8, 'history survives closing the process');
    await service.chatSend('alpha', id, tool, 'After restart', 'English', undefined, [], 'example-model');
    await until(() => !service.chatState('alpha', id).busy);
    assert.ok(starts.at(-1)!.includes(session!));
    assert.equal(service.chat('alpha', id).model, 'example-model');
    assert.equal(service.chats('alpha').length, 1);
  } finally { service.closeChats(); }
});

test('chat service: switching workspaces while finding a tool cannot start a conversation in either project', async (t) => {
  const root = temp(t);
  cpSync(join(ROOT, 'templates'), join(root, 'templates'), { recursive: true });
  let ready: (() => void) | undefined;
  let launched = false;
  const service = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {},
    fixPath: () => new Promise<void>((done) => { ready = done; }),
    chatCommand: () => { launched = true; return { file: process.execPath, args: ['-e', echo] }; },
  });
  t.after(() => { service.closeChats(); setWorkspaceDir(root, null); });
  createProject('alpha', 'First Alpha', root, 'blank');
  const sending = service.chatSend('alpha', undefined, 'claude', 'first workspace only', 'English');
  setWorkspaceDir(root, join(root, 'second-workspace'));
  createProject('alpha', 'Second Alpha', root, 'blank');
  ready?.();
  await assert.rejects(sending, /workspace changed/);
  assert.equal(launched, false);
  assert.deepEqual(service.chats('alpha'), []);
  assert.equal(existsSync(join(root, 'workspace', 'projects', 'alpha', CHATS_DIR)), false);
});

test('chat images: what Codex generated during an answer joins it, once, without other threads or older pictures', (t) => {
  const root = temp(t), project = join(root, 'project'), home = join(root, 'home');
  const thread = join(home, '.codex', 'generated_images', 'thread-2');
  mkdirSync(project); mkdirSync(thread, { recursive: true }); mkdirSync(join(home, '.codex', 'generated_images', 'other'), { recursive: true });
  const record = newChat('codex');
  record.sessionId = 'thread-2';
  const linked = join(thread, 'linked.png');
  record.messages = [{ role: 'assistant', at: record.created, text: `See ${linked.replace(/\\/g, '/')}` }];
  saveChat(project, record);
  writeFileSync(join(thread, 'old.png'), 'old');
  const past = new Date(Date.now() - 3_600_000);
  utimesSync(join(thread, 'old.png'), past, past); // made before this answer
  const before = Date.now() - 1000;
  writeFileSync(join(thread, 'new.png'), 'new picture'); writeFileSync(linked, 'linked'); writeFileSync(join(thread, 'notes.txt'), 'text');
  writeFileSync(join(home, '.codex', 'generated_images', 'other', 'theirs.png'), 'theirs');
  const found = newChatImages(project, record, before, home, {});
  // Only new.png: old.png is older than the answer, linked.png is already in its text, notes.txt is not a picture
  // and theirs.png belongs to another thread.
  assert.equal(found.length, 1);
  assert.ok(found[0].startsWith(`${CHATS_DIR}/${record.id}/`));
  assert.equal(readFileSync(join(project, found[0]), 'utf8'), 'new picture');
  assert.deepEqual(newChatImages(project, { ...record, tool: 'claude' }, before, home, {}), []);
});

test('chat service: a picture saved to Deliveries lands in the conversation\'s run, and a deliverable moves out with its run following', (t) => {
  const root = temp(t);
  for (const folder of ['templates', 'agents']) cpSync(join(ROOT, folder), join(root, folder), { recursive: true });
  createProject('alpha', 'Alpha', root, 'blank');
  const dir = join(root, 'workspace', 'projects', 'alpha');
  mkdirSync(join(dir, 'inbox'), { recursive: true });
  const record = newChat('codex');
  record.title = 'Logo ideas';
  saveChat(dir, record);
  mkdirSync(chatAssetsDir(dir, record.id), { recursive: true });
  writeFileSync(join(chatAssetsDir(dir, record.id), 'logo.png'), 'png bytes');
  const service = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {} });
  // The AI is told the conversation's own folder.
  assert.match(readFileSync(service.chatSetup('alpha', 'codex', 'English', undefined, record.id).contextFile, 'utf8'), new RegExp(`\\(in Markdown: \\.chats/${record.id}/<file>\\)`));
  const saved = service.chatSaveImage('alpha', record.id, `.chats/${record.id}/logo.png`);
  assert.match(saved, /^runs\/\d{8}-\d{4}-chat-[0-9a-f]{6}\/outputs\/logo\.png$/);
  assert.equal(readFileSync(join(dir, saved), 'utf8'), 'png bytes');
  assert.ok(existsSync(join(chatAssetsDir(dir, record.id), 'logo.png')), 'saving copies; the conversation keeps its picture');
  assert.equal(service.chatSaveImage('alpha', record.id, `.chats/${record.id}/logo.png`), saved, 'saved again: not copied twice');
  const runId = saved.split('/')[1];
  const state = JSON.parse(readFileSync(join(dir, 'runs', runId, 'state.json'), 'utf8'));
  assert.deepEqual(validateSchema(readJson(join(ROOT, 'schemas', 'execution-state.schema.json')), state), []);
  assert.deepEqual([state.status, state.title, state.artifacts], ['completed', 'Chat: Logo ideas', [`workspace/projects/alpha/${saved}`]]);
  assert.throws(() => service.chatSaveImage('alpha', record.id, 'project.json'), /Only pictures/);
  assert.throws(() => service.chatSaveImage('alpha', record.id, '../../outside.png'));
  // Out of Deliveries: the file goes, the run's list follows; into Deliveries, or the run's own files, never.
  const moved = service.moveEntry('alpha', saved, 'inbox');
  assert.equal(moved, 'inbox/logo.png');
  assert.ok(existsSync(join(dir, moved)) && !existsSync(join(dir, saved)));
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'runs', runId, 'state.json'), 'utf8')).artifacts, ['workspace/projects/alpha/inbox/logo.png']);
  assert.throws(() => service.moveEntry('alpha', moved, `runs/${runId}`), /Activities keep their own structure/);
  assert.throws(() => service.moveEntry('alpha', `runs/${runId}/state.json`, 'inbox'), /Activities keep their own structure/);
  // A run still under way keeps what it delivered where it is.
  const busy = '20261120-1000-test-design-busy';
  mkdirSync(join(dir, 'runs', busy, 'outputs'), { recursive: true });
  writeFileSync(join(dir, 'runs', busy, 'outputs', 'cases.md'), '# Cases');
  writeFileSync(join(dir, 'runs', busy, 'state.json'), JSON.stringify({ ...state, id: busy, status: 'in-progress', artifacts: [`workspace/projects/alpha/runs/${busy}/outputs/cases.md`] }));
  assert.throws(() => service.moveEntry('alpha', `runs/${busy}/outputs/cases.md`, 'inbox'), /Wait for the activity to finish/);
});

test('chat queue: a message sent during an answer waits, goes when it ends, and a stop or an error pauses the queue', async (t) => {
  const dir = temp(t);
  const conversations = createConversations();
  const sent: string[] = [];
  let emit: (event: ChatEvent) => void = () => {};
  let working = false;
  let refuse = false;
  const factory = (_record: unknown, onEvent: (event: ChatEvent) => void): ChatSession => {
    emit = (event) => { if (event.kind === 'turn-end') working = false; onEvent(event); };
    return { send: (text: string) => { if (refuse) throw new Error('The AI did not start.'); sent.push(text); working = true; }, stop: () => {}, close: () => {}, busy: () => working, sessionId: () => undefined };
  };
  const tick = () => new Promise((r) => setImmediate(r));
  const id = conversations.send(dir, undefined, 'claude', 'first', factory).record.id;
  const queued = conversations.send(dir, id, 'claude', 'second', factory).record.queue?.map((q) => q.text);
  assert.deepEqual(queued, ['second'], 'waits instead of being refused');
  conversations.send(dir, id, 'claude', 'third', factory, undefined, ['inbox/a.md']);
  assert.deepEqual(readChat(dir, id).queue?.map((q) => q.text), ['second', 'third'], 'kept with the conversation');
  assert.deepEqual(sent, ['first']);

  const [, third] = conversations.state(dir, id).record.queue!;
  conversations.queueEdit(dir, id, third.id, 'third, edited');
  assert.throws(() => conversations.queueEdit(dir, id, 'nope', 'x'), /not in the queue/);
  emit({ kind: 'turn-end', ok: true } as ChatEvent);
  await tick();
  assert.deepEqual(sent, ['first', 'second'], 'the next one goes by itself');
  assert.equal(conversations.state(dir, id).busy, true);

  emit({ kind: 'turn-end', ok: false, error: 'stopped' } as ChatEvent);
  await tick();
  assert.equal(sent.length, 2, 'a stop pauses the queue');
  assert.equal(conversations.state(dir, id).record.queuePaused, true);
  conversations.queueResume(dir, id);
  assert.equal(sent[2].startsWith('third, edited\n\nAttached files'), true, 'continue sends it, with its attachments');
  assert.equal(conversations.state(dir, id).record.queue, undefined);
  assert.equal(readChat(dir, id).messages.filter((m) => m.role === 'user').length, 3);

  // A refusal puts the message back at the head of a paused queue; removing empties it.
  conversations.send(dir, id, 'claude', 'fourth', factory);
  refuse = true;
  emit({ kind: 'turn-end', ok: true } as ChatEvent);
  await tick();
  const back = conversations.state(dir, id);
  assert.deepEqual([back.record.queue?.map((q) => q.text), back.record.queuePaused, back.error], [['fourth'], true, 'The AI did not start.']);
  conversations.queueRemove(dir, id, back.record.queue![0].id);
  assert.equal(readChat(dir, id).queue, undefined);
});

test('chat queue: a paused queue waits for Continue even when a message typed meanwhile ends well; Continue during an answer never sends over it', async (t) => {
  const dir = temp(t);
  const conversations = createConversations();
  const sent: string[] = [];
  let emit: (event: ChatEvent) => void = () => {};
  let working = false;
  const factory = (_record: unknown, onEvent: (event: ChatEvent) => void): ChatSession => {
    emit = (event) => { if (event.kind === 'turn-end') working = false; onEvent(event); };
    return { send: (text: string) => { sent.push(text); working = true; }, stop: () => {}, close: () => {}, busy: () => working, sessionId: () => undefined };
  };
  const tick = () => new Promise((r) => setImmediate(r));
  const id = conversations.send(dir, undefined, 'claude', 'first', factory).record.id;
  conversations.send(dir, id, 'claude', 'queued', factory);
  emit({ kind: 'turn-end', ok: false, error: 'stopped' } as ChatEvent);
  await tick();
  assert.equal(conversations.state(dir, id).record.queuePaused, true);
  // the person writes something else while the queue is paused: it goes now, and the queue stays paused after it
  conversations.send(dir, id, 'claude', 'typed meanwhile', factory);
  assert.deepEqual(sent, ['first', 'typed meanwhile']);
  emit({ kind: 'turn-end', ok: true } as ChatEvent);
  await tick();
  assert.deepEqual(sent, ['first', 'typed meanwhile'], 'only Continue resumes a paused queue');
  assert.equal(conversations.state(dir, id).record.queuePaused, true);
  // Continue while an answer is coming: the queue is resumed, but its message waits for the answer to end
  conversations.send(dir, id, 'claude', 'another', factory);
  conversations.queueResume(dir, id);
  assert.deepEqual(sent, ['first', 'typed meanwhile', 'another'], 'nothing is sent over an answer');
  assert.deepEqual(conversations.state(dir, id).record.queue?.map((q) => q.text), ['queued']);
  emit({ kind: 'turn-end', ok: true } as ChatEvent);
  await tick();
  assert.deepEqual(sent.at(-1), 'queued');
});

test('chat queue: at most 50 messages wait; the 51st is refused and the queue stays as it was', (t) => {
  const dir = temp(t);
  const conversations = createConversations();
  const hand = handSession();
  const id = conversations.send(dir, undefined, 'claude', 'long task', hand.factory).record.id;
  for (let i = 1; i <= 50; i++) conversations.send(dir, id, 'claude', `m${i}`, hand.factory);
  assert.throws(() => conversations.send(dir, id, 'claude', 'm51', hand.factory), /queue is full/);
  const queue = readChat(dir, id).queue!.map((q) => q.text);
  assert.deepEqual([queue.length, queue[0], queue.at(-1)], [50, 'm1', 'm50']);
});

test('chat queue: closing the app keeps the queue paused; Continue then hands its first message back to be sent', (t) => {
  const dir = temp(t);
  const conversations = createConversations();
  const hand = handSession();
  const id = conversations.send(dir, undefined, 'claude', 'long task', hand.factory).record.id;
  conversations.send(dir, id, 'claude', 'after it', hand.factory);
  conversations.close(dir);
  const saved = readChat(dir, id);
  assert.deepEqual([saved.queue?.map((q) => q.text), saved.queuePaused], [['after it'], true]);
  const again = createConversations();
  assert.equal(again.state(dir, id).record.queuePaused, true);
  const { take, state } = again.queueResume(dir, id);
  assert.equal(take?.text, 'after it');
  assert.equal(state.record.queue, undefined);
  again.queueReturn(dir, id, take!);
  assert.deepEqual([readChat(dir, id).queue?.map((q) => q.text), readChat(dir, id).queuePaused], [['after it'], true]);
});

test('chat conversations: after an account switch the next message starts the AI again in the new account; an answer coming is not cut', async (t) => {
  const dir = temp(t);
  let account = '.claude';
  const conversations = createConversations(undefined, () => account);
  const made: string[] = [];
  const closed: string[] = [];
  let emit: (event: ChatEvent) => void = () => {};
  const factory = (_record: unknown, onEvent: (event: ChatEvent) => void): ChatSession => {
    const mine = account;
    made.push(mine);
    let working = false;
    emit = (event) => { if (event.kind === 'turn-end') working = false; onEvent(event); };
    return { send: () => { working = true; }, stop: () => {}, close: () => { closed.push(mine); }, busy: () => working, sessionId: () => undefined };
  };
  const id = conversations.send(dir, undefined, 'claude', 'first', factory).record.id;
  account = '.claude-segunda'; // switched while the first answer is coming
  conversations.send(dir, id, 'claude', 'queued', factory); // waits; the answer goes on in the old process
  assert.deepEqual(closed, []);
  emit({ kind: 'turn-end', ok: true } as ChatEvent);
  await new Promise((done) => setImmediate(done)); // the queue sends the next one
  assert.deepEqual(made, ['.claude', '.claude-segunda']);
  assert.deepEqual(closed, ['.claude']);
  emit({ kind: 'turn-end', ok: true } as ChatEvent);
  conversations.send(dir, id, 'claude', 'same account', factory);
  assert.equal(made.length, 2); // no switch: the same process
});
