import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { PDFDocument } from 'pdf-lib';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from '../scripts/lib/repo.mjs';
import { createProject, saveTag, setProjectTags } from '../scripts/lib/core.ts';
import { CompanionError, isSensitive, openCompanion, projectsForFolder } from '../desktop/companion.ts';
import { bindProject, createHandler } from '../ide/mcp/server.ts';

// Fixture: a framework root with two skills and the agents, and three projects:
// acme (linked to a repository folder), beta (shares a tag with acme), gamma (nothing shared).
const root = mkdtempSync(join(tmpdir(), 'qa-companion-'));
const repo = mkdtempSync(join(tmpdir(), 'qa-companion-repo-'));
const projects = join(root, 'workspace', 'projects');
const linkTo = (id: string, entries: Record<string, unknown>[]) => {
  const file = join(projects, id, 'project.json');
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), repositories: entries }));
};

before(() => {
  for (const s of ['project-context', 'test-design', 'automation']) cpSync(join(ROOT, 'skills', s), join(root, 'skills', s), { recursive: true });
  cpSync(join(ROOT, 'templates'), join(root, 'templates'), { recursive: true });
  cpSync(join(ROOT, 'agents'), join(root, 'agents'), { recursive: true });
  cpSync(join(ROOT, 'activities'), join(root, 'activities'), { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify({ version: '9.9.9' }));
  for (const [id, name] of [['acme', 'Acme'], ['beta', 'Beta'], ['gamma', 'Gamma']]) createProject(id, name, root);
  linkTo('acme', [{ name: 'app', localPath: repo, purpose: 'system', writeAllowed: true, linkedFolder: true }]);
  linkTo('gamma', [{ name: 'docs', localPath: join(repo, 'docs'), purpose: 'docs', writeAllowed: false }]);
  writeFileSync(join(projects, 'acme', 'context', 'business-rules.md'), '# Business rules\n\nRenewal needs an active contract.\n');
  mkdirSync(join(projects, 'acme', 'notes'), { recursive: true });
  writeFileSync(join(projects, 'acme', 'notes', 'meeting.md'), '# Meeting\n\nPlaywright for the renewal flow.\n');
  writeFileSync(join(projects, 'acme', 'context', '.env'), 'TOKEN=secret');
  writeFileSync(join(projects, 'beta', 'context', 'glossary.md'), '# Glossary\n\nContract: the signed agreement.\n');
  writeFileSync(join(projects, 'gamma', 'context', 'private.md'), '# Gamma private\n');
  saveTag({ name: 'Billing' }, root);
  setProjectTags('acme', ['billing'], root);
  setProjectTags('beta', ['billing'], root);
});

after(() => { rmSync(root, { recursive: true, force: true }); rmSync(repo, { recursive: true, force: true }); });

const label = (id: string, path: string) => `workspace/projects/${id}/${path}`;

test('the open folder finds its project: linked folder first, subfolders too', () => {
  assert.deepEqual(projectsForFolder(root, repo), ['acme']);
  assert.deepEqual(projectsForFolder(root, join(repo, 'src', 'pages')), ['acme']);
  mkdirSync(join(repo, 'docs'), { recursive: true });
  assert.deepEqual(projectsForFolder(root, join(repo, 'docs')), ['acme', 'gamma']);
  assert.deepEqual(projectsForFolder(root, tmpdir()), []);
  if (process.platform === 'win32') assert.deepEqual(projectsForFolder(root, repo.toUpperCase()), ['acme']);
});

test('resources: own context and notes, shared context waits for the person, no secrets', async () => {
  const c = openCompanion(root, 'acme');
  const ids = c.resources().map((r) => r.id);
  assert.ok(ids.includes(label('acme', 'context/business-rules.md')));
  assert.ok(ids.includes(label('acme', 'notes/meeting.md')));
  assert.ok(ids.includes('agent:test-designer'));
  assert.ok(ids.includes('skill:test-design'));
  assert.ok(!ids.includes('skill:automation'), 'skills that are not usable are left out');
  assert.ok(!ids.some((id) => id.endsWith('.env')), 'secret files are never listed');
  assert.ok(!ids.some((id) => id.includes('/gamma/')), 'another project without a shared tag stays out');
  const shared = c.resources().find((r) => r.id === label('beta', 'context/glossary.md'));
  assert.equal(shared?.kind, 'shared');
  assert.equal(shared?.mode, 'ask');
  await assert.rejects(() => c.getResource(shared!.id), /select this resource/);
  c.select(shared!.id, true);
  assert.match((await c.getResource(shared!.id)).text, /signed agreement/);
  c.select(shared!.id, false);
});

test('isolation: ids of other projects or paths outside are refused', async () => {
  const c = openCompanion(root, 'acme');
  for (const id of [label('gamma', 'context/private.md'), label('acme', '../gamma/context/private.md'), label('acme', 'context/.env'), 'agent:nobody', '/etc/passwd']) {
    await assert.rejects(() => c.getResource(id), CompanionError, id);
  }
  assert.throws(() => openCompanion(root, '../acme'), /Unknown project/);
  assert.ok(isSensitive('C:/x/.env.local') && isSensitive('id_rsa') && isSensitive('server.pem') && !isSensitive('env.md'));
});

test('diagram sources are readable context resources while shared selection and sensitive-file rules stay in force', async () => {
  const sources: Record<string, string> = {
    'flow.mmd': 'flowchart LR\n A --> B\n', 'flow.mermaid': 'flowchart TB\n A --> B\n',
    'sequence.puml': '@startuml\nAlice -> Bob: Review\n@enduml\n', 'sequence.plantuml': '@startuml\nAlice -> Bob: Review\n@enduml\n',
    'flow.d2': 'start -> finish\n', 'flow.dot': 'digraph { start -> finish }\n', 'flow.gv': 'digraph { start -> finish }\n',
  };
  const created: string[] = [];
  const write = (owner: string, path: string, text: string) => {
    const file = join(projects, owner, 'context', path);
    writeFileSync(file, text); created.push(file);
  };
  const c = openCompanion(root, 'acme');
  try {
    for (const [name, source] of Object.entries(sources)) write('acme', name, source);
    write('acme', 'secrets.mmd', 'flowchart LR\n A --> B\n');
    write('beta', 'shared-flow.d2', 'shared -> review\n');
    write('gamma', 'private-flow.d2', 'private -> review\n');
    for (const [name, source] of Object.entries(sources)) {
      const id = label('acme', `context/${name}`);
      assert.equal(c.resources('context').find((resource) => resource.id === id)?.mode, 'auto');
      assert.equal((await c.getResource(id)).text, source);
    }
    const chosen = label('acme', 'context/flow.mmd');
    c.select(chosen, true);
    assert.equal((await c.contextPack('Review the diagram')).selected.find((entry) => entry.resource.id === chosen)?.text, sources['flow.mmd']);
    c.select(chosen, false);
    assert.ok(!c.resources().some((resource) => resource.id.endsWith('/secrets.mmd')));
    await assert.rejects(() => c.getResource(label('gamma', 'context/private-flow.d2')), CompanionError);
    const shared = label('beta', 'context/shared-flow.d2');
    assert.equal(c.resources('shared').find((resource) => resource.id === shared)?.mode, 'ask');
    await assert.rejects(() => c.getResource(shared), /select this resource/);
    c.select(shared, true);
    assert.equal((await c.getResource(shared)).text, 'shared -> review\n');
    c.select(shared, false);
  } finally {
    c.clearSelection();
    for (const file of created) rmSync(file);
  }
});

test('manual resources are hidden until selected; modes are saved in companion.json', async () => {
  const c = openCompanion(root, 'acme');
  const id = label('acme', 'notes/meeting.md');
  c.setMode(id, 'manual');
  assert.ok(!c.resources().some((r) => r.id === id));
  await assert.rejects(() => c.getResource(id), CompanionError);
  assert.equal((await c.search('playwright')).length, 0);
  c.select(id, true);
  assert.equal((await c.search('playwright'))[0].id, id);
  const saved = JSON.parse(readFileSync(join(projects, 'acme', 'companion.json'), 'utf8'));
  assert.deepEqual(saved, { selected: [id], modes: { [id]: 'manual' }, folders: {} });
  c.setMode(id, 'auto'); // the default again: nothing stored
  c.clearSelection();
  assert.deepEqual(JSON.parse(readFileSync(join(projects, 'acme', 'companion.json'), 'utf8')), { selected: [], modes: {}, folders: {} });
  assert.throws(() => c.setMode(id, 'always'), /Unknown mode/);
});

test('what the AI sees, by folder: the person\'s folders go, deliverables wait, Moki\'s working files never show', async () => {
  const dir = join(projects, 'gamma');
  for (const [path, text] of [['requisitos-cliente/escopo.md', '# Escopo\n'], ['inbox/us-9.md', '# US 9\n'], ['temporary/scratch.md', 'scratch'],
    ['runs/20261119-0900-review/outputs/report.md', '# Report\n'], ['runs/20261119-0900-review/work/draft.md', 'draft'],
    ['runs/20261119-0900-review/logs/run.md', 'log'], ['runs/20261119-0900-review/state.json', JSON.stringify({ title: 'Review US 9' })]]) {
    mkdirSync(join(dir, ...path.split('/').slice(0, -1)), { recursive: true });
    writeFileSync(join(dir, ...path.split('/')), text);
  }
  const c = openCompanion(root, 'gamma');
  const all = c.allResources().filter((r) => r.source === 'gamma');
  const ids = all.map((r) => r.id);
  const report = label('gamma', 'runs/20261119-0900-review/outputs/report.md');
  const escopo = label('gamma', 'requisitos-cliente/escopo.md');
  assert.ok(ids.includes(report) && ids.includes(escopo) && ids.includes(label('gamma', 'inbox/us-9.md')));
  assert.deepEqual(ids.filter((id) => /temporary\/|state\.json|\/work\/|\/logs\//.test(id)), []);
  assert.equal(all.find((r) => r.id === report)?.description, 'Review US 9', 'a deliverable says which request it answered');
  // Defaults: a folder the person made goes to the AI; the deliverables wait.
  assert.ok(c.resources().some((r) => r.id === escopo));
  assert.ok(!c.resources().some((r) => r.id === report));
  await assert.rejects(() => c.getResource(report), CompanionError);
  // A folder at once, kept in companion.json only where it differs from the default.
  c.setFolder('runs', true);
  c.setFolder('requisitos-cliente', false);
  assert.ok(c.resources().some((r) => r.id === report));
  assert.ok(!c.resources().some((r) => r.id === escopo));
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'companion.json'), 'utf8')).folders, { runs: true, 'requisitos-cliente': false });
  // A file let in from a folder left out is an exception; switching the folder again clears it.
  c.setMode(escopo, 'auto');
  assert.ok(c.resources().some((r) => r.id === escopo));
  c.setFolder('requisitos-cliente', true);
  c.setFolder('requisitos-cliente', false);
  assert.ok(!c.resources().some((r) => r.id === escopo));
  assert.throws(() => c.setFolder('../beta', true), /not in the project/);
  assert.throws(() => c.setFolder('temporary', true), /not in the project/);
});

test('context pack: selected text first within the budget, then related references', async () => {
  const c = openCompanion(root, 'acme');
  const rules = label('acme', 'context/business-rules.md');
  c.select(rules, true);
  const pack = await c.contextPack('Design test cases for the renewal rules', 1000);
  assert.equal(pack.selected[0].resource.id, rules);
  assert.match(pack.selected[0].text, /active contract/);
  assert.ok(pack.used <= pack.budget);
  assert.ok(pack.related.every((r) => !('text' in r)), 'related resources are references only');
  assert.ok(!pack.related.some((r) => r.id === rules), 'no duplicate of a selected resource');
  assert.ok(pack.related.some((r) => r.id === 'skill:test-design'));
  c.clearSelection();
});

test('MCP: initialize, tools/list, tools/call, and every call is logged', async () => {
  const handle = createHandler(openCompanion(root, 'acme'), '');
  const init = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }) as { result: { protocolVersion: string; capabilities: object } };
  assert.equal(init.result.protocolVersion, '2025-03-26');
  assert.equal(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  const list = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) as { result: { tools: { name: string; annotations: { readOnlyHint: boolean } }[] } };
  assert.deepEqual(list.result.tools.map((t) => t.name), ['moki_get_project', 'moki_list_resources', 'moki_search_knowledge', 'moki_get_resource', 'moki_get_context', 'moki_get_agent',
    'moki_record_learning', 'moki_list_learnings', 'moki_get_evolution', 'moki_propose_version', 'moki_lab_create', 'moki_lab_get', 'moki_lab_patch',
    'moki_word_open', 'moki_word_read', 'moki_word_edit']);
  // The evolution tools write only to the evolution registry; the lab tools only to the project's .labs/; the Word tool only
  // to a document of the project open in Word.
  assert.deepEqual(list.result.tools.filter((t) => !t.annotations.readOnlyHint).map((t) => t.name), ['moki_record_learning', 'moki_propose_version', 'moki_lab_create', 'moki_lab_patch', 'moki_word_edit']);
  const call = async (name: string, args: object) => ((await handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name, arguments: args } })) as { result: { content: { text: string }[]; isError: boolean } }).result;
  assert.equal(JSON.parse((await call('moki_get_project', {})).content[0].text).id, 'acme');
  assert.match((await call('moki_search_knowledge', { query: 'renewal' })).content[0].text, /business-rules\.md/);
  assert.match(JSON.parse((await call('moki_get_agent', { name: 'test-designer' })).content[0].text).text, /test/i);
  const refused = await call('moki_get_resource', { id: label('gamma', 'context/private.md') });
  assert.ok(refused.isError);
  assert.ok(!refused.content[0].text.includes('Gamma private'));
  assert.equal(((await handle({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'moki_write', arguments: {} } })) as { error: { code: number } }).error.code, -32602);
  const log = readFileSync(join(projects, 'acme', 'logs', 'companion.log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(log.some((e) => e.tool === 'moki_get_resource' && e.error));
  // Evolution: a learning in the person's words, Mycroft's proposal checked and left waiting (never applied here).
  const taught = JSON.parse((await call('moki_record_learning', { kind: 'skill', name: 'test-design', text: 'Number the cases TC-001.', scope: 'project' })).content[0].text);
  assert.equal(taught.scope, 'project');
  assert.ok(existsSync(join(projects, 'acme', 'learnings.jsonl')));
  assert.equal(JSON.parse((await call('moki_list_learnings', {})).content[0].text).learnings[0].id, taught.id);
  const current = JSON.parse((await call('moki_get_evolution', { kind: 'skill', name: 'test-design' })).content[0].text);
  const broken = await call('moki_propose_version', { kind: 'skill', name: 'test-design', text: current.text.replace('## Human approval points', '## Gates'), reason: 'x' });
  assert.ok(broken.isError && /missing section "## Human approval points"/.test(broken.content[0].text));
  const waiting = await call('moki_propose_version', { kind: 'skill', name: 'test-design', text: current.text.replace('## Purpose', '## Purpose\n\nTC- numbering.'), reason: 'The person numbers cases.', learnings: [taught.id] });
  assert.ok(!waiting.isError);
  assert.equal(JSON.parse((await call('moki_list_learnings', {})).content[0].text).waiting.length, 1);
  assert.equal(JSON.parse((await call('moki_get_evolution', { kind: 'skill', name: 'test-design' })).content[0].text).history.active, 0, 'not applied by the AI');
});

test('MCP: labs are created and changed in the project, tied to the chat, and refused with their issues', async () => {
  const handle = createHandler(openCompanion(root, 'acme'), '', { chat: 'c-1' });
  const call = async (name: string, args: object) => ((await handle({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name, arguments: args } })) as { result: { content: { text: string }[]; isError: boolean } }).result;
  const made = await call('moki_lab_create', { template: 'fga' });
  assert.equal(made.isError, false, made.content[0].text);
  const lab = JSON.parse(made.content[0].text) as { id: string; version: number; results: { allowed: number; error: number }[] };
  assert.equal(lab.version, 1);
  assert.equal(lab.results[0].error, 0);
  assert.ok(existsSync(join(root, 'workspace', 'projects', 'acme', '.labs', lab.id, 'manifest.json')));
  assert.equal(JSON.parse(readFileSync(join(root, 'workspace', 'projects', 'acme', '.labs', lab.id, 'manifest.json'), 'utf8')).chat, 'c-1');
  const patched = await call('moki_lab_patch', { id: lab.id, expectedVersion: 1, operations: [{ op: 'remove', kind: 'relation', id: 'zoro-member-devs' }] });
  assert.equal(JSON.parse(patched.content[0].text).version, 2);
  const stale = await call('moki_lab_patch', { id: lab.id, expectedVersion: 1, operations: [{ op: 'remove', kind: 'relation', id: 'zoro-member-auditores' }] });
  assert.ok(stale.isError && /Conflict/.test(stale.content[0].text));
  const invalid = await call('moki_lab_create', { model: { schemaVersion: 1, title: 'x', adapter: 'authorization', entityTypes: [{ id: 'user' }], relationTypes: [], entities: [{ id: 'a', type: 'ghost' }], relations: [], rules: { types: {} }, views: [] } });
  assert.ok(invalid.isError && /entities\[0\]\.type: Unknown entity type ghost/.test(invalid.content[0].text), invalid.content[0].text);
  const got = JSON.parse((await call('moki_lab_get', { id: lab.id, cells: true })).content[0].text) as { results: { cells: Record<string, Record<string, { label: string }>> }[] };
  assert.equal(got.results[0].cells.zoro.doc_a.label, 'Leitor');
  // The log keeps a summary of the arguments, not the model.
  assert.doesNotMatch(readFileSync(openCompanion(root, 'acme').logFile, 'utf8').split('\n').filter(Boolean).at(-1) ?? '', /entityTypes/);
});

test('MCP: the session is bound to one project, or explains why not', async () => {
  assert.deepEqual(bindProject(root, {}, repo), { project: 'acme', reason: '' });
  assert.equal(bindProject(root, { project: 'beta' }, repo).project, 'beta');
  assert.match(bindProject(root, { project: 'nope' }, repo).reason, /no project "nope"/);
  assert.match(bindProject(root, { folder: join(repo, 'docs') }, repo).reason, /more than one/);
  assert.match(bindProject(root, {}, tmpdir()).reason, /not linked/);
  const unbound = createHandler(null, 'not linked');
  const r = await unbound({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'moki_get_project', arguments: {} } }) as { result: { isError: boolean; content: { text: string }[] } };
  assert.ok(r.result.isError);
  assert.equal(r.result.content[0].text, 'not linked');
});

test('MCP server over stdio', () => {
  const input = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'moki_list_resources', arguments: { kind: 'context' } } },
  ].map((m) => JSON.stringify(m)).join('\n');
  const out = spawnSync(process.execPath, [join(ROOT, 'ide', 'mcp', 'server.ts'), '--folder', repo], { input: `${input}\nnot json\n`, encoding: 'utf8', env: { ...process.env, QA_ROOT: root, QA_WORKSPACE: '' }, timeout: 20000 });
  assert.equal(out.status, 0, out.stderr);
  const replies = out.stdout.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(replies.length, 3);
  assert.equal(replies[0].result.serverInfo.name, 'moki');
  assert.match(replies[1].result.content[0].text, /business-rules\.md/);
  assert.equal(replies[2].error.code, -32700);
  assert.ok(existsSync(join(projects, 'acme', 'logs', 'companion.log')));
});

test('a PDF and a file outside the standard folders stay readable, and context stays ahead of them', async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText('implantacao');
  const inbox = join(projects, 'acme', 'inbox');
  mkdirSync(inbox, { recursive: true });
  mkdirSync(join(projects, 'acme', 'anexos'), { recursive: true });
  writeFileSync(join(inbox, 'manual.pdf'), await pdf.save());
  writeFileSync(join(projects, 'acme', 'anexos', 'extra.md'), '# Extra\n\nimplantacao fora do contexto\n');
  const c = openCompanion(root, 'acme');
  const ids = c.resources().map((r) => r.id);
  const rules = ids.indexOf(label('acme', 'context/business-rules.md'));
  const manual = ids.indexOf(label('acme', 'inbox/manual.pdf'));
  const extra = ids.indexOf(label('acme', 'anexos/extra.md'));
  assert.ok(rules >= 0 && manual > rules && extra > rules);
  assert.match((await c.getResource(label('acme', 'inbox/manual.pdf'))).text, /implantacao/);
  assert.match((await c.getResource(label('acme', 'anexos/extra.md'))).text, /fora do contexto/);
  assert.ok(!ids.some((id) => id.endsWith('.env')));
});
