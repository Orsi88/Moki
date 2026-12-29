// The desktop service: projects, workspaces, tags, linked folders, search and settings. The fixture is tests/desktop-fixture.ts; this file has a folder of its own.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import { callService, createService, ServiceError, type FileContent, type TreeNode } from '../desktop/service.ts';
import { type LaunchResult } from '../desktop/launcher.ts';
import { folderArg } from '../desktop/shell-folder.ts';
import { listActivities } from '../scripts/lib/activities.ts';
import { buildXlsx } from '../scripts/xlsx.mjs';
import { ROOT } from '../scripts/lib/repo.mjs';
import { createProject, machineName, projectSummary, slugify } from '../scripts/lib/core.ts';
import { desktopFixture, type DesktopService, RUN, makeDocx } from './desktop-fixture.ts';

const fx = desktopFixture();
const { root, launched,  } = fx;
let service: DesktopService;
before(() => { service = fx.service; }); // after the fixture's own before()


const flatten = (nodes: TreeNode[]): TreeNode[] => nodes.flatMap((n) => [n, ...flatten(n.children ?? [])]);

test('projects and project creation', async () => {
  assert.deepEqual((await service.projects()).map((p) => p.id), ['acme']);
  const created = service.createProject('Billing Portal — Fase 2');
  assert.equal(created.id, 'billing-portal-fase-2');
  assert.equal(created.name, 'Billing Portal — Fase 2');
  assert.ok(existsSync(join(root, 'workspace', 'projects', 'billing-portal-fase-2', 'context', 'index.md')));
  assert.throws(() => service.createProject('Billing Portal — Fase 2'), /already exists/);
  assert.throws(() => service.createProject('   '), ServiceError);
  assert.equal(slugify('Ação & Crítica!'), 'acao-critica');
});

test('deleting a project needs the word "delete" and removes only its folder', async () => {
  const linked = mkdtempSync(join(tmpdir(), 'qa-linked-'));
  writeFileSync(join(linked, 'keep.txt'), 'x');
  service.createProject('Doomed');
  const dir = join(root, 'workspace', 'projects', 'doomed');
  const file = join(dir, 'project.json');
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), repository: linked }));
  for (const word of ['', 'Delete', 'excluir', 'delete ']) assert.throws(() => service.deleteProject('doomed', word), /Type delete/);
  assert.ok(existsSync(dir));
  assert.throws(() => service.deleteProject('../doomed', 'delete'), /Unknown project/);
  assert.equal(service.deleteProject('doomed', 'delete'), true);
  assert.ok(!existsSync(dir));
  assert.ok(existsSync(join(linked, 'keep.txt')), 'the linked folder stays');
  assert.ok(!(await service.projects()).some((p) => p.id === 'doomed'));
  rmSync(linked, { recursive: true, force: true });
});

test('suspending moves the project out of every listing and resuming brings it back as it was', async () => {
  const tag = service.saveTag({ name: 'Sleepy tag' });
  service.createProject('Sleepy');
  service.setProjectTags('sleepy', [tag.id]);
  const dir = join(root, 'workspace', 'projects', 'sleepy');
  writeFileSync(join(dir, 'inbox', 'note.md'), 'zzz-unique-word');
  assert.equal((await service.search('zzz-unique-word', [])).files.length, 1);

  // A project with a terminal still running is not moved (its files are open, and Windows would refuse).
  const busy = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {}, runningTerminals: (p) => (p === 'sleepy' ? 1 : 0) });
  assert.throws(() => busy.suspendProject('sleepy'), /still running.*terminal/);
  assert.throws(() => service.suspendProject('../sleepy'), /Unknown project/);

  assert.equal(service.suspendProject('sleepy'), true);
  assert.ok(!existsSync(dir));
  assert.ok(!(await service.projects()).some((p) => p.id === 'sleepy'));
  assert.deepEqual(service.suspendedProjects(), [{ id: 'sleepy', name: 'Sleepy' }]);
  assert.equal((await service.search('zzz-unique-word', [])).files.length, 0, 'search does not read a suspended project');
  assert.throws(() => service.createProject('Sleepy'), /already exists \(suspended\)/);
  service.removeTag(tag.id); // removed while suspended: resuming drops it from the project

  assert.throws(() => service.resumeProject('acme'), /Unknown suspended project/);
  assert.equal(service.resumeProject('sleepy').id, 'sleepy');
  assert.ok(existsSync(join(dir, 'inbox', 'note.md')));
  assert.deepEqual(projectSummary('sleepy', root).tags, []);
  assert.deepEqual(service.suspendedProjects(), []);
  service.deleteProject('sleepy', 'delete');
});

test('tree lists the project, hides dot files and shows runs only as their deliveries', () => {
  const tree = service.tree('acme');
  assert.deepEqual(tree.slice(0, 3).map((n) => n.name), ['context', 'inbox', 'runs']);
  const all = flatten(tree);
  assert.equal(all.some((n) => n.name.startsWith('.')), false);
  assert.equal(all.some((n) => n.path === `runs/${RUN}`), false, 'a run is not a folder of the tree');
  assert.throws(() => service.tree('../..'), /Unknown project/);
});

test('project name and description updates preserve all other project settings', async () => {
  const before = (await service.projects()).find((p) => p.id === 'acme')!;
  const file = join(root, 'workspace', 'projects', 'acme', 'project.json');
  const data = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  assert.throws(() => service.setProjectName('acme', '   '), /name/);
  assert.throws(() => service.setProjectName('../acme', 'Wrong'), /Unknown project/);
  assert.throws(() => service.setProjectDescription('acme', 'x'.repeat(2001)), /2000/);
  const renamed = service.setProjectName('acme', '  New title  ');
  assert.equal(renamed.id, 'acme');
  assert.equal(renamed.name, 'New title');
  assert.equal(renamed.description, before.description);
  assert.equal((await service.projects()).find((p) => p.id === 'acme')!.name, 'New title'); // the list is not kept stale by the scan cache
  const described = service.setProjectDescription('acme', 'First line\nSecond line');
  assert.equal(described.name, 'New title');
  assert.equal(described.description, 'First line\nSecond line');
  assert.equal((await service.projects()).find((p) => p.id === 'acme')!.description, 'First line\nSecond line');
  const after = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  assert.deepEqual({ ...after, name: data.name, description: data.description }, data);
  service.setProjectName('acme', before.name);
  service.setProjectDescription('acme', before.description);
});

test('project settings keep the name, the description\'s lines, the defaults and the instructions at start; a default agent is turned on', () => {
  const file = join(root, 'workspace', 'projects', 'acme', 'project.json');
  const before = readFileSync(file, 'utf8');
  try {
    const summary = service.setupProject('acme', {
      name: 'Logs do pagamento', description: 'Linha um\nLinha dois', linkedSkills: [],
      defaults: [{ kind: 'agent', id: 'failure-analyst' }, { kind: 'skill', id: 'failure-analysis' }, { kind: 'activity', id: 'failure' }],
      startInstructions: 'Horário de Brasília.\nResponda em tópicos.',
    });
    assert.equal(summary.name, 'Logs do pagamento');
    assert.equal(summary.description, 'Linha um\nLinha dois');
    assert.deepEqual(summary.defaults.map((d) => `${d.kind}:${d.id}`), ['agent:failure-analyst', 'skill:failure-analysis', 'activity:failure']);
    assert.equal(summary.startInstructions, 'Horário de Brasília.\nResponda em tópicos.');
    assert.ok(service.projectAgents('acme').includes('failure-analyst'));
    // Not available here: refused, and nothing is written.
    assert.throws(() => service.setupProject('acme', { description: '', linkedSkills: [], defaults: [{ kind: 'agent', id: 'nao-existe' }] }), /Not available as a default here: nao-existe/);
    assert.throws(() => service.setupProject('acme', { description: '', linkedSkills: [], defaults: [{ kind: 'operation', id: 'nenhuma' }] }), /Not available as a default here/);
    assert.throws(() => service.setupProject('acme', { description: '', linkedSkills: [], defaults: [{ kind: 'robot', id: 'x' }] }), /Invalid project defaults/);
    assert.throws(() => service.setupProject('acme', { name: '  ', description: '', linkedSkills: [] }), /Give the project a name/);
    // An older caller that sends neither keeps them.
    assert.equal(service.setupProject('acme', { description: 'Outra', linkedSkills: [] }).defaults.length, 3);
  } finally { writeFileSync(file, before); }
});

test('an AI opened in the project starts with its defaults: one activity without files runs, anything else waits', () => {
  const file = join(root, 'workspace', 'projects', 'acme', 'project.json');
  const before = readFileSync(file, 'utf8');
  service.saveActivity({ label: 'Resumo rápido', description: '', category: '', kind: 'prompt', target: '', files: 'none', note: '', tags: [], template: 'Resuma o estado do projeto em três linhas.' });
  const own = listActivities(root, 'acme').find((a) => a.label === 'Resumo rápido');
  assert.ok(own);
  try {
    assert.deepEqual(service.startOf('acme', 'claude', 'English'), { prompt: '', label: '', several: false }); // nothing set
    service.setupProject('acme', { description: '', linkedSkills: [], defaults: [{ kind: 'activity', id: own.id }], startInstructions: 'Seja breve.' });
    const run = service.startOf('acme', 'claude', 'Portuguese (pt-BR)');
    assert.match(run.prompt, /Resuma o estado do projeto em três linhas\./);
    assert.match(run.prompt, /Additional instructions: Seja breve\./);
    assert.match(run.prompt, new RegExp(`add --activity ${own.id} to npm run new-run`)); // its origin is recorded, as for any activity
    assert.equal(run.label, 'Resumo rápido');
    service.setupProject('acme', { description: '', linkedSkills: [], defaults: [{ kind: 'agent', id: 'failure-analyst' }], startInstructions: '' });
    const waits = service.startOf('acme', 'claude', 'English');
    assert.match(waits.prompt, /Act as the failure-analyst agent/);
    assert.match(waits.prompt, /wait for it: do not start any work before that/);
    assert.deepEqual({ label: waits.label, several: waits.several }, { label: 'failure-analyst', several: false });
    service.setupProject('acme', { description: '', linkedSkills: [], defaults: [{ kind: 'agent', id: 'failure-analyst' }, { kind: 'skill', id: 'failure-analysis' }] });
    assert.deepEqual({ label: service.startOf('acme', 'claude', 'English').label, several: service.startOf('acme', 'claude', 'English').several }, { label: '', several: true });
  } finally {
    writeFileSync(file, before);
    service.deleteActivity(own.id);
  }
});

test('project settings and the workspace settings mirror each other through the project\'s own tag', () => {
  const other = service.createProject('Mirror Other').id;
  const third = service.createProject('Mirror Third').id; // so two projects are not every project
  const own = service.saveActivity({ label: 'Checklist do log', description: '', category: '', kind: 'prompt', target: '', files: 'none', note: '', tags: [`project:${other}`], template: 'Revise o log.' });
  const style = service.saveTemplate({ name: 'Cliente', tags: [`project:${other}`], style: {} as never });
  const tagsOf = () => listActivities(root).find((a) => a.id === own.id)!.tags;
  const reach = () => service.projectLinks('acme');
  try {
    assert.equal(reach().activities.find((a) => a.id === own.id)?.state, 'off');
    assert.equal(reach().templates.find((t) => t.id === style.id)?.state, 'off');
    // Checked in the project: the project's tag, as Settings › Activities and Templates show it; the template picked is in use.
    service.setProjectLinks('acme', { activities: { [own.id]: true }, templates: { [style.id]: true }, template: style.id });
    assert.deepEqual(tagsOf(), [`project:${other}`, 'project:acme']);
    assert.deepEqual(service.templates().find((t) => t.id === style.id)?.tags, [`project:${other}`, 'project:acme']);
    assert.deepEqual(reach().templates.filter((t) => t.inUse).map((t) => t.id), [style.id]);
    // Tagged in the workspace's settings: the project sees it the same way.
    service.saveActivity({ ...own, id: own.id, kind: 'prompt', target: '', files: 'none', template: 'Revise o log.', tags: [`project:${other}`] });
    assert.equal(reach().activities.find((a) => a.id === own.id)?.state, 'off');
    service.saveActivity({ ...own, id: own.id, kind: 'prompt', target: '', files: 'none', template: 'Revise o log.', tags: [`project:${other}`, 'project:acme'] });
    assert.equal(reach().activities.find((a) => a.id === own.id)?.state, 'own');
    // Unchecked here: only this project's tag goes, and the template goes back to the automatic choice.
    service.setProjectLinks('acme', { activities: { [own.id]: false }, templates: { [style.id]: false }, template: null });
    assert.deepEqual(tagsOf(), [`project:${other}`]);
    assert.ok(!reach().templates.find((t) => t.id === style.id)?.inUse);
    // The template for every project stays; a Moki activity cannot be linked here.
    const general = service.templates().find((t) => !t.tags.length)!;
    assert.throws(() => service.setProjectLinks('acme', { templates: { [general.id]: false } }), /template for every project stays/);
    assert.throws(() => service.setProjectLinks('acme', { activities: { review: false } }), /Only your own activities/);
    // MCP servers are only shown here.
    assert.ok(Array.isArray(reach().mcp));
  } finally {
    service.deleteActivity(own.id);
    service.removeTemplate(style.id);
    service.deleteProject(other, 'delete');
    service.deleteProject(third, 'delete');
  }
});

test('tags share context between projects; launch lists it and applies exclusions', async () => {
  const projects = join(root, 'workspace', 'projects');
  try {
    const a = service.saveTag({ name: 'Pagamentos' });
    assert.equal(a.id, 'pagamentos');
    assert.equal(service.saveTag({ name: 'Pagamentos' }).id, a.id, 'same name returns the existing tag');
    assert.throws(() => service.saveTag({ name: '  ' }), /name is required/);
    const other = service.createProject('Docs', 'qa', null, [a.id, 'unknown']);
    assert.deepEqual(other.tags, [a.id], 'unknown ids are dropped');
    service.createProject('Plain');
    writeFileSync(join(projects, 'docs', 'context', 'rules.md'), '# Rules');
    writeFileSync(join(projects, 'docs', 'inbox', 'secret.md'), 'not shared');
    writeFileSync(join(projects, 'plain', 'inbox', 'flow.md'), '# Flow');
    assert.deepEqual(service.setFileTags('plain', 'inbox/flow.md', [a.id]), [a.id]);
    assert.throws(() => service.setFileTags('plain', '../docs/inbox/secret.md', [a.id]), ServiceError);
    assert.throws(() => service.setFileTags('plain', 'inbox/missing.md', [a.id]), /not found/);
    assert.throws(() => service.setFileTags('plain', 'project.json', [a.id]), /cannot be tagged/);

    assert.deepEqual(service.contextChoice('acme').shared, [], 'acme has no tags yet');
    service.setProjectTags('acme', [a.id]);
    const choice = service.contextChoice('acme');
    assert.ok(choice.own.includes('workspace/projects/acme/context/index.md'));
    const sources = choice.shared[0].sources;
    assert.deepEqual(sources.map((s) => [s.project, s.whole]), [['docs', true], ['plain', false]]);
    assert.ok(sources[0].paths.includes('workspace/projects/docs/context/rules.md'));
    assert.ok(!sources[0].paths.some((p) => p.includes('/inbox/')), 'the inbox of a tagged project is not shared');
    assert.deepEqual(sources[1].paths, ['workspace/projects/plain/inbox/flow.md']);

    const base = { project: 'acme', activity: 'open', tool: 'print', files: [], language: 'English', note: '' };
    assert.throws(() => service.launch({ ...base, exclude: ['workspace/projects/docs/inbox/secret.md'] }), /Not in this project's context/);
    const r = service.launch({ ...base, exclude: ['workspace/projects/docs/context/rules.md', 'workspace/projects/acme/context/index.md'] });
    assert.match(r.prompt, /Shared context I authorize .*tag Pagamentos, project docs: [^;]*workspace\/projects\/docs\/context\/index\.md[^;]*; tag Pagamentos, project plain: workspace\/projects\/plain\/inbox\/flow\.md\./);
    assert.doesNotMatch(r.prompt, /docs\/context\/rules\.md|secret\.md/);
    assert.match(r.prompt, /Do not use these files of this project in this activity: workspace\/projects\/acme\/context\/index\.md\./);

    service.removeTag(a.id);
    assert.deepEqual(service.tags(), []);
    assert.deepEqual((await service.projects()).find((p) => p.id === 'acme')?.tags, []);
    assert.deepEqual(service.fileTags('plain'), {});
    assert.doesNotMatch(service.launch(base).prompt, /Shared context/);
  } finally {
    for (const p of ['docs', 'plain']) rmSync(join(projects, p), { recursive: true, force: true });
    rmSync(join(root, 'workspace', 'tags.json'), { force: true });
  }
});

test('linked folders: several per project, each in the tree and the IDE, unlinked or made the main one without losing files', async () => {
  createProject('several', 'Several', root);
  const file = join(root, 'workspace', 'projects', 'several', 'project.json');
  const make = (name: string) => { const d = realpathSync(mkdtempSync(join(tmpdir(), `qa-${name}-`))); writeFileSync(join(d, 'README.md'), `# ${name}`); return d; };
  const [app, lib, docs] = [make('app'), make('lib'), make('docs')];
  let pick: string | null = null;
  const svc = createService(root, { ...noLaunch, pickFolder: async () => pick, runCommand: undefined } as never);
  try {
    for (const d of [app, lib, docs]) { pick = d; await svc.linkRepository('several'); }
    const keys = (await svc.tree('several')).filter((n) => n.linked).map((n) => [n.path, n.linked, !!n.mainFolder]);
    assert.deepEqual(keys.map((k) => k[1]), [app, lib, docs], 'the first one linked is the main one, the others follow');
    assert.equal(keys[0][0], '@folder');
    assert.ok(keys.slice(1).every((k) => String(k[0]).startsWith('@qa-') && !k[2]));
    const libKey = String(keys[1][0]);
    assert.equal((svc.readFile('several', `${libKey}/README.md`) as Extract<FileContent, { kind: 'markdown' }>).text, '# lib', 'a file of another folder opens by its path');
    assert.equal((await svc.projects()).find((p) => p.id === 'several')?.repository, app, 'the AI still starts in the main one');
    await assert.rejects(svc.deleteEntry('several', libKey), /stays/);
    pick = lib;
    await assert.rejects(svc.linkRepository('several', '@nope'), /not linked/);
    svc.makeMainFolder('several', libKey);
    assert.equal((await svc.projects()).find((p) => p.id === 'several')?.repository, lib);
    const tree = (await svc.tree('several')).filter((n) => n.linked);
    assert.deepEqual(tree.map((n) => n.linked), [lib, app, docs]);
    svc.unlinkFolder('several', String(tree[2].path));
    assert.deepEqual((await svc.tree('several')).filter((n) => n.linked).map((n) => n.linked), [lib, app]);
    assert.ok(existsSync(join(docs, 'README.md')), 'unlinking deletes nothing');
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).repositories.length, 3, 'what the project knows about it stays');
    svc.unlinkFolder('several', '@folder');
    assert.equal((await svc.projects()).find((p) => p.id === 'several')?.repository, app, 'the next folder becomes the main one');
    // Linked on another computer: shown empty with where it was, until chosen here.
    rmSync(lib, { recursive: true });
    assert.deepEqual((await svc.tree('several')).filter((n) => n.linked).map((n) => [n.linked, n.away !== undefined]), [[app, false]],
      'a folder gone from this computer and recorded nowhere else is not listed as here');
  } finally { for (const d of [app, lib, docs]) rmSync(d, { recursive: true, force: true }); }
});

test('linked folder: linking records it and backs up its AI settings inside it', async () => {
  createProject('linked', 'Linked', root);
  const project = join(root, 'workspace', 'projects', 'linked');
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'qa-repo-')));
  mkdirSync(join(repo, '.claude', 'worktrees', 'copy'), { recursive: true });
  writeFileSync(join(repo, '.claude', 'settings.json'), '{"a":1}');
  mkdirSync(join(repo, '.agents'));
  writeFileSync(join(repo, '.agents', 'x.md'), 'x');
  writeFileSync(join(repo, 'AGENTS.md'), '# repo');
  const prompts: string[] = [];
  const opened: string[] = [];
  let pick: string | null = null;
  const svc = createService(root, {
    launch: (_t, prompt): LaunchResult => { prompts.push(prompt); return { opened: true, message: 'fake' }; },
    openFolder: (f) => { opened.push(f); },
    openPath: () => {},
    pickFolder: async () => pick,
  });
  try {
    assert.equal((await svc.projects()).find((p) => p.id === 'linked')?.repository, '');
    assert.throws(() => svc.openLinkedFolder('linked'), /No folder is linked/);
    assert.equal(await svc.linkRepository('linked'), null, 'cancelled dialog');
    for (const [bad, msg] of [[join(repo, 'nope'), /not found/], [root, /outside Moki/], [join(root, 'skills'), /outside Moki/], [homedir(), /user folder/]] as const) {
      pick = bad;
      await assert.rejects(svc.linkRepository('linked'), msg);
    }
    const file = join(project, 'project.json');
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), repositories: [{ name: 'app', localPath: repo, writeAllowed: true }] }));
    assert.equal((await svc.projects()).find((p) => p.id === 'linked')?.repository, '', 'a localPath alone is not the linked folder');
    pick = repo;
    const r = await svc.linkRepository('linked');
    assert.equal(r?.repository, repo);
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).repositories, [{ name: 'app', localPath: repo, localPaths: { [machineName()]: repo }, writeAllowed: true, linkedFolder: true }]);
    assert.equal(dirname(String(r?.backup)), join(repo, '.moki-backup'));
    assert.match(String(r?.backup), /[\\/]link-\d{8}-\d{6}$/);
    assert.equal(readFileSync(join(String(r?.backup), '.claude', 'settings.json'), 'utf8'), '{"a":1}');
    assert.ok(existsSync(join(String(r?.backup), '.agents', 'x.md')) && existsSync(join(String(r?.backup), 'AGENTS.md')));
    assert.ok(!existsSync(join(String(r?.backup), '.claude', 'worktrees')), 'worktrees are not copied');
    assert.deepEqual(readdirSync(repo).sort(), ['.agents', '.claude', '.moki-backup', 'AGENTS.md'], 'only the backup is added');
    assert.equal(readFileSync(join(repo, '.claude', 'settings.json'), 'utf8'), '{"a":1}', 'the originals stay');
    assert.ok(svc.openLinkedFolder('linked') && opened[0] === repo);
    svc.launch({ project: 'linked', activity: 'open', tool: 'claude', files: [], language: 'English', note: '' });
    assert.match(prompts[0], new RegExp(`Linked folder \\(the system's repository\\): ${repo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.`));
    const empty = realpathSync(mkdtempSync(join(tmpdir(), 'qa-repo-')));
    pick = empty;
    const r2 = await svc.linkRepository('linked');
    assert.equal(r2?.backup, undefined, 'nothing to back up');
    const repos = JSON.parse(readFileSync(file, 'utf8')).repositories;
    assert.deepEqual(repos.map((x: { linkedFolder?: boolean; alsoLinked?: boolean }) => [x.linkedFolder, x.alsoLinked]), [[true, undefined], [undefined, true]], 'a second folder goes beside the main one');
    assert.deepEqual((await svc.projects()).find((p) => p.id === 'linked')?.repository, repo, 'the main one stays');
    rmSync(empty, { recursive: true });
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('open a folder: the name is yours, the folder shows live in the tree as @folder, and opens in an IDE', async () => {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'qa-open-')));
  const folder = join(repo, 'loja');
  mkdirSync(join(folder, 'docs'), { recursive: true });
  mkdirSync(join(folder, 'node_modules', 'x'), { recursive: true });
  writeFileSync(join(folder, 'docs', 'us-1.md'), '# US-1');
  writeFileSync(join(repo, 'fora.md'), 'secret');
  let pick: string | null = null;
  const ran: [string, string[]][] = [];
  const svc = createService(root, {
    launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {}, pickFolder: async () => pick,
    detectTools: () => ({ vscode: true }) as Record<string, boolean>,
    runCommand: async (cmd, args) => { ran.push([cmd, args]); return ''; },
  });
  try {
    assert.equal(await svc.pickFolder(), null, 'cancelled dialog');
    pick = folder;
    assert.deepEqual(await svc.pickFolder(), { folder, name: 'loja' }, 'a suggestion only: the UI asks the name');
    const made = svc.createProject('Loja Virtual', 'minimal', folder, []);
    assert.equal(made.id, 'loja-virtual');
    assert.equal(made.repository, folder);
    const again = await svc.pickFolder();
    assert.equal(again?.project?.id, 'loja-virtual', 'the same folder opens its project');

    // The tree starts with the linked folder, live, without node_modules.
    const top = svc.tree('loja-virtual')[0];
    assert.deepEqual([top.name, top.path, top.linked], ['loja', '@folder', folder]);
    assert.deepEqual(top.children?.map((n) => n.path), ['@folder/docs']);
    assert.deepEqual(top.children?.[0].children?.map((n) => n.path), ['@folder/docs/us-1.md']);
    // Its files are read, edited and created in place; nothing outside it is reachable.
    assert.equal((await svc.readFile('loja-virtual', '@folder/docs/us-1.md')).kind, 'markdown');
    svc.writeFile('loja-virtual', '@folder/docs/us-1.md', '# US-1 v2');
    assert.equal(readFileSync(join(folder, 'docs', 'us-1.md'), 'utf8'), '# US-1 v2');
    assert.equal(svc.createEntry('loja-virtual', '@folder/docs', 'us-2', 'file'), '@folder/docs/us-2.md');
    assert.ok(existsSync(join(folder, 'docs', 'us-2.md')));
    // Renamed in place too, files and folders; the linked folder itself keeps its name.
    assert.equal(svc.renameEntry('loja-virtual', '@folder/docs/us-2.md', 'us-3'), '@folder/docs/us-3.md');
    assert.ok(existsSync(join(folder, 'docs', 'us-3.md')) && !existsSync(join(folder, 'docs', 'us-2.md')));
    assert.equal(svc.renameEntry('loja-virtual', '@folder/docs', 'historias'), '@folder/historias');
    assert.ok(existsSync(join(folder, 'historias', 'us-1.md')));
    assert.equal(svc.renameEntry('loja-virtual', '@folder/historias', 'docs'), '@folder/docs');
    assert.throws(() => svc.renameEntry('loja-virtual', '@folder', 'outra'), /keeps its name/);
    assert.throws(() => svc.renameEntry('loja-virtual', '@folder/../fora.md', 'x'), ServiceError);
    for (const bad of ['@folder/../fora.md', '@folder/../../x']) assert.throws(() => svc.readFile('loja-virtual', bad), ServiceError, bad);
    assert.throws(() => svc.setFileTags('loja-virtual', '@folder/docs/us-1.md', []), /linked folder/);
    assert.throws(() => svc.readFile('acme', '@folder/x.md'), /no linked folder/);

    // Open in the IDE: only an editor, installed, on the linked folder.
    assert.equal(await svc.openInEditor('loja-virtual', 'vscode'), true);
    assert.deepEqual(ran, [['code', [folder]]]);
    await assert.rejects(svc.openInEditor('loja-virtual', 'claude'), /IDE/);
    await assert.rejects(svc.openInEditor('loja-virtual', 'cursor'), /not installed/);
    await assert.rejects(svc.openInEditor('acme', 'vscode'), /no linked folder/);
    rmSync(join(root, 'workspace', 'projects', 'loja-virtual'), { recursive: true, force: true });
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('linked folder: a project can be created from an existing folder chosen in the dialog', async () => {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'qa-repo-')));
  writeFileSync(join(repo, 'CLAUDE.md'), '# repo');
  mkdirSync(join(repo, '.git', 'info'), { recursive: true });
  writeFileSync(join(repo, '.git', 'info', 'exclude'), '# git ls-files --others --exclude-from=.git/info/exclude');
  let pick: string | null = null;
  const svc = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {}, pickFolder: async () => pick });
  try {
    assert.equal(await svc.pickFolder(), null, 'cancelled dialog');
    assert.throws(() => svc.createProject('From folder', 'qa', repo), /Choose the folder again/, 'only a picked folder');
    pick = root;
    await assert.rejects(svc.pickFolder(), /outside Moki/);
    pick = repo;
    assert.deepEqual(await svc.pickFolder(), { folder: repo, name: basename(repo) });
    assert.throws(() => svc.createProject('From folder', 'qa', join(repo, 'x')), /Choose the folder again/);
    const created = svc.createProject('From folder', 'blank', repo);
    assert.equal(created.id, 'from-folder');
    assert.equal(created.repository, repo);
    assert.equal(readFileSync(join(String(created.backup), 'CLAUDE.md'), 'utf8'), '# repo');
    assert.equal(dirname(String(created.backup)), join(repo, '.moki-backup'));
    const exclude = () => readFileSync(join(repo, '.git', 'info', 'exclude'), 'utf8');
    assert.equal(exclude(), '# git ls-files --others --exclude-from=.git/info/exclude\n.moki-backup/\n');
    pick = repo;
    assert.equal((await svc.pickFolder())?.project?.id, 'from-folder', 'a linked folder opens its project');
    assert.throws(() => svc.createProject('Twice', 'qa', repo), /Choose the folder again/, 'no second project for it');
    rmSync(join(root, 'workspace', 'projects', 'from-folder'), { recursive: true });
    await svc.pickFolder(); // no project has it now
    svc.createProject('Twice', 'qa', repo);
    assert.equal(exclude().match(/\.moki-backup\//g)?.length, 1, 'added once');
    assert.throws(() => svc.createProject('Again', 'qa', repo), /Choose the folder again/, 'a pick is used once');
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('"Open in Moki": the folder in the arguments, taken once, answered like the folder dialog', async () => {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'qa-open-')));
  writeFileSync(join(repo, 'a.txt'), 'x');
  try {
    assert.equal(folderArg(['Moki.exe', '--allow-file-access-from-files', repo], '/', false), repo, 'packaged: skips Chromium switches');
    assert.equal(folderArg(['electron', root], '/', true), null, 'from source: the app root is never the folder');
    assert.equal(folderArg(['electron', root, repo], '/', true), repo);
    assert.equal(folderArg(['electron', '--inspect=0', '--remote-debugging-port=0', root], '/', true, root), null, 'from source with switches first (Playwright): the app root is still not the folder');
    assert.equal(folderArg(['Moki', pathToFileURL(repo).href], '/', false), repo, 'a file:// URI');
    assert.equal(folderArg(['Moki', basename(repo)], dirname(repo), false), repo, 'relative to the working directory');
    assert.equal(folderArg(['Moki', join(repo, 'a.txt')], '/', false), null, 'a file is not a folder');
    assert.equal(folderArg(['Moki', join(repo, 'missing')], '/', false), null);

    assert.equal(createService(root, noLaunch).openedFolder(), null, 'no dependency');
    let asked: string | null = repo;
    const svc = createService(root, { ...noLaunch, openedFolder: () => { const f = asked; asked = null; return f; } });
    assert.deepEqual(svc.openedFolder(), { folder: repo, name: basename(repo) });
    assert.equal(svc.openedFolder(), null, 'taken once');
    const made = svc.createProject('Opened', 'minimal', repo, []);
    assert.equal(made.repository, repo, 'the folder it offered can be linked');
    asked = repo;
    assert.equal(svc.openedFolder()?.project?.id, 'opened', 'a linked folder opens its project');
    asked = root;
    assert.throws(() => svc.openedFolder(), /outside Moki/);
    assert.deepEqual(await callService(svc, 'openedFolder', []), { ok: true, value: null });
  } finally {
    rmSync(join(root, 'workspace', 'projects', 'opened'), { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------- Skills & agents dialog

const b64 = (s: string) => Buffer.from(s).toString('base64');

const noLaunch = { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {} };

const openAcme = { project: 'acme', activity: 'open', tool: 'print', files: [], language: 'English', note: '' };

test('repository tab: installs, agents and removals in a linked .claude need confirmation and a backup; writeAllowed: false refuses', async () => {
  const fakeFetch = (async (url: string) => {
    const ok = url.includes('/api/skills/good/lint/bundle');
    return new Response(JSON.stringify(ok ? { files: [{ path: 'SKILL.md', content_base64: b64('---\nname: lint\ndescription: Lints\n---') }] } : {}), { status: ok ? 200 : 404 });
  }) as typeof fetch;
  const home = mkdtempSync(join(tmpdir(), 'qa-home-'));
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'qa-repo-')));
  const svc = createService(root, { ...noLaunch, home, fetch: fakeFetch, trash: async (p) => { rmSync(p, { recursive: true, force: true }); } });
  createProject('repo-tab', 'Repo tab', root);
  const project = join(root, 'workspace', 'projects', 'repo-tab');
  const backups = () => (existsSync(join(project, 'backups')) ? readdirSync(join(project, 'backups')).filter((n) => n.startsWith('claude-')) : []);

  // Without a linked folder, the project's own skills folder.
  mkdirSync(join(project, 'skills', 'old'), { recursive: true });
  writeFileSync(join(project, 'skills', 'old', 'SKILL.md'), '---\nname: old\ndescription: Old one\n---');
  assert.deepEqual(svc.projectItems('repo-tab').skills, [{ name: 'old', description: 'Old one' }]);
  await assert.rejects(svc.removeProjectItem('repo-tab', 'skill', '../skills'), /not installed/);
  await assert.rejects(svc.removeProjectItem('repo-tab', 'file', 'old'), /Unknown kind/);
  await svc.removeProjectItem('repo-tab', 'skill', 'old');
  assert.deepEqual(svc.projectItems('repo-tab').skills, []);

  const json = join(project, 'project.json');
  const setLink = (extra: Record<string, unknown>) => writeFileSync(json, JSON.stringify({ ...JSON.parse(readFileSync(json, 'utf8')), repositories: [{ name: 'app', localPath: repo, linkedFolder: true, ...extra }] }));
  setLink({});
  mkdirSync(join(repo, '.claude'));
  writeFileSync(join(repo, '.claude', 'settings.json'), '{"before":true}');

  assert.throws(() => svc.installSkill('repo-tab', 'good/lint', 'project'), /Confirm the install/);
  setLink({ writeAllowed: false });
  assert.throws(() => svc.installSkill('repo-tab', 'good/lint', 'project', true), /does not allow writing/);
  assert.deepEqual(backups(), []);
  setLink({});
  const installed = await svc.installSkill('repo-tab', 'good/lint', 'project', true);
  assert.ok(existsSync(join(repo, '.claude', 'skills', 'lint', 'SKILL.md')) && !existsSync(join(project, 'skills', 'lint')));
  assert.equal(readFileSync(join(installed.backup!, '.claude', 'settings.json'), 'utf8'), '{"before":true}');
  assert.equal(existsSync(join(installed.backup!, '.claude', 'skills')), false, 'the backup is the .claude from before the install');

  const label = `${repo.split(sep).join('/')}/.claude`;
  assert.deepEqual(svc.scopeAgents('repo-tab', 'project').folder, `${label}/skills`);
  const agent = { name: 'Repo Tester', description: 'Tests this repository with @lint.', skills: ['lint', 'failure-analysis'], scope: 'project' };
  assert.throws(() => svc.createScopeAgent('repo-tab', agent), /Confirm the agent/);
  const made = svc.createScopeAgent('repo-tab', agent, true);
  assert.equal(made.file, join(repo, '.claude', 'agents', 'repo-tester.md'));
  assert.ok(readFileSync(made.file, 'utf8').includes(`- \`failure-analysis\`: \`${root.split(sep).join('/')}/skills/failure-analysis/SKILL.md\``), 'framework skills get absolute paths in a repository');
  assert.ok(svc.launch({ ...openAcme, project: 'repo-tab' }).prompt.includes(`follow ${label}/agents/<name>.md and use only the skills it lists): repo-tester.`));

  assert.deepEqual(svc.projectItems('repo-tab'), {
    skillsFolder: `${label}/skills`, agentsFolder: `${label}/agents`,
    skills: [{ name: 'lint', description: 'Lints' }], agents: [{ name: 'repo-tester', description: 'Tests this repository with @lint.' }],
  });
  await assert.rejects(svc.removeProjectItem('repo-tab', 'agent', 'repo-tester'), /Confirm the removal/);
  const removed = await svc.removeProjectItem('repo-tab', 'agent', 'repo-tester', true);
  assert.ok(existsSync(join(removed.backup!, '.claude', 'agents', 'repo-tester.md')) && !existsSync(made.file));
  for (const dir of [repo, home, project]) rmSync(dir, { recursive: true, force: true });
});

test('Settings › General: the pictures folder, the export folder and the language of new projects', async () => {
  const project = join(root, 'workspace', 'projects', 'acme');
  const prefsFile = join(root, 'workspace', 'preferences.json');
  try {
    assert.equal(service.preferences().imagesFolder, 'images');
    service.setPreference('imagesFolder', 'Evidências');
    mkdirSync(join(project, 'inbox', 'pf'), { recursive: true });
    writeFileSync(join(project, 'inbox', 'pf', 'doc.md'), '# Doc\n');
    const saved = service.saveDocImage('acme', 'inbox/pf/doc.md', new Uint8Array(Buffer.from('89504e470d0a1a0a', 'hex')), 'image/png');
    assert.match(saved, /^Evid%C3%AAncias\/print-\d{14}\.png$/); // a Markdown link: the folder is encoded
    assert.ok(existsSync(join(project, 'inbox', 'pf', 'Evidências', saved.split('/')[1])));
    // The UI never sends a path: the export folder comes from the system's dialog (or is cleared).
    assert.throws(() => service.setPreference('exportFolder', 'C:/anything'), /dialog/);
    assert.equal(service.setPreference('exportFolder', '').exportFolder, '');
    assert.throws(() => service.setPreference('imagesFolder', '../out'));
    service.setPreference('deliverableLanguage', 'Spanish');
    const created = service.createProject('Idioma Preferido');
    assert.equal(JSON.parse(readFileSync(join(root, 'workspace', 'projects', created.id, 'project.json'), 'utf8')).deliverableLanguage, 'Spanish');
    rmSync(join(root, 'workspace', 'projects', created.id), { recursive: true, force: true });
  } finally { rmSync(prefsFile, { force: true }); }
});

test('workspaces: each one has its own projects; requests name a workspace outside the default', async () => {
  const outside = mkdtempSync(join(tmpdir(), 'qa-vault-'));
  let pick: string | null = outside;
  const svc = createService(root, { launch: (tool, prompt): LaunchResult => { launched.push({ tool, prompt }); return { opened: true, message: '' }; }, openFolder: () => {}, openPath: () => {}, pickFolder: async () => pick });
  try {
    const start = svc.workspaces();
    assert.equal(start.active, 'default');
    assert.deepEqual(start.list.map((w) => [w.id, w.isDefault]), [['default', true]]);
    const defaultProjects = (await svc.projects()).map((p) => p.id);
    assert.ok(defaultProjects.includes('acme'));

    const client = svc.createWorkspace('Cliente X');
    assert.equal(client.path, join(root, 'workspaces', 'cliente-x'));
    assert.equal(svc.workspaces().active, client.id);
    assert.deepEqual(await svc.projects(), [], 'a new workspace starts empty');
    assert.throws(() => svc.createWorkspace('Cliente X'), /already/);
    const made = svc.createProject('Portal');
    assert.ok(existsSync(join(client.path, 'projects', 'portal', 'project.json')));
    assert.ok(!existsSync(join(root, 'workspace', 'projects', 'portal')));
    writeFileSync(join(client.path, 'projects', 'portal', 'inbox', 'us.md'), '# US');
    const r = svc.launch({ project: made.id, activity: 'review', tool: 'print', files: ['us.md'], language: 'English', note: '' });
    const label = client.path.split(sep).join('/');
    assert.ok(r.prompt.includes(`Workspace folder: ${label}.`));
    assert.ok(r.prompt.includes(`${label}/projects/portal/inbox/us.md`));
    assert.throws(() => svc.readFile('acme', 'context/index.md'), /Unknown project/, 'projects of other workspaces are not reachable');

    const opened = await svc.openWorkspaceFolder();
    assert.equal(opened?.path, outside);
    assert.ok(existsSync(join(outside, 'projects')));
    assert.equal((await svc.openWorkspaceFolder())?.id, opened?.id, 'the same folder is not listed twice');
    pick = root;
    await assert.rejects(svc.openWorkspaceFolder(), /Moki folder itself/);

    assert.equal(svc.renameWorkspace('default', 'Principal').name, 'Principal');
    assert.throws(() => svc.forgetWorkspace('default'), /cannot be removed/);
    svc.forgetWorkspace(opened!.id);
    assert.ok(existsSync(join(outside, 'projects')), 'removing from the list keeps the folder');
    svc.selectWorkspace('default');
    assert.ok((await svc.projects()).some((p) => p.id === 'acme'));
    assert.doesNotMatch(svc.launch({ project: 'acme', activity: 'open', tool: 'print', files: [], language: 'English', note: '' }).prompt, /Workspace folder/);
  } finally {
    svc.selectWorkspace('default');
    rmSync(join(root, 'workspaces'), { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test('search: projects by name, files by name and text, filters by tag', async () => {
  const inbox = join(root, 'workspace', 'projects', 'acme', 'inbox');
  writeFileSync(join(inbox, 'renewal.md'), '# Story\n\nThe user renews the Loan before the due date.');
  try {
    assert.deepEqual(await service.search('', []), { projects: [], files: [], truncated: false }, 'nothing asked, nothing listed');
    assert.deepEqual((await service.search('acm', [])).projects.map((p) => p.id), ['acme']);
    const hit = (await service.search('LOAN', [])).files.find((f) => f.path === 'inbox/renewal.md');
    assert.ok(hit, 'content matches ignore case');
    assert.equal(hit.line, 3);
    assert.match(hit.snippet, /renews the Loan before/);
    assert.ok((await service.search('renewal', [])).files.some((f) => f.path === 'inbox/renewal.md'), 'file names match too');

    const tag = service.saveTag({ name: 'Emprestimos' });
    assert.deepEqual((await service.search('', [tag.id])).files, [], 'no file has the tag yet');
    service.setFileTags('acme', 'inbox/renewal.md', [tag.id]);
    assert.deepEqual((await service.search('', [tag.id])).files.map((f) => f.path), ['inbox/renewal.md']);
    assert.deepEqual((await service.search('', [tag.id])).projects, [], 'the project itself has no tag');
    assert.deepEqual((await service.search('story', [tag.id])).files.map((f) => f.path), ['inbox/renewal.md'], 'text and tag together');
    service.setProjectTags('acme', [tag.id]);
    assert.deepEqual((await service.search('', [tag.id])).projects.map((p) => p.id), ['acme']);
  } finally {
    service.setProjectTags('acme', []);
    rmSync(join(inbox, 'renewal.md'), { force: true });
    rmSync(join(root, 'workspace', 'projects', 'acme', 'tags.json'), { force: true });
    rmSync(join(root, 'workspace', 'tags.json'), { force: true });
  }
});

// ---- ArtCraft apps download (scripts/lib/core.ts CRAFT_APPS, desktop/craft-download.ts) ----

test('expanded search: prefixes distinguish projects, file names and contents', async () => {
  const inbox = join(root, 'workspace', 'projects', 'acme', 'inbox');
  const textFile = join(inbox, 'search-proof.txt');
  const otherFile = join(inbox, 'search-proof.png');
  const wordFile = join(inbox, 'search-proof.docx');
  const pdfFile = join(inbox, 'search-proof.pdf');
  const xlsxFile = join(inbox, 'search-proof.xlsx');
  writeFileSync(textFile, 'A distinctive phrase: quasarneedle');
  writeFileSync(otherFile, 'not an image');
  writeFileSync(wordFile, makeDocx());
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText('pdfuniqueneedle');
  writeFileSync(pdfFile, await pdf.save());
  const layout = JSON.parse(readFileSync(join(ROOT, 'skills', 'test-design', 'assets', 'test-cases.layout.json'), 'utf8'));
  writeFileSync(xlsxFile, buildXlsx(layout, { testCases: [{ source: 'spreadsheetuniqueneedle' }] }));
  try {
    assert.ok((await service.searchExpanded('projeto: acm', [])).projects.some((p) => p.id === 'acme'));
    assert.equal((await service.searchExpanded('projeto: acm', [])).files.length, 0);
    assert.ok((await service.searchExpanded('arquivo: search-proof', [])).files.some((f) => f.path.endsWith('.png')));
    assert.ok((await service.searchExpanded('conteudo: quasarneedle', [])).files.some((f) => f.path.endsWith('.txt')));
    assert.ok((await service.searchExpanded('conteudo: na caixa', [])).files.some((f) => f.path.endsWith('.docx')));
    assert.ok((await service.searchExpanded('conteudo: pdfuniqueneedle', [])).files.some((f) => f.path.endsWith('.pdf')));
    assert.ok((await service.searchExpanded('conteudo: spreadsheetuniqueneedle', [])).files.some((f) => f.path.endsWith('.xlsx')));
    assert.equal((await service.searchExpanded('conteudo: search-proof', [])).files.length, 0);
  } finally {
    rmSync(textFile, { force: true });
    rmSync(otherFile, { force: true });
    rmSync(wordFile, { force: true });
    rmSync(pdfFile, { force: true });
    rmSync(xlsxFile, { force: true });
  }
});

test('notices: a project\'s runs notify once per change, with the kind\'s sound; a project switched off and an off kind give none', () => {
  const runs = join(root, 'workspace', 'projects', 'acme', 'runs');
  const made: string[] = [];
  const run = (id: string, status: string) => { mkdirSync(join(runs, id), { recursive: true }); writeFileSync(join(runs, id, 'state.json'), JSON.stringify({ status, title: `Run ${id}` })); made.push(id); };
  try {
    assert.deepEqual(service.runNotices('acme'), [], 'the first look only records');
    run('2099-01-01-notice-a', 'completed');
    assert.deepEqual(service.runNotices('acme').map((n) => [n.kind, n.state, n.label, n.sound, n.here]), [['activity', 'completed', 'Run 2099-01-01-notice-a', 'bell', true]]);
    assert.deepEqual(service.runNotices('acme'), [], 'once');
    assert.equal(service.setupProject('acme', { description: '', notify: false }).notify, false);
    run('2099-01-01-notice-b', 'awaiting-approval');
    assert.deepEqual(service.runNotices('acme'), [], 'the project is switched off');
    service.setupProject('acme', { description: '', notify: true });
    service.setPreference('notifyActivities', 'off');
    run('2099-01-01-notice-c', 'blocked');
    assert.deepEqual(service.runNotices('acme'), [], 'the kind is off');
  } finally {
    service.setPreference('notifyActivities', 'bell');
    for (const id of made) rmSync(join(runs, id), { recursive: true, force: true });
  }
});
