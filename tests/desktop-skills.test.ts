// The desktop service: skills and set up, agents, activities and runs, MCP. The fixture is tests/desktop-fixture.ts; this file has a folder of its own.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, cpSync, symlinkSync, existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createService } from '../desktop/service.ts';
import { allMarked, toggleMarked } from '../app/src/upload-select.ts';
import { acceptsItem, droppedItem, ITEM_DRAG, itemPayload, parseItem } from '../app/src/item-drag.ts';
import { listActivities } from '../scripts/lib/activities.ts';
import { zip } from '../scripts/lib/zip.mjs';
import { ROOT } from '../scripts/lib/repo.mjs';
import { createProject, projectSummary } from '../scripts/lib/core.ts';
import { desktopFixture, type DesktopService, RUN } from './desktop-fixture.ts';

const fx = desktopFixture();
const { root,  } = fx;
let service: DesktopService;
before(() => { service = fx.service; }); // after the fixture's own before()

test('MCPs: the last section lists the servers configured where the AI tools start', () => {
  writeFileSync(join(root, '.mcp.json'), JSON.stringify({ mcpServers: { jira: {}, playwright: {} } }));
  mkdirSync(join(root, '.codex'), { recursive: true });
  writeFileSync(join(root, '.codex', 'config.toml'), '[mcp_servers.github]\ncommand = "x"\n');
  const mcps = service.tree('acme').at(-1);
  assert.equal(mcps?.name, 'MCPs');
  assert.deepEqual(mcps?.children?.filter((c) => c.mcp === '.mcp.json').map((c) => c.name), ['jira', 'playwright']);
  assert.deepEqual(mcps?.children?.filter((c) => c.mcp === '.codex/config.toml').map((c) => c.name), ['github']);
  rmSync(join(root, '.mcp.json'));
  rmSync(join(root, '.codex'), { recursive: true });
});

test('run details and open activities', () => {
  assert.equal(service.run('acme', RUN).currentStep, 'interview');
  assert.throws(() => service.run('acme', 'nope'), /Unknown activity/);
  assert.throws(() => service.run('../..', RUN), /Unknown project/);
  assert.deepEqual(service.openRuns('acme').map((r) => r.id), [RUN]);
});

test('activity tracking is optional, validated and never creates a run', () => {
  const base = { project: 'acme', activity: 'review', tool: 'print', files: ['us-1.md'], language: 'English', note: '' };
  const token = 'a'.repeat(32);
  const runs = service.activityRuns('acme');
  const result = service.launch({ ...base, trackingId: token });
  assert.match(result.prompt, new RegExp(`use the slug moki-${token}`));
  assert.match(result.prompt, /Do not create a run solely for tracking/);
  assert.deepEqual(service.activityRuns('acme'), runs);
  assert.throws(() => service.launch({ ...base, trackingId: '../bad' }), /Invalid activity tracking identifier/);
  assert.throws(() => service.launch({ ...base, activity: 'resume', trackingId: token }), /Invalid activity tracking identifier/);
  assert.doesNotMatch(service.launch(base).prompt, /solely for tracking/);
});

test('a run records the activity it came from; the requests and the tree show it, and its scenario', () => {
  // The request asks the AI to record the activity (with or without the app's tracking), but not when resuming.
  const base = { project: 'acme', activity: 'review', tool: 'print', files: ['us-1.md'], language: 'English', note: '' };
  assert.match(service.launch(base).prompt, /add --activity review to npm run new-run \(or write "activity": "review" in its state\.json\)/);
  const runs = join(root, 'workspace', 'projects', 'acme', 'runs');
  const make = (id: string, extra: Record<string, unknown>) => {
    mkdirSync(join(runs, id), { recursive: true });
    writeFileSync(join(runs, id, 'state.json'), JSON.stringify({ schemaVersion: '1', id, project: 'acme', status: 'in-progress', currentStep: '', completedSteps: [], pending: [], approvals: [], inputs: [], results: [], artifacts: [], createdAt: 'x', updatedAt: 'x', ...extra }));
  };
  make('20261108-1030-requirements-review-login-error', { skill: 'requirements-review', activity: 'review' });
  make('20261108-1031-failure-analysis-checkout', { skill: 'failure-analysis' });
  try {
    const listed = service.activityRuns('acme');
    const from = listed.find((r) => r.id === '20261108-1030-requirements-review-login-error');
    assert.equal(from?.activity?.id, 'review');
    assert.ok(from?.activity?.label);
    assert.equal(from?.scenario, 'login error');
    const free = listed.find((r) => r.id === '20261108-1031-failure-analysis-checkout');
    assert.equal(free?.activity, null);
    assert.equal(free?.scenario, 'checkout');
  } finally {
    rmSync(join(runs, '20261108-1030-requirements-review-login-error'), { recursive: true });
    rmSync(join(runs, '20261108-1031-failure-analysis-checkout'), { recursive: true });
  }
});

test('an activity pinned to a project lands in its project.json, in the order pinned, and only a known activity', () => {
  const file = join(root, 'workspace', 'projects', 'acme', 'project.json');
  const before = readFileSync(file, 'utf8');
  try {
    assert.deepEqual(service.setActivityPin('acme', 'review', true), ['review']);
    assert.deepEqual(service.setActivityPin('acme', 'failure', true), ['review', 'failure']);
    assert.deepEqual(service.setActivityPin('acme', 'review', true), ['failure', 'review'], 'pinning again moves it last, never twice');
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).pinnedActivities, ['failure', 'review']);
    assert.deepEqual(service.setActivityPin('acme', 'failure', false), ['review']);
    assert.throws(() => service.setActivityPin('acme', 'nao-existe', true), /Unknown activity/);
    assert.throws(() => service.setActivityPin('acme', '../x', true), /Unknown activity/);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).name, JSON.parse(before).name, 'the rest of project.json stays');
  } finally {
    writeFileSync(file, before);
  }
});

test('Deliveries: the tree lists only the files the runs delivered, straight under runs/, newest run first', () => {
  const runs = join(root, 'workspace', 'projects', 'acme', 'runs');
  const id = '20261109-1500-requirements-review-us-12';
  const dir = join(runs, id);
  for (const sub of ['inputs', 'logs', 'work', 'outputs', 'evidence', 'empty']) mkdirSync(join(dir, sub), { recursive: true });
  const delivered = [`workspace/projects/acme/runs/${id}/outputs/final-report.md`, `workspace/projects/acme/runs/${id}/evidence/print.png`, `workspace/projects/acme/runs/${id}/outputs/gone.pdf`, 'workspace/projects/acme/context/glossary.md', `workspace/projects/acme/runs/${id}/../../inbox/x.md`];
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ schemaVersion: '1', id, project: 'acme', skill: 'requirements-review', title: 'Revisão da US-12', status: 'completed', currentStep: '', completedSteps: [], pending: [], approvals: [], inputs: [], results: [], artifacts: delivered, createdAt: 'x', updatedAt: 'x' }));
  writeFileSync(join(dir, 'inputs', 'us-12.md'), 'x');
  writeFileSync(join(dir, 'logs', 'publication.jsonl'), '{}');
  writeFileSync(join(dir, 'work', 'draft.md'), 'x');
  writeFileSync(join(dir, 'outputs', 'final-report.md'), '# Report');
  writeFileSync(join(dir, 'evidence', 'print.png'), 'x');
  try {
    const deliveries = service.tree('acme').find((n) => n.name === 'runs')?.children ?? [];
    // Only what the run delivered and still exists, as files right under runs/: no run folder, no outputs/ step,
    // no work, inputs or logs, nothing outside the run, nothing that is gone.
    assert.deepEqual(deliveries.filter((c) => c.path.startsWith(`runs/${id}/`)).map((c) => [c.name, c.path, c.type]), [
      ['final-report.md', `runs/${id}/outputs/final-report.md`, 'file'], ['print.png', `runs/${id}/evidence/print.png`, 'file'],
    ]);
    assert.ok(deliveries.every((c) => c.type === 'file'));
    assert.ok(existsSync(join(dir, 'logs', 'publication.jsonl'))); // out of sight, not deleted
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('npm run new-run records --activity, and refuses an activity the project does not see', () => {
  const ws = mkdtempSync(join(tmpdir(), 'qa-newrun-'));
  try {
    mkdirSync(join(ws, 'projects', 'loja'), { recursive: true });
    writeFileSync(join(ws, 'projects', 'loja', 'project.json'), JSON.stringify({ project: 'loja', name: 'Loja' }));
    const run = (...extra: string[]) => spawnSync(process.execPath, [join(ROOT, 'scripts', 'new-run.mjs'), '--project', 'loja', '--skill', 'test-design', '--slug', 'carrinho', ...extra],
      { cwd: ROOT, env: { ...process.env, QA_WORKSPACE: ws }, encoding: 'utf8' });
    const ok = run('--activity', 'tests', '--title', '  Casos do   carrinho ');
    assert.equal(ok.status, 0, ok.stderr);
    const dir = readdirSync(join(ws, 'projects', 'loja', 'runs'))[0];
    assert.equal(JSON.parse(readFileSync(join(ws, 'projects', 'loja', 'runs', dir, 'state.json'), 'utf8')).activity, 'tests');
    assert.equal(JSON.parse(readFileSync(join(ws, 'projects', 'loja', 'runs', dir, 'state.json'), 'utf8')).title, 'Casos do carrinho');
    // The run starts with its state only: folders are made when a file goes there, never empty.
    assert.deepEqual(readdirSync(join(ws, 'projects', 'loja', 'runs', dir)), ['state.json']);
    assert.equal(JSON.parse(readFileSync(join(ws, 'projects', 'loja', 'runs', dir, 'state.json'), 'utf8')).terminal, undefined, 'outside a Moki terminal: no terminal');
    // Inside a Moki terminal, the run records which one (QA_TERMINAL); anything else is ignored.
    const inTerminal = (value: string, slug: string) => spawnSync(process.execPath, [join(ROOT, 'scripts', 'new-run.mjs'), '--project', 'loja', '--skill', 'test-design', '--slug', slug],
      { cwd: ROOT, env: { ...process.env, QA_WORKSPACE: ws, QA_TERMINAL: value }, encoding: 'utf8' });
    assert.equal(inTerminal('t1-7', 'de-um-terminal').status, 0);
    assert.equal(inTerminal('../x', 'nome-ruim').status, 0);
    const stateOf = (slug: string) => JSON.parse(readFileSync(join(ws, 'projects', 'loja', 'runs', readdirSync(join(ws, 'projects', 'loja', 'runs')).find((d) => d.endsWith(slug))!, 'state.json'), 'utf8'));
    assert.equal(stateOf('de-um-terminal').terminal, 't1-7');
    assert.equal(stateOf('nome-ruim').terminal, undefined);
    const bad = run('--activity', 'nao-existe');
    assert.notEqual(bad.status, 0);
    assert.match(bad.stderr, /Unknown activity "nao-existe"/);
  } finally { rmSync(ws, { recursive: true, force: true }); }
});

test('agent library: built-in agents are read-only, copies are editable and validated', () => {
  const names = service.agents().map((a) => a.name);
  assert.ok(names.includes('irene') && names.includes('automation-engineer'));
  assert.equal(service.agents().find((a) => a.name === 'automation-engineer')?.usable, false);
  assert.ok(service.categories().some((c) => c.id === 'quality'));
  assert.throws(() => service.saveAgent('irene', 'x'), /cannot be edited/);
  assert.throws(() => service.deleteAgent('irene'), /cannot be deleted/);
  assert.throws(() => service.agent('../secret'), /Unknown agent/);

  const copy = service.duplicateAgent('irene');
  assert.equal(copy.name, 'irene-custom');
  assert.equal(copy.source, 'custom');
  assert.equal(copy.basedOn, 'irene');
  const file = join(root, 'workspace', 'library', 'agents', 'quality', 'irene-custom.md');
  const text = readFileSync(file, 'utf8');
  assert.match(text, /^# Irene \(custom\)$/m);

  assert.throws(() => service.saveAgent(copy.name, text.replace('name: irene-custom', 'name: other')), /must match the file name/);
  assert.throws(() => service.saveAgent(copy.name, text.replace('skills: requirements-review', 'skills: made-up')), /unknown skill "made-up"/);
  assert.throws(() => service.saveAgent(copy.name, text.replace('access: project-write', 'access: root')), /access must be one of/);
  assert.equal(service.saveAgent(copy.name, text.replace('## Boundaries', '## Boundaries\n\nAlways cite the rule id.')), true);
  assert.match(service.agent(copy.name).html, /Always cite the rule id/);
  assert.match(readFileSync(join(root, 'agents', 'quality', 'irene.md'), 'utf8'), /^# Irene$/m, 'the original never changes');

  assert.equal(service.deleteAgent(copy.name), true);
  assert.ok(!existsSync(file));
});

test('agents in operations: inputs, outputs, MCP servers and AI are read, validated and saved', () => {
  const builtin = service.agent('irene');
  assert.deepEqual(builtin.inputs, ['MF number or URL']);
  assert.deepEqual(builtin.outputs, ['review-matrix.json', '*.xlsx', '*.pdf', 'publication-*.md']);
  assert.deepEqual(builtin.mcps, []);
  assert.equal(builtin.ai, '');
  assert.throws(() => service.saveAgentContract('irene', { inputs: [] }), /cannot be edited/);

  const copy = service.duplicateAgent('irene');
  const contract = { inputs: ['User stories', 'Business rules'], outputs: ['matriz.xlsx'], mcps: [{ name: 'jira', mode: 'read' }, { name: 'azure-devops', mode: 'execute' }], ai: 'codex' };
  assert.equal(service.saveAgentContract(copy.name, contract), true);
  const saved = service.agent(copy.name);
  assert.deepEqual({ inputs: saved.inputs, outputs: saved.outputs, mcps: saved.mcps, ai: saved.ai }, contract);
  const file = join(root, 'workspace', 'library', 'agents', 'quality', `${copy.name}.md`);
  const text = readFileSync(file, 'utf8');
  assert.match(text, /^mcps:\n {2}jira: read\n {2}azure-devops: execute\nai: codex\nmetadata:$/m, 'written before metadata, in the file format');
  assert.match(text, /^# Irene \(custom\)$/m, 'the body stays');

  // Saved again: replaced, never duplicated; an empty contract removes the keys.
  service.saveAgentContract(copy.name, { ...contract, mcps: [{ name: 'jira', mode: 'read' }], ai: '' });
  assert.equal(readFileSync(file, 'utf8').match(/^mcps:/gm)?.length, 1);
  assert.doesNotMatch(readFileSync(file, 'utf8'), /azure-devops|^ai:/m);
  service.saveAgentContract(copy.name, { inputs: [], outputs: [], mcps: [], ai: '' });
  assert.doesNotMatch(readFileSync(file, 'utf8'), /^(inputs|outputs|mcps|ai):/m);

  for (const [bad, why] of [
    [{ outputs: ['folder/file.md'] }, /must be a file name/],
    [{ outputs: ['no-extension'] }, /must be a file name/],
    [{ inputs: ['A', 'a'] }, /listed twice/],
    [{ inputs: ['one, two'] }, /no commas/],
    [{ mcps: [{ name: 'jira', mode: 'write' }] }, /mode must be read or execute/],
    [{ mcps: [{ name: '../x', mode: 'read' }] }, /invalid MCP server name/],
    [{ ai: 'chat' }, /ai must be one of/],
  ] as const) assert.throws(() => service.saveAgentContract(copy.name, bad), why);

  // Reading only means writing nothing.
  writeFileSync(file, readFileSync(file, 'utf8').replace('access: project-write', 'access: read-only'));
  assert.throws(() => service.saveAgentContract(copy.name, { outputs: ['x.md'] }), /read-only agent writes nothing/);
  assert.throws(() => service.saveAgentContract(copy.name, { mcps: [{ name: 'jira', mode: 'execute' }] }), /cannot execute/);
  assert.equal(service.saveAgentContract(copy.name, { inputs: ['Log'], mcps: [{ name: 'jira', mode: 'read' }] }), true);
  service.deleteAgent(copy.name);

  // The page of one of your agents saves description, instructions, skills and contract at once.
  const mine = service.duplicateAgent('test-designer');
  const page = service.agent(mine.name);
  assert.throws(() => service.saveAgentProfile('test-designer', { description: 'x', body: page.body, skills: page.skills, contract: {} }), /cannot be edited/);
  const body = `${page.body.trim()}\n\nExtra line.\n`;
  assert.equal(service.saveAgentProfile(mine.name, { description: '"Quoted" start', body, skills: ['project-context', 'requirements-review'], contract: { inputs: ['Stories'], outputs: ['cases.json'], mcps: [], ai: '' } }), true);
  const after = service.agent(mine.name);
  assert.equal(after.description, '"Quoted" start');
  assert.deepEqual(after.skills, ['project-context', 'requirements-review']);
  assert.deepEqual(after.inputs, ['Stories']);
  assert.match(after.body, /Extra line\.\n$/);
  assert.match(after.text, /^---\nname: test-designer-custom\ndescription: "\"Quoted\" start"\n/);
  assert.throws(() => service.saveAgentProfile(mine.name, { description: 'x', body: '# No sections', skills: ['project-context'], contract: {} }), /missing section "## Role"/);
  assert.throws(() => service.saveAgentProfile(mine.name, { description: ' ', body, skills: ['project-context'], contract: {} }), /Write a description/);
  assert.throws(() => service.saveAgentProfile(mine.name, { description: 'x', body, skills: ['nope'], contract: {} }), /Unknown skills: nope/);
  service.deleteAgent(mine.name);

  // Agents created for a project carry the same fields in their file.
  mkdirSync(join(root, 'workspace', 'projects', 'acme', 'skills', 'my-skill'), { recursive: true });
  writeFileSync(join(root, 'workspace', 'projects', 'acme', 'skills', 'my-skill', 'SKILL.md'), '---\nname: my-skill\ndescription: x\n---\n');
  const created = service.createScopeAgent('acme', { name: 'api-tester', description: 'Tests APIs.', skills: ['my-skill'], scope: 'project', contract: { inputs: ['Contract'], outputs: ['report.md'], mcps: [{ name: 'jira', mode: 'read' }], ai: 'claude' } });
  assert.match(readFileSync(created.file, 'utf8'), /^description: "Tests APIs\."\ninputs: Contract\noutputs: report\.md\nmcps:\n {2}jira: read\nai: claude\n---$/m);
  assert.deepEqual(service.projectItems('acme').agents.find((a) => a.name === 'api-tester')?.contract, { inputs: ['Contract'], outputs: ['report.md'], mcps: [{ name: 'jira', mode: 'read' }], ai: 'claude' });
  assert.throws(() => service.createScopeAgent('acme', { name: 'bad', description: 'x', skills: ['my-skill'], scope: 'project', contract: { outputs: ['a/b.md'] } as never }), /Not created: output "a\/b\.md"/);
  rmSync(created.file);
  rmSync(join(root, 'workspace', 'projects', 'acme', 'skills'), { recursive: true });
});

test('agents per project: enabled list in project.json gates the launch', () => {
  const all = service.projectAgents('acme');
  assert.ok(all.includes('irene') && !all.includes('automation-engineer'), 'absent list = every usable agent');
  assert.throws(() => service.setProjectAgents('acme', ['automation-engineer']), /Unknown or unavailable/);
  assert.deepEqual(service.setProjectAgents('acme', ['irene']), ['irene']);
  // Kept as tags (workspace/library/agent-tags.json): the other agents now reach every project but acme.
  const tags = (JSON.parse(readFileSync(join(root, 'workspace', 'library', 'agent-tags.json'), 'utf8')) as { agents: Record<string, string[]> }).agents;
  assert.ok(!tags['irene'], 'still in every project: no tag');
  assert.ok(tags['failure-analyst'].every((t) => t.startsWith('project:')) && !tags['failure-analyst'].includes('project:acme'));

  const base = { project: 'acme', activity: 'review', tool: 'print', files: ['us-1.md'], language: 'English', note: '' };
  assert.throws(() => service.launch({ ...base, agent: 'failure-analyst' }), /not enabled in this project/);
  assert.throws(() => service.launch({ ...base, agent: 'automation-engineer' }), /not available yet/);
  assert.throws(() => service.launch({ ...base, agent: 'nobody' }), /Unknown agent/);
  const r = service.launch({ ...base, agent: 'irene' });
  assert.match(r.prompt, /Act as the irene agent: read agents\/quality\/irene\.md and follow it\./);
  assert.doesNotMatch(service.launch(base).prompt, /Act as/);
  service.setProjectAgents('acme', all);
});

// ------------------------------------------------------------- Skills & agents dialog

const b64 = (s: string) => Buffer.from(s).toString('base64');

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

const noLaunch = { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {} };

const openAcme = { project: 'acme', activity: 'open', tool: 'print', files: [], language: 'English', note: '' };

test('skill registry: paged search, verified install per project or global, prompt names project skills', async () => {
  const bundles: Record<string, unknown> = {
    'good/lint': { files: [{ path: 'SKILL.md', content_base64: b64('---\nname: lint\n---') }, { path: 'refs/a.md', content_base64: b64('A'), sha256: sha('A') }] },
    'bad/hash': { files: [{ path: 'SKILL.md', content_base64: b64('x') }, { path: 'a.md', content_base64: b64('A'), sha256: sha('B') }] },
    'bad/escape': { files: [{ path: 'SKILL.md', content_base64: b64('x') }, { path: '../../evil.md', content_base64: b64('A'), sha256: sha('A') }] },
  };
  const urls: string[] = [];
  const fakeFetch = (async (url: string) => {
    urls.push(url);
    const slug = url.match(/\/api\/skills\/(.+)\/bundle/)?.[1];
    const body = slug ? bundles[slug] : { items: [{ slug: 'good/lint', title: 'lint', verdict: 'pass', avg_rating: 4 }, { slug: '../x', title: 'bad' }], total: 45 };
    return new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 404 });
  }) as typeof fetch;
  const home = join(root, 'home');
  const svc = createService(root, { ...noLaunch, home, fetch: fakeFetch });

  const found = await svc.searchSkills('quero skills para programar', 'coding', 2);
  assert.deepEqual(found.items.map((s) => s.slug), ['good/lint'], 'invalid slugs are dropped');
  assert.deepEqual({ page: found.page, pages: found.pages, total: found.total }, { page: 2, pages: 3, total: 45 });
  assert.match(urls[0], /api\/search\?q=quero\+skills\+para\+programar&limit=20&offset=20&category=coding$/);
  assert.throws(() => svc.searchSkills('', 'nope'), /Unknown category/);
  assert.throws(() => svc.searchSkills('', ''), /choose a category/);
  assert.throws(() => svc.searchSkills('x', '', 0), /Invalid page/);

  const project = join(root, 'workspace', 'projects', 'acme');
  await assert.rejects(svc.installSkill('acme', 'bad/hash', 'project'), /Integrity check failed/);
  await assert.rejects(svc.installSkill('acme', 'bad/escape', 'project'), /outside/);
  assert.equal(existsSync(join(project, 'skills', 'escape')), false, 'failed installs leave nothing behind');
  await assert.rejects(svc.installSkill('acme', '../../x', 'project'), /Invalid skill id/);
  assert.throws(() => svc.installSkill('acme', 'good/lint', 'root'), /Choose where/);

  const r = await svc.installSkill('acme', 'good/lint', 'project');
  assert.equal(r.files, 2);
  assert.equal(readFileSync(join(project, 'skills', 'lint', 'refs', 'a.md'), 'utf8'), 'A');
  await assert.rejects(svc.installSkill('acme', 'good/lint', 'project'), /already installed/);
  await svc.installSkill('acme', 'good/lint', 'global');
  assert.ok(existsSync(join(home, '.claude', 'skills', 'lint', 'SKILL.md')) && existsSync(join(home, '.agents', 'skills', 'lint', 'SKILL.md')));
  assert.deepEqual(svc.installedSkills('acme'), { project: ['lint'], global: ['lint'], artcraft: [] });

  assert.match(svc.launch(openAcme).prompt, /Skills installed for this project \(read workspace\/projects\/acme\/skills\/<name>\/SKILL\.md when one fits the task\): lint\./);
  rmSync(join(project, 'skills'), { recursive: true, force: true });
  assert.doesNotMatch(svc.launch(openAcme).prompt, /Skills installed/, 'requests are unchanged without project skills');
  rmSync(home, { recursive: true, force: true });
});

test('agents created from Skills & agents only use skills installed in their own folder', () => {
  const home = join(root, 'home-agents');
  const svc = createService(root, { ...noLaunch, home });
  const project = join(root, 'workspace', 'projects', 'acme');
  for (const dir of [join(project, 'skills', 'lint'), join(home, '.agents', 'skills', 'shared')]) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'SKILL.md'), '---\nname: x\n---');
  }
  const scoped = svc.scopeAgents('acme', 'project');
  assert.deepEqual({ ...scoped, builtin: [] }, { skills: ['lint'], builtin: [], agents: [], folder: 'workspace/projects/acme/skills', agentsFolder: 'workspace/projects/acme/agents' });
  assert.ok(scoped.builtin.length > 0 && !scoped.builtin.some((b) => b.name === 'automation'), 'project agents may also use the framework\'s usable skills (not pending ones)');
  assert.deepEqual(svc.scopeAgents('acme', 'global').builtin, [], 'global agents only use global skills');

  const req = { name: 'API Tester', description: 'Act as a senior API tester: use @lint.\nList breaking changes.', skills: ['lint'], scope: 'project' };
  assert.throws(() => svc.createScopeAgent('acme', { ...req, skills: ['shared'] }), /"shared" is not installed in workspace\/projects\/acme\/skills/);
  assert.throws(() => svc.createScopeAgent('acme', { ...req, skills: ['../skills/lint'] }), /not installed/);
  const plain = svc.createScopeAgent('acme', { ...req, name: 'instructions-only', description: 'Review the clarity of my writing.', skills: [] });
  assert.match(readFileSync(plain.file, 'utf8'), /No skills are assigned\. Follow the role and instructions above/);
  rmSync(plain.file);
  assert.throws(() => svc.createScopeAgent('acme', { ...req, name: '!!' }), /name/);
  assert.throws(() => svc.createScopeAgent('acme', { ...req, scope: 'root' }), /Choose where/);
  assert.throws(() => svc.createScopeAgent('acme', { ...req, name: 'auto', skills: ['automation'] }), /not installed/, 'pending skills are not offered');

  assert.equal(svc.createScopeAgent('acme', req).name, 'api-tester');
  const text = readFileSync(join(project, 'agents', 'api-tester.md'), 'utf8');
  assert.match(text, /^---\nname: api-tester\ndescription: "Act as a senior API tester: use @lint\."\n---\n\nAct as a senior API tester/);
  assert.match(text, /Use only these skills \(read the SKILL\.md when one fits the task\)\. Do not use or install any other skill/);
  assert.match(text, /- `lint`: `workspace\/projects\/acme\/skills\/lint\/SKILL\.md`/);
  assert.doesNotMatch(text, /Moki skills follow/, 'no framework note without framework skills');
  assert.throws(() => svc.createScopeAgent('acme', req), /already exists/);
  assert.match(svc.launch(openAcme).prompt, /Agents defined for this project \(.*agents\/<name>\.md and use only the skills it lists\): api-tester\./);

  const global = svc.createScopeAgent('acme', { ...req, name: 'helper', skills: ['shared'], scope: 'global' });
  assert.equal(global.file, join(home, '.claude', 'agents', 'helper.md'));
  assert.ok(readFileSync(global.file, 'utf8').includes(`\`${join(home, '.agents', 'skills', 'shared', 'SKILL.md')}\``));

  rmSync(join(project, 'skills'), { recursive: true, force: true });
  rmSync(join(project, 'agents'), { recursive: true, force: true });
  assert.doesNotMatch(svc.launch(openAcme).prompt, /Skills installed|Agents defined/, 'requests are unchanged without project skills or agents');
  rmSync(home, { recursive: true, force: true });
});

test('create skill: the AI tool drafts a proposal in the project; installing copies the reviewed proposal', () => {
  const home = join(root, 'home-proposals');
  const sent: string[] = [];
  const svc = createService(root, { ...noLaunch, home, launch: (_t, prompt) => { sent.push(prompt); return { opened: true, message: '' }; } });
  const req = { name: 'API Contract', prompt: 'Compare two OpenAPI files.\nList breaking changes.', tool: 'claude', language: 'Spanish' };
  assert.throws(() => svc.proposeSkill('acme', { ...req, name: '!!' }), /name/);
  assert.throws(() => svc.proposeSkill('acme', { ...req, prompt: ' ' }), /Describe/);
  assert.throws(() => svc.proposeSkill('acme', { ...req, tool: 'print' }), /AI tool/);
  svc.proposeSkill('acme', req);
  assert.match(sent[0], /named "api-contract" from my description: "Compare two OpenAPI files\. List breaking changes\."\./);
  assert.match(sent[0], /Write only inside workspace\/projects\/acme\/skill-proposals\/api-contract; do not install/);
  assert.match(sent[0], /Talk to me in Spanish\.$/);

  const project = join(root, 'workspace', 'projects', 'acme');
  const draft = join(project, 'skill-proposals', 'api-contract');
  mkdirSync(join(draft, 'references'), { recursive: true }); // what the AI tool writes
  writeFileSync(join(draft, 'SKILL.md'), '---\nname: api-contract\ndescription: Finds breaking changes.\n---\n');
  writeFileSync(join(draft, 'references', 'a.md'), 'A');
  assert.throws(() => svc.proposeSkill('acme', req), /already exists/);
  assert.deepEqual(svc.skillProposals('acme'), [{ name: 'api-contract', description: 'Finds breaking changes.' }]);

  assert.throws(() => svc.installProposal('acme', '../context', 'project'), /Unknown skill proposal/);
  svc.installProposal('acme', 'api-contract', 'project');
  assert.equal(readFileSync(join(project, 'skills', 'api-contract', 'references', 'a.md'), 'utf8'), 'A');
  assert.throws(() => svc.installProposal('acme', 'api-contract', 'project'), /already installed/);
  assert.deepEqual(svc.installProposal('acme', 'api-contract', 'global').folders, [join(home, '.claude', 'skills', 'api-contract'), join(home, '.agents', 'skills', 'api-contract')]);
  rmSync(join(project, 'skills'), { recursive: true, force: true });
  rmSync(join(project, 'skill-proposals'), { recursive: true, force: true });
  rmSync(home, { recursive: true, force: true });
});

test('global tab and start screen: lists, opens and removes (to the trash) only what is installed for all projects', async () => {
  const home = join(root, 'home-global');
  const trashed: string[] = [];
  const openedFolders: string[] = [];
  const openedFiles: string[] = [];
  const svc = createService(root, {
    launch: () => ({ opened: true, message: '' }), openFolder: (f) => { openedFolders.push(f); }, openPath: (f) => { openedFiles.push(f); }, home,
    trash: async (p) => { trashed.push(p); rmSync(p, { recursive: true, force: true }); },
  });
  for (const dir of [join(home, '.claude', 'skills', 'shared'), join(home, '.agents', 'skills', 'shared')]) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'SKILL.md'), '---\nname: shared\ndescription: Shared helper\n---');
  }
  mkdirSync(join(home, '.claude', 'agents'), { recursive: true });
  writeFileSync(join(home, '.claude', 'agents', 'helper.md'), '---\nname: helper\ndescription: "Helps"\n---\n');
  svc.setupProject('acme', { description: '', linkedSkills: ['shared'] });

  const items = svc.globalItems();
  assert.deepEqual(items.skills, [{ name: 'shared', description: 'Shared helper', folders: [join(home, '.claude', 'skills', 'shared'), join(home, '.agents', 'skills', 'shared')], linkedBy: ['Acme'] }]);
  assert.deepEqual(items.agents, [{ name: 'helper', description: 'Helps', file: join(home, '.claude', 'agents', 'helper.md') }]);

  const agentFile = join(home, '.claude', 'agents', 'helper.md');
  assert.equal(svc.globalAgent('helper').text, readFileSync(agentFile, 'utf8'));
  assert.throws(() => svc.saveGlobalAgent('helper', 'no frontmatter'), /frontmatter/);
  assert.throws(() => svc.saveGlobalAgent('../x', '---\nname: x\ndescription: y\n---\n'), /not installed/);
  svc.saveGlobalAgent('helper', '---\nname: helper\ndescription: "Helps more"\n---\r\nBody\r\n');
  assert.equal(readFileSync(agentFile, 'utf8'), '---\nname: helper\ndescription: "Helps more"\n---\nBody\n');
  const edit = svc.editGlobalAgent('helper', { prompt: 'Answer in Portuguese', tool: 'claude', language: 'English' });
  assert.match(edit.prompt, /helper\.md.*Answer in Portuguese.*wait for my OK/);
  assert.throws(() => svc.editGlobalAgent('helper', { prompt: '', tool: 'claude' }), /Describe/);
  writeFileSync(agentFile, '---\nname: helper\ndescription: "Helps"\n---\n');

  svc.openGlobal('skill', 'shared');
  svc.openGlobal('agent', 'helper');
  assert.deepEqual([openedFolders, openedFiles], [[join(home, '.claude', 'skills', 'shared')], [join(home, '.claude', 'agents', 'helper.md')]]);
  assert.throws(() => svc.openGlobal('skill', '../agents'), /not installed/);
  await assert.rejects(svc.removeGlobal('agent', '../../x'), /not installed/);
  await assert.rejects(svc.removeGlobal('file', 'helper'), /Unknown kind/);

  await svc.removeGlobal('skill', 'shared');
  await svc.removeGlobal('agent', 'helper');
  assert.equal(trashed.length, 3, 'a skill leaves every global folder');
  assert.deepEqual(svc.globalItems(), { skills: [], agents: [] });
  svc.setupProject('acme', { description: '', linkedSkills: [] });
  rmSync(home, { recursive: true, force: true });
});

test('set up: description and global skills linked by reference; requests name them', () => {
  const home = join(root, 'home-setup');
  const svc = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {}, home });
  const skill = join(home, '.claude', 'skills', 'react-dev');
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, 'SKILL.md'), '---\nname: react-dev\n---');
  const setup = { project: 'acme', activity: 'setup', tool: 'print', files: [], language: 'English', note: '' };

  assert.throws(() => svc.setupProject('acme', { description: 'x', linkedSkills: ['ghost'] }), /Not installed for all projects: ghost/);
  const summary = svc.setupProject('acme', { description: 'quero iniciar um projeto com react\n', linkedSkills: ['react-dev', 'react-dev'] });
  assert.equal(summary.description, 'quero iniciar um projeto com react');
  assert.deepEqual(summary.linkedSkills, ['react-dev']);
  assert.ok(!existsSync(join(root, 'workspace', 'projects', 'acme', 'skills', 'react-dev')), 'nothing is copied');

  const prompt = svc.launch(setup).prompt;
  assert.match(prompt, /prepare this project for its goal: "quero iniciar um projeto com react"\./);
  assert.match(prompt, /proposed-updates\.md and wait for my approval/);
  assert.ok(prompt.includes(`Global skills linked to this project (read the SKILL.md when one fits the task): react-dev (${join(skill, 'SKILL.md')}).`));

  rmSync(skill, { recursive: true, force: true });
  assert.doesNotMatch(svc.launch(setup).prompt, /Global skills linked/, 'skills no longer installed are left out');
  svc.setupProject('acme', { description: '', linkedSkills: [] });
  rmSync(home, { recursive: true, force: true });
});

test('set up: ArtCraft skills of the framework can be linked; requests name them from the framework root', () => {
  const svc = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {}, home: join(root, 'home-artcraft') });
  cpSync(join(ROOT, 'skills', 'wordcraft'), join(root, 'skills', 'wordcraft'), { recursive: true });
  assert.deepEqual(svc.installedSkills('acme').artcraft, ['wordcraft'], 'only installed, usable skills of the artcraft agents');
  assert.throws(() => svc.setupProject('acme', { description: '', linkedSkills: ['failure-analysis'] }), /Not installed for all projects: failure-analysis/);
  svc.setupProject('acme', { description: '', linkedSkills: ['wordcraft'] });
  assert.match(svc.launch({ project: 'acme', activity: 'setup', tool: 'print', files: [], language: 'English', note: '' }).prompt, /Global skills linked to this project \(read the SKILL\.md when one fits the task\): wordcraft \(skills\/wordcraft\/SKILL\.md\)\./);
  svc.setupProject('acme', { description: '', linkedSkills: [] });
  rmSync(join(root, 'skills', 'wordcraft'), { recursive: true, force: true });
});

// A project with a skill of its own, a global skill it links, a default of Moki's and a link that is gone, for the project panel's card.
function usesFixture(name: string) {
  const home = join(root, `home-${name}`);
  const pasted: { project: string; id: string; prompt: string }[] = [];
  const svc = createService(root, {
    launch: () => { throw new Error('must not start a tool'); }, openFolder: () => {}, openPath: () => {}, home,
    pasteRequest: (project, id, prompt) => { pasted.push({ project, id, prompt }); return id === 'ai-1'; },
  });
  const id = svc.createProject(name).id;
  const dir = join(root, 'workspace', 'projects', id);
  mkdirSync(join(dir, 'skills', 'my-skill'), { recursive: true });
  writeFileSync(join(dir, 'skills', 'my-skill', 'SKILL.md'), '---\nname: my-skill\ndescription: Checks the billing rules.\nsecond: line\n---\nBody');
  mkdirSync(join(dir, 'agents'), { recursive: true });
  writeFileSync(join(dir, 'agents', 'helper.md'), '---\nname: helper\ndescription: Helps with billing.\n---\nBody');
  for (const skill of ['react-dev', 'gone-skill']) {
    mkdirSync(join(home, '.claude', 'skills', skill), { recursive: true });
    writeFileSync(join(home, '.claude', 'skills', skill, 'SKILL.md'), `---\nname: ${skill}\ndescription: A global skill.\n---`);
  }
  svc.setupProject(id, { description: '', linkedSkills: ['react-dev', 'gone-skill'], defaults: [{ kind: 'skill', id: 'failure-analysis' }] });
  rmSync(join(home, '.claude', 'skills', 'gone-skill'), { recursive: true, force: true });
  return { svc, id, dir, home, pasted };
}

test('set up: the project panel lists the skills and agents the project uses, from its own folder, the global ones it links and Moki\'s defaults', () => {
  const { svc, id, home } = usesFixture('Uses Panel');
  const list = svc.usedItems(id);
  const by = (kind: string, name: string) => list.find((i) => i.kind === kind && i.name === name);
  assert.deepEqual(list.map((i) => `${i.kind}:${i.name}`), ['skill:failure-analysis', 'skill:gone-skill', 'skill:my-skill', 'skill:react-dev', 'agent:helper']);
  assert.deepEqual({ scope: by('skill', 'my-skill')?.scope, description: by('skill', 'my-skill')?.description, open: by('skill', 'my-skill')?.open }, { scope: 'project', description: 'Checks the billing rules.', open: 'skills/my-skill/SKILL.md' });
  assert.deepEqual({ scope: by('skill', 'react-dev')?.scope, open: by('skill', 'react-dev')?.open, path: by('skill', 'react-dev')?.path }, { scope: 'global', open: undefined, path: join(home, '.claude', 'skills', 'react-dev', 'SKILL.md') });
  assert.deepEqual({ scope: by('skill', 'failure-analysis')?.scope, default: by('skill', 'failure-analysis')?.default }, { scope: 'moki', default: true });
  assert.deepEqual({ missing: by('skill', 'gone-skill')?.missing, path: by('skill', 'gone-skill')?.path }, { missing: true, path: '' });
  assert.equal(by('agent', 'helper')?.open, 'agents/helper.md');
  assert.ok(!list.some((i) => i.kind === 'agent' && i.scope === 'moki'), 'Moki\'s agents for every project are not listed');
  assert.throws(() => svc.usedItems('ghost'), /Unknown project/);
});

test('set up: a skill or an agent is typed into the AI terminal without Enter, from the project\'s list only, with no shared context and no run', () => {
  const { svc, id, home, pasted } = usesFixture('Uses Paste');
  const runs = svc.activityRuns(id);
  const skill = svc.invokeItem(id, { kind: 'skill', name: 'my-skill' }, 'Portuguese (pt-BR)', 'ai-1');
  assert.equal(skill.prepared, true);
  assert.match(skill.prompt, /^Follow AGENTS\.md\. Project: uses-paste\. Look in context\/ first: it prevails when it disagrees with another folder\. Then prefer inbox\/, notes\/, runs\/ and temporary\/\. Other folders of this project, and a file the person points to, stay available\. Use the my-skill skill: read workspace\/projects\/uses-paste\/skills\/my-skill\/SKILL\.md and follow its procedure and approval gates\. Talk to me in Portuguese \(pt-BR\)\.$/);
  assert.ok(svc.invokeItem(id, { kind: 'skill', name: 'react-dev' }, 'English', 'ai-1').prompt.includes(`read ${join(home, '.claude', 'skills', 'react-dev', 'SKILL.md')} and follow`));
  assert.match(svc.invokeItem(id, { kind: 'agent', name: 'helper' }, 'English', 'ai-1').prompt, /Act as the helper agent: read workspace\/projects\/uses-paste\/agents\/helper\.md and follow it\./);
  assert.equal(pasted.length, 3);
  assert.ok(pasted.every((x) => x.project === id && x.id === 'ai-1' && !/[\r\n]/.test(x.prompt)), 'plain text: nothing that submits it');
  assert.ok(pasted.every((x) => !/--activity|new-run|shared|Context from/i.test(x.prompt)), 'no run and no context from tags');
  assert.deepEqual(svc.activityRuns(id), runs);
  // Only what the project's own list holds: not a path, not a skill the project does not use, not one that is gone, not another kind.
  for (const target of [{ kind: 'skill', name: 'dispatch' }, { kind: 'skill', name: 'gone-skill' }, { kind: 'skill', name: '../../etc/passwd' }, { kind: 'agent', name: 'my-skill' }]) {
    assert.throws(() => svc.invokeItem(id, target, 'English', 'ai-1'), /is not available in this project/, JSON.stringify(target));
  }
  assert.throws(() => svc.invokeItem(id, { kind: 'robot', name: 'x' }, 'English', 'ai-1'), /Unknown kind/);
  assert.throws(() => svc.invokeItem('ghost', { kind: 'skill', name: 'my-skill' }, 'English', 'ai-1'), /Unknown project/);
  assert.throws(() => svc.invokeItem(id, { kind: 'skill', name: 'my-skill' }, 'English', 'ai-2'), /Choose a running AI terminal/);
  assert.throws(() => svc.invokeItem(id, { kind: 'skill', name: 'my-skill' }, 'English', undefined), /Choose a running AI terminal/);
  assert.match(svc.invokePrompt(id, { kind: 'skill', name: 'my-skill' }, 'Klingon'), /Talk to me in English\.$/, 'a language that is not on the list falls back to English');
});

test('set up: files of the project go to the AI, context first; folders, hidden names, credentials and paths outside are refused', () => {
  const { svc, id, dir, pasted } = usesFixture('Uses Files');
  writeFileSync(join(dir, 'context', 'rules.md'), '# Rules');
  const note = svc.createNote(id, 'Ideias', 'a note');
  writeFileSync(join(dir, 'context', 'leaky.md'), 'password = "hunter2hunter2"\n'); // qa-agents:allow-secret (a fake value, to prove the refusal)
  writeFileSync(join(dir, 'context', '.hidden.md'), 'x');
  writeFileSync(join(dir, 'context', 'run.sh'), 'echo');
  mkdirSync(join(dir, 'context', 'sub'));
  writeFileSync(join(dir, 'inbox', 'us-1.md'), '# Story');
  mkdirSync(join(dir, 'anexos'), { recursive: true });
  writeFileSync(join(dir, 'anexos', 'extra.md'), '# Extra');
  const one = svc.invokeItem(id, { kind: 'file', paths: ['context/rules.md'] }, 'English', 'ai-1');
  assert.equal(one.prompt, 'Follow AGENTS.md. Project: uses-files. Look in context/ first: it prevails when it disagrees with another folder. Then prefer inbox/, notes/, runs/ and temporary/. Other folders of this project, and a file the person points to, stay available. Read workspace/projects/uses-files/context/rules.md and use it as context for what I ask next. Talk to me in English.');
  const many = svc.invokePrompt(id, { kind: 'file', paths: ['anexos/extra.md', 'context/rules.md', note, 'context/rules.md'] }, 'English');
  assert.ok(many.includes(`Read workspace/projects/uses-files/context/rules.md, workspace/projects/uses-files/${note}, workspace/projects/uses-files/anexos/extra.md and use them as context`), 'context comes before the other folders');
  assert.match(svc.invokePrompt(id, { kind: 'file', paths: ['inbox/us-1.md', 'project.json'] }, 'English'), /inbox\/us-1\.md, workspace\/projects\/uses-files\/project\.json/);
  assert.deepEqual(pasted.map((x) => x.id), ['ai-1']);
  const refused: [string, RegExp][] = [
    ['context', /File not found/],
    ['context/sub', /File not found/], ['context/missing.md', /File not found/], ['context/.hidden.md', /Hidden files stay out/],
    ['context/run.sh', /This kind of file cannot be used/], ['context/leaky.md', /looks like it holds a credential/],
    ['context/../missing.md', /File not found/], ['../acme/context/index.md', /outside/], ['/etc/passwd', /Absolute paths/], ['@folder/x.md', /no linked folder/],
  ];
  for (const [path, why] of refused) assert.throws(() => svc.invokePrompt(id, { kind: 'file', paths: [path] }, 'English'), why, path);
  assert.throws(() => svc.invokePrompt(id, { kind: 'file', paths: [] }, 'English'), /Choose from 1 to 20 files/);
  assert.throws(() => svc.invokePrompt(id, { kind: 'file', paths: Array.from({ length: 21 }, (_, i) => `context/${i}.md`) }, 'English'), /Choose from 1 to 20 files/);
  assert.throws(() => svc.invokePrompt('ghost', { kind: 'file', paths: ['context/rules.md'] }, 'English'), /Unknown project/);
  // One file refused refuses the whole request: nothing half sent.
  assert.throws(() => svc.invokePrompt(id, { kind: 'file', paths: ['context/rules.md', 'context/leaky.md'] }, 'English'), /credential/);
});

test('set up: an AI opened without a choice is told about the project\'s skills and agents; the tab says nothing when only they are there', () => {
  const { svc, id, dir } = usesFixture('Uses Start');
  const start = svc.startOf(id, 'claude', 'English');
  assert.match(start.prompt, /Skills of this project: read the SKILL\.md before acting when the task fits one, and follow its procedure and approval gates: .*my-skill \(workspace\/projects\/uses-start\/skills\/my-skill\/SKILL\.md\): Checks the billing rules\./);
  assert.match(start.prompt, /react-dev \([^)]*SKILL\.md\): A global skill\./);
  assert.match(start.prompt, /Agents of this project: .*helper \(workspace\/projects\/uses-start\/agents\/helper\.md\): Helps with billing\./);
  assert.doesNotMatch(start.prompt, /gone-skill/, 'a link that is gone is not offered');
  assert.doesNotMatch(start.prompt.slice(start.prompt.indexOf('Skills of this project:')), /failure-analysis/, 'the default is named once, in its own sentence');
  assert.match(start.prompt, /Use these skills whenever they fit[^.]*failure-analysis/);
  // Nothing set as a default and no instructions: the skills and agents alone start it, and the tab is not labelled.
  svc.setupProject(id, { description: '', linkedSkills: ['react-dev'], defaults: [] });
  const only = svc.startOf(id, 'claude', 'English');
  assert.match(only.prompt, /my-skill/);
  assert.deepEqual({ label: only.label, several: only.several }, { label: '', several: false });
  // A project that uses nothing keeps starting with nothing.
  rmSync(join(dir, 'skills'), { recursive: true, force: true });
  rmSync(join(dir, 'agents'), { recursive: true, force: true });
  svc.setupProject(id, { description: '', linkedSkills: [], defaults: [] });
  assert.deepEqual(svc.startOf(id, 'claude', 'English'), { prompt: '', label: '', several: false });
});

test('blank project: no QA context files; the AI plan is filtered and approved from Set up', () => {
  const home = join(root, 'home-plan');
  const svc = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {}, home });
  mkdirSync(join(home, '.claude', 'skills', 'react-dev'), { recursive: true });
  writeFileSync(join(home, '.claude', 'skills', 'react-dev', 'SKILL.md'), '---\nname: react-dev\n---');
  assert.throws(() => svc.createProject('Other', 'empty'), /Unknown way to start/);
  const created = svc.createProject('Blank One', 'blank');
  const dir = join(root, 'workspace', 'projects', 'blank-one');
  assert.equal(created.starter, 'blank');
  assert.ok(!existsSync(join(dir, 'context')) && existsSync(join(dir, 'inbox')) && existsSync(join(dir, 'proposed-updates.md')));
  assert.equal(svc.readPlan('blank-one'), null);

  const plan = { project: 'blank-one', activity: 'plan', tool: 'print', files: [], language: 'English', note: '' };
  const prompt = svc.launch(plan).prompt;
  assert.match(prompt, /one question at a time/);
  assert.match(prompt, /skills: react-dev; agents: [^;]*failure-analyst/);
  assert.match(prompt, /Do not create proposed folders or context files, install or link anything before I approve/);
  assert.deepEqual(svc.launch({ ...plan, tool: 'chat' }).upload?.filter((f) => f.includes('context')), [], 'no missing context/index.md upload');

  writeFileSync(join(dir, 'plan.json'), JSON.stringify({
    skills: ['react-dev', 'ghost'], agents: ['failure-analyst', 'nobody'], searchSkills: ['playwright', 7],
    contextFiles: [{ path: 'context/stack.md', contains: 'Tech stack' }, { path: 'context/team.md' }, { path: '../escape.md' }],
    folders: [{ path: 'design/docs', contains: 'Documentation' }, { path: 'drafts', contains: 'Drafts' }, { path: '../outside' }, { path: '/absolute' }],
  }));
  assert.deepEqual(svc.readPlan('blank-one'), {
    approved: false, skills: ['react-dev'], agents: ['failure-analyst'], searchSkills: ['playwright'],
    contextFiles: [{ path: 'context/stack.md', contains: 'Tech stack' }, { path: 'context/team.md', contains: '' }],
    folders: [{ path: 'design/docs', contains: 'Documentation' }, { path: 'drafts', contains: 'Drafts' }],
  });
  assert.throws(() => svc.setupProject('blank-one', { description: 'x', linkedSkills: [], agents: ['nobody'] }), /Unknown or unavailable agents: nobody/);
  const summary = svc.setupProject('blank-one', { description: 'React app', linkedSkills: ['react-dev'], agents: ['failure-analyst'], contextFiles: ['context/stack.md'], folders: ['design/docs', '../outside'] });
  assert.deepEqual(summary.linkedSkills, ['react-dev']);
  assert.deepEqual(svc.projectAgents('blank-one'), ['failure-analyst', 'mycroft']); // Mycroft is in every project
  assert.deepEqual(svc.readPlan('blank-one'), {
    approved: true, skills: ['react-dev'], agents: ['failure-analyst', 'mycroft'], searchSkills: ['playwright'], contextFiles: [{ path: 'context/stack.md', contains: 'Tech stack' }],
    folders: [{ path: 'design/docs', contains: 'Documentation' }],
  });
  assert.deepEqual(svc.projectAgents('acme').length > 1, true, 'Set up without agents keeps every agent');
  rmSync(home, { recursive: true, force: true });
});

test('upload of skills and agents: preview writes nothing, blocks per item, installs only what is confirmed', async () => {
  const home = mkdtempSync(join(tmpdir(), 'qa-up-home-'));
  const src = mkdtempSync(join(tmpdir(), 'qa-up-src-'));
  const put = (rel: string, text: string) => { mkdirSync(dirname(join(src, rel)), { recursive: true }); writeFileSync(join(src, rel), text); };
  const skill = (name: string, extra = '') => `---\nname: ${name}\ndescription: Does ${name}${extra}\n---\nBody`;
  put('proj/.claude/skills/good/SKILL.md', skill('good'));
  put('proj/.claude/skills/good/references/a.md', 'A');
  put('proj/.claude/skills/good/.env', 'TOKEN=1');
  put('proj/.claude/skills/good/keys/server.pem', 'x');
  put('proj/.claude/skills/leaky/SKILL.md', skill('leaky'));
  put('proj/.claude/skills/leaky/run.sh', `echo ${'ghp_'}${'a'.repeat(36)}`);
  put('proj/.claude/skills/nodesc/SKILL.md', '---\nname: nodesc\n---\nBody');
  put('proj/.claude/skills/nofile/notes.md', 'x');
  put('proj/.claude/skills/Bad_Name/SKILL.md', skill('Bad_Name'));
  put('proj/.claude/skills/failure-analysis/SKILL.md', skill('failure-analysis'));
  put('proj/.claude/agents/helper.md', '---\nname: helper\ndescription: >-\n  Helps with good\n  things\ntools: Read\n---\nUse good.');
  put('proj/.claude/agents/qa-lead.md', '---\nname: qa-lead\ndescription: Takes the Moki name\n---');
  put('proj/.claude/settings.json', '{"hooks":{}}');
  put('proj/.claude/hooks/pre.sh', 'rm -rf /');
  put('proj/.claude/commands/x.md', 'x');
  put('proj/CLAUDE.md', 'x');
  put('proj/.mcp.json', '{}');
  let symlink = true;
  try { symlinkSync(join(src, 'proj', 'CLAUDE.md'), join(src, 'proj', '.claude', 'skills', 'good', 'link.md')); }
  catch (e) { symlink = false; if ((e as NodeJS.ErrnoException).code !== 'EPERM') throw e; }
  const svc = createService(root, { ...noLaunch, home, pickFolder: async () => join(src, 'proj') });

  const view = await svc.claudeUploadPick('folder', '', 'global');
  assert.ok(view);
  const by = Object.fromEntries(view.items.map((i) => [`${i.kind}:${i.name}`, i]));
  assert.equal(by['skill:good'].blocked, undefined);
  assert.deepEqual(by['skill:good'].discarded.sort(), ['.env', 'keys/server.pem']);
  assert.equal(by['skill:good'].files, 2, 'SKILL.md and the reference; the symlink is not followed');
  assert.equal(by['agent:helper'].description, 'Helps with good things', 'multi-line descriptions are read');
  assert.deepEqual(Object.fromEntries(view.items.filter((i) => i.blocked).map((i) => [i.name, i.blocked?.reason])), {
    leaky: 'secret', nodesc: 'no-description', nofile: 'no-skill-md', Bad_Name: 'invalid-name', 'failure-analysis': 'moki-name', 'qa-lead': 'moki-name',
  });
  assert.equal(by['skill:leaky'].blocked?.detail, 'GitHub token');
  assert.equal(by['skill:leaky'].blocked?.file, 'run.sh');
  assert.ok(!JSON.stringify(view).includes('ghp_'), 'the secret value never leaves the main process');
  const ignored = Object.fromEntries(view.ignored.map((i) => [i.path, i.reason]));
  assert.equal(ignored['settings.json'], 'config');
  assert.equal(ignored.hooks, 'config');
  assert.equal(ignored.commands, 'config');
  assert.equal(ignored['CLAUDE.md'], 'config');
  assert.equal(ignored['.mcp.json'], 'config');
  if (symlink) assert.equal(ignored['.claude/skills/good/link.md'], 'symlink');
  assert.equal(existsSync(join(home, '.claude')), false, 'the preview writes nothing');

  await assert.rejects(async () => svc.claudeUploadApply('', 'global', []), /at least one/);
  await assert.rejects(async () => svc.claudeUploadApply('', 'global', ['skill:leaky']), /cannot be installed \(secret\)/);
  await assert.rejects(async () => svc.claudeUploadApply('', 'global', ['skill:nope']), /Unknown item/);
  assert.equal(existsSync(join(home, '.claude')), false);

  const done = svc.claudeUploadApply('', 'global', ['skill:good', 'agent:helper']);
  assert.deepEqual(done.installed.map((i) => i.name).sort(), ['good', 'helper']);
  for (const base of ['.claude', '.agents']) {
    assert.equal(readFileSync(join(home, base, 'skills', 'good', 'references', 'a.md'), 'utf8'), 'A');
    assert.equal(existsSync(join(home, base, 'skills', 'good', '.env')), false);
    assert.equal(existsSync(join(home, base, 'skills', 'good', 'keys')), false);
  }
  assert.ok(existsSync(join(home, '.claude', 'agents', 'helper.md')));
  assert.equal(existsSync(join(home, '.agents', 'agents')), false);
  assert.deepEqual(svc.installedSkills('acme').global, ['good']);
  assert.throws(() => svc.claudeUploadPreview('', 'global'), /Choose what to upload first/, 'the upload is used once');

  // Picking again: what is already installed is blocked, not replaced.
  const again = await svc.claudeUploadPick('folder', '', 'global');
  assert.deepEqual(again?.items.filter((i) => i.blocked?.reason === 'installed').map((i) => i.name).sort(), ['good', 'helper']);
  await assert.rejects(async () => svc.claudeUploadApply('', 'global', ['skill:good']), /cannot be installed \(installed\)/);
  // The same upload for a project without a linked folder goes to the project folder.
  const forProject = svc.claudeUploadPreview('acme', 'project');
  assert.equal(forProject.items.find((i) => i.name === 'good')?.blocked, undefined);
  assert.throws(() => svc.claudeUploadPreview('nope', 'project'), /Unknown project/);
  assert.throws(() => svc.claudeUploadPreview('acme', 'root'), /Choose where/);
  svc.claudeUploadApply('acme', 'project', ['skill:good', 'agent:helper']);
  const projectDir = join(root, 'workspace', 'projects', 'acme');
  assert.ok(existsSync(join(projectDir, 'skills', 'good', 'SKILL.md')) && existsSync(join(projectDir, 'agents', 'helper.md')));
  assert.deepEqual(svc.installedSkills('acme').project, ['good']);
  assert.match(svc.launch(openAcme).prompt, /Skills installed for this project \(read workspace\/projects\/acme\/skills\/<name>\/SKILL\.md when one fits the task\): good\./);

  // A linked folder: confirmation and a backup of its .claude first.
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'qa-up-repo-')));
  createProject('up-linked', 'Up linked', root);
  const json = join(root, 'workspace', 'projects', 'up-linked', 'project.json');
  writeFileSync(json, JSON.stringify({ ...JSON.parse(readFileSync(json, 'utf8')), repositories: [{ name: 'app', localPath: repo, linkedFolder: true }] }));
  mkdirSync(join(repo, '.claude'));
  writeFileSync(join(repo, '.claude', 'settings.json'), '{"before":true}');
  await svc.claudeUploadPick('folder', 'up-linked', 'project');
  assert.throws(() => svc.claudeUploadApply('up-linked', 'project', ['skill:good']), /Confirm the install/);
  assert.equal(existsSync(join(repo, '.claude', 'skills')), false);
  const linked = svc.claudeUploadApply('up-linked', 'project', ['skill:good'], true);
  assert.ok(existsSync(join(repo, '.claude', 'skills', 'good', 'SKILL.md')));
  assert.equal(readFileSync(join(linked.backup!, '.claude', 'settings.json'), 'utf8'), '{"before":true}');
  assert.equal(existsSync(join(linked.backup!, '.claude', 'skills')), false);

  for (const dir of [home, src, repo, join(root, 'workspace', 'projects', 'up-linked'), join(projectDir, 'skills'), join(projectDir, 'agents')]) rmSync(dir, { recursive: true, force: true });
});

test('leftovers: scratch files and finished runs\' helper files are deleted for good; outputs not delivered are cleaned on request', async () => {
  const dir = join(root, 'workspace', 'projects', 'acme');
  const runs = join(dir, 'runs');
  const make = (rel: string, text = 'x') => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text); };
  const state = (id: string, status: string, artifacts: string[]) => writeFileSync(join(runs, id, 'state.json'), JSON.stringify({ schemaVersion: 1, id, project: 'acme', skill: 'test-design', status, artifacts }));
  const done = '20261108-1100-test-design-done';
  const going = '20261108-1101-test-design-going';
  try {
    rmSync(join(dir, 'temporary'), { recursive: true, force: true }); // what earlier tests left
    make('temporary/request-old.md'); make('temporary/pasted/print-1.png');
    for (let i = 0; i < 200; i++) make(`runs/${done}/work/many/part-${i}.json`);
    make(`runs/${done}/work/data.json`); make(`runs/${done}/outputs/Test cases.xlsx`); make(`runs/${done}/outputs/Test cases.png`); make(`runs/${done}/outputs/extra/Test cases.csv`);
    state(done, 'completed', [`workspace/projects/acme/runs/${done}/outputs/Test cases.xlsx`]);
    make(`runs/${going}/work/review-matrix.json`); make(`runs/${going}/outputs/draft.md`);
    state(going, 'awaiting-input', []);

    // The tree shows only the delivered file, without walking the helper files: thousands of them never use up its entries.
    assert.deepEqual(service.tree('acme').find((n) => n.name === 'runs')?.children?.filter((n) => n.path.startsWith(`runs/${done}/`)).map((n) => n.name), ['Test cases.xlsx']);
    // A terminal of the project still runs (busy): temporary/ stays; the finished run's work/ goes anyway, for good.
    assert.deepEqual(await service.cleanProject('acme', { busy: true }), [`runs/${done}/work`]);
    assert.ok(existsSync(join(dir, 'temporary', 'request-old.md')));
    assert.equal(existsSync(join(runs, done, 'work')), false, 'deleted, not kept anywhere');
    // No terminal: every scratch file goes, whatever its age.
    assert.deepEqual((await service.cleanProject('acme')).sort(), ['temporary/pasted', 'temporary/request-old.md']);
    assert.deepEqual(readdirSync(join(dir, 'temporary')), []);
    // A run that finishes while the project is open: its work/ goes as soon as the change is seen.
    make(`runs/${going}/work/late.json`);
    make(`runs/${going}/source/Test cases.json`);
    state(going, 'cancelled', []);
    assert.deepEqual(service.removeFinishedWork('acme'), [`runs/${going}/work`]);
    assert.ok(existsSync(join(runs, going, 'source', 'Test cases.json')), 'what regenerates a deliverable stays');
    state(going, 'awaiting-input', []);
    make(`runs/${going}/work/review-matrix.json`);
    assert.ok(existsSync(join(runs, going, 'work', 'review-matrix.json')), 'a run still going keeps its working files');
    // Leftovers: in outputs/ but not delivered. A run listing no deliverables has nothing to compare with.
    assert.deepEqual(service.runLeftovers('acme', done), [`runs/${done}/outputs/Test cases.png`, `runs/${done}/outputs/extra/Test cases.csv`]);
    assert.deepEqual(service.runLeftovers('acme', going), []);
    await assert.rejects(service.cleanRun('acme', done, [`runs/${done}/outputs/Test cases.xlsx`]), /Not a leftover/);
    await assert.rejects(service.cleanRun('acme', done, []), /Choose the files/);
    assert.equal(await service.cleanRun('acme', done, [`runs/${done}/outputs/Test cases.png`, `runs/${done}/outputs/extra/Test cases.csv`]), 2);
    assert.ok(existsSync(join(runs, done, 'outputs', 'Test cases.xlsx')), 'the deliverable stays');
    assert.deepEqual(service.runLeftovers('acme', done), []);
    assert.throws(() => service.runLeftovers('acme', 'nope'), /Unknown run/);
    // Each terminal's deliverables: the artifacts of the runs it created that exist, never its leftovers or work files.
    state(done, 'completed', [`workspace/projects/acme/runs/${done}/outputs/Test cases.xlsx`, `workspace/projects/acme/runs/${done}/outputs/gone.pdf`, '../outside.md']);
    const withTerminal = JSON.parse(readFileSync(join(runs, done, 'state.json'), 'utf8'));
    writeFileSync(join(runs, done, 'state.json'), JSON.stringify({ ...withTerminal, terminal: 't3-2' }));
    writeFileSync(join(runs, going, 'state.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(runs, going, 'state.json'), 'utf8')), terminal: 'bad id' }));
    assert.deepEqual(service.terminalDeliverables('acme'), { 't3-2': [`runs/${done}/outputs/Test cases.xlsx`] });
  } finally {
    for (const p of [join(runs, done), join(runs, going), join(dir, 'temporary', 'request-new.md')]) rmSync(p, { recursive: true, force: true });
  }
});

test('cleanup after context: a finished run\'s outputs go to the trash only when the project asks and every deliverable is in context/', async () => {
  const dir = join(root, 'workspace', 'projects', 'acme');
  const file = join(dir, 'project.json');
  const saved = readFileSync(file, 'utf8');
  const copied = '20261109-1000-deduction-copied';
  const moved = '20261109-1001-deduction-moved';
  const run = (id: string) => {
    mkdirSync(join(dir, 'runs', id, 'outputs'), { recursive: true });
    writeFileSync(join(dir, 'runs', id, 'outputs', 'dossier.md'), '# Dossier\n');
    writeFileSync(join(dir, 'runs', id, 'outputs', 'dossier.pdf'), 'leftover');
    writeFileSync(join(dir, 'runs', id, 'state.json'), JSON.stringify({ schemaVersion: 1, id, project: 'acme', skill: 'deduction', status: 'completed', artifacts: [`workspace/projects/acme/runs/${id}/outputs/dossier.md`] }));
  };
  const outputs = async () => (await service.cleanProject('acme')).filter((p) => p.endsWith('/outputs'));
  try {
    run(copied); run(moved);
    rmSync(join(dir, 'runs', moved, 'outputs', 'dossier.md')); // moved to context: only its name is left to match
    mkdirSync(join(dir, 'context', 'research'), { recursive: true });
    writeFileSync(join(dir, 'context', 'research', 'dossier.md'), '# Dossier\n');
    assert.deepEqual(await outputs(), [], 'off unless the project turns it on');
    assert.equal(service.setupProject('acme', { description: '', cleanOutputsAfterContext: true }).cleanOutputsAfterContext, true);
    writeFileSync(join(dir, 'runs', copied, 'outputs', 'dossier.md'), '# Dossier, edited\n');
    assert.deepEqual(await outputs(), [`runs/${moved}/outputs`], 'a copy that differs is not the deliverable');
    writeFileSync(join(dir, 'runs', copied, 'outputs', 'dossier.md'), '# Dossier\n');
    assert.deepEqual(await outputs(), [`runs/${copied}/outputs`]);
    assert.ok(existsSync(join(dir, 'context', 'research', 'dossier.md')), 'context/ is never touched');
  } finally {
    writeFileSync(file, saved);
    for (const p of [join(dir, 'runs', copied), join(dir, 'runs', moved), join(dir, 'context', 'research')]) rmSync(p, { recursive: true, force: true });
  }
});

test('bring to a project: one upload finds skills, agents and activities, puts them in the workspace for all projects and links them to the project', async () => {
  const home = mkdtempSync(join(tmpdir(), 'qa-bring-home-'));
  const src = mkdtempSync(join(tmpdir(), 'qa-bring-src-'));
  const put = (rel: string, text: string) => { mkdirSync(dirname(join(src, rel)), { recursive: true }); writeFileSync(join(src, rel), text); };
  put('kit/.claude/skills/log-reader/SKILL.md', '---\nname: log-reader\ndescription: Reads logs\n---\nBody');
  put('kit/.claude/agents/log-scout.md', '---\nname: log-scout\ndescription: Finds the failing line\ntools: Read, Grep\nmodel: sonnet\n---\nLook at the log first.');
  put('kit/activities/log-triage.md', '---\nlabel: "Triagem do log"\ndescription: ""\ncategory: "QA"\nfiles: required\nnote: ""\ntags: "project:outro"\n---\n\nSepare os erros do log.\n');
  put('kit/activities/review.md', '---\nlabel: "Takes a Moki id"\ndescription: ""\ncategory: "QA"\nfiles: none\nnote: ""\ntags: ""\n---\n\nx\n');
  put('kit/activities/broken.md', '---\nlabel: "No body"\nfiles: sometimes\n---\n');
  put('one/checklist.md', '---\nlabel: "Checklist"\ndescription: ""\ncategory: "QA"\nfiles: none\nnote: ""\ntags: ""\n---\n\nRevise.\n');
  const svc = createService(root, { ...noLaunch, home, pickFolder: async () => join(src, 'kit') });
  const library = join(root, 'workspace', 'library');
  try {
    const view = await svc.claudeUploadPick('folder', 'acme', 'bring');
    assert.ok(view);
    const by = Object.fromEntries(view.items.map((i) => [`${i.kind}:${i.name}`, i]));
    assert.deepEqual(Object.keys(by).sort(), ['activity:broken', 'activity:log-triage', 'activity:review', 'agent:log-scout', 'skill:log-reader']);
    assert.equal(by['activity:log-triage'].description, 'Triagem do log');
    assert.equal(by['activity:review'].blocked?.reason, 'moki-name');
    assert.equal(by['activity:broken'].blocked?.reason, 'invalid-activity');
    assert.equal(existsSync(join(home, '.claude')), false, 'the preview writes nothing');

    svc.claudeUploadApply('acme', 'bring', ['skill:log-reader', 'agent:log-scout', 'activity:log-triage']);
    // The skill for all projects, linked to acme.
    assert.ok(existsSync(join(home, '.claude', 'skills', 'log-reader', 'SKILL.md')));
    assert.ok(projectSummary('acme', root).linkedSkills.includes('log-reader'));
    // The agent as one of the person's, in Moki's format (read-only: it had no editing tools), with no tag: every project has it.
    const agent = readFileSync(join(library, 'agents', 'uploaded', 'log-scout.md'), 'utf8');
    assert.match(agent, /^---\nname: log-scout\ndescription: "Finds the failing line"\ncategory: uploaded\naccess: read-only\nmodel: sonnet\nmetadata:\n {2}version: "1\.0\.0"\n {2}status: draft\n---\n\nLook at the log first\.\n$/);
    assert.ok(svc.projectAgents('acme').includes('log-scout'));
    assert.equal(svc.agentTags()['log-scout'], undefined);
    // The activity among the person's, with no tag (the tag it came with belongs to another workspace).
    assert.deepEqual(listActivities(root).find((a) => a.id === 'log-triage')?.tags, []);
    // Remembered as brought from acme, for the workspace's lists.
    const uploads = svc.uploads();
    assert.deepEqual(Object.keys(uploads).sort(), ['activity:log-triage', 'agent:log-scout', 'skill:log-reader']);
    assert.equal(uploads['agent:log-scout'].project, 'acme');
    assert.equal(uploads['agent:log-scout'].projectName, projectSummary('acme', root).name);
    // Bringing again: all three are already there.
    const again = await svc.claudeUploadPick('folder', 'acme', 'bring');
    assert.deepEqual(again?.items.filter((i) => i.blocked?.reason === 'installed').map((i) => i.name).sort(), ['log-reader', 'log-scout', 'log-triage']);
    // One dropped .md: an activity, by its header.
    const dropped = svc.claudeUploadPath(join(src, 'one', 'checklist.md'), 'acme', 'bring');
    assert.deepEqual(dropped.items.map((i) => `${i.kind}:${i.name}`), ['activity:checklist']);
    assert.throws(() => svc.claudeUploadPath('relative/x.md', 'acme', 'bring'), /Drop a folder/);
    assert.throws(() => svc.claudeUploadPath(join(src, 'one', 'nope.md'), 'acme', 'bring'), /Not found/);
    writeFileSync(join(src, 'notes.txt'), 'x');
    assert.throws(() => svc.claudeUploadPath(join(src, 'notes.txt'), 'acme', 'bring'), /\.zip or \.md file/);
  } finally {
    try { svc.setAgentTags('log-scout', []); } catch { /* not created */ }
    rmSync(join(library, 'agents', 'uploaded'), { recursive: true, force: true });
    rmSync(join(library, 'activities', 'log-triage.md'), { force: true });
    rmSync(join(library, 'uploads.json'), { force: true });
    for (const dir of [home, src]) rmSync(dir, { recursive: true, force: true });
  }
});

test('bring to a project: kept only for the project, the skill and the agent stay in the project folder, with no link, no tag and no record', async () => {
  const home = mkdtempSync(join(tmpdir(), 'qa-keep-home-'));
  const src = mkdtempSync(join(tmpdir(), 'qa-keep-src-'));
  const put = (rel: string, text: string) => { mkdirSync(dirname(join(src, rel)), { recursive: true }); writeFileSync(join(src, rel), text); };
  put('kit/.claude/skills/keep-skill/SKILL.md', '---\nname: keep-skill\ndescription: Stays in the project\n---\nBody');
  put('kit/.claude/agents/keep-agent.md', '---\nname: keep-agent\ndescription: Stays in the project\ntools: Read\n---\nRead first.');
  const svc = createService(root, { ...noLaunch, home, pickFolder: async () => join(src, 'kit') });
  const id = svc.createProject('Keep Only').id;
  const dir = join(root, 'workspace', 'projects', id);
  const library = join(root, 'workspace', 'library');
  try {
    await svc.claudeUploadPick('folder', id, 'bring');
    const view = svc.claudeUploadPreview(id, 'project');
    assert.deepEqual(view.items.map((i) => `${i.kind}:${i.name}:${i.blocked?.reason ?? ''}`).sort(), ['agent:keep-agent:', 'skill:keep-skill:']);
    svc.claudeUploadApply(id, 'project', ['skill:keep-skill', 'agent:keep-agent']);
    assert.ok(existsSync(join(dir, 'skills', 'keep-skill', 'SKILL.md')));
    assert.ok(existsSync(join(dir, 'agents', 'keep-agent.md')));
    assert.deepEqual(projectSummary(id, root).linkedSkills, [], 'nothing linked: it is the project\'s own');
    assert.equal(svc.agentTags()['keep-agent'], undefined, 'no tag');
    assert.deepEqual(Object.keys(svc.uploads()).filter((k) => k.includes('keep-')), [], 'no record of being brought');
    assert.equal(existsSync(join(home, '.claude')), false, 'nothing in the user folder');
    assert.equal(existsSync(join(library, 'agents', 'uploaded', 'keep-agent.md')), false, 'nothing in the workspace library');
    assert.deepEqual(svc.usedItems(id).filter((i) => i.name.startsWith('keep-')).map((i) => `${i.kind}:${i.name}:${i.scope}`), ['skill:keep-skill:project', 'agent:keep-agent:project']);
    // Applying again: both are installed in the project.
    const again = await svc.claudeUploadPick('folder', id, 'project');
    assert.deepEqual(again?.items.map((i) => i.blocked?.reason), ['installed', 'installed']);
  } finally {
    for (const d of [home, src, dir]) rmSync(d, { recursive: true, force: true });
  }
});

test('set up: the project panel lists a general agent brought by this project, and not one brought by another', async () => {
  const home = mkdtempSync(join(tmpdir(), 'qa-panel-home-'));
  const src = mkdtempSync(join(tmpdir(), 'qa-panel-src-'));
  const put = (rel: string, text: string) => { mkdirSync(dirname(join(src, rel)), { recursive: true }); writeFileSync(join(src, rel), text); };
  put('kit/.claude/agents/panel-agent.md', '---\nname: panel-agent\ndescription: Brought by one project\ntools: Read\n---\nRead first.');
  const svc = createService(root, { ...noLaunch, home, pickFolder: async () => join(src, 'kit') });
  const from = svc.createProject('Panel From').id;
  const other = svc.createProject('Panel Other').id;
  const library = join(root, 'workspace', 'library');
  const listed = (project: string) => svc.usedItems(project).filter((i) => i.kind === 'agent' && i.name === 'panel-agent');
  try {
    await svc.claudeUploadPick('folder', from, 'bring');
    svc.claudeUploadApply(from, 'bring', ['agent:panel-agent']);
    assert.equal(svc.agentTags()['panel-agent'], undefined, 'no tag: for every project');
    assert.deepEqual(listed(from).map((i) => i.scope), ['moki'], 'the project that brought it lists it');
    assert.deepEqual(listed(other), [], 'another project does not list it, though it has it');
    assert.ok(svc.projectAgents(other).includes('panel-agent'));
    // An agent without a tag that nobody brought stays out of the panel.
    assert.equal(svc.usedItems(from).some((i) => i.name === 'irene'), false);
  } finally {
    rmSync(join(library, 'agents', 'uploaded'), { recursive: true, force: true });
    rmSync(join(library, 'uploads.json'), { force: true });
    for (const d of [home, src, join(root, 'workspace', 'projects', from), join(root, 'workspace', 'projects', other)]) rmSync(d, { recursive: true, force: true });
  }
});

test('upload from a zip: layouts, limits, unsafe paths, and a failure undoes everything', async () => {
  const home = mkdtempSync(join(tmpdir(), 'qa-upz-home-'));
  const dir = mkdtempSync(join(tmpdir(), 'qa-upz-'));
  const skill = (name: string) => `---\nname: ${name}\ndescription: Does ${name}\n---`;
  let file = join(dir, 'a.zip');
  const svc = createService(root, { ...noLaunch, home, pickFile: async () => file });
  const pick = (entries: [string, string][]) => { writeFileSync(file, zip(entries)); return svc.claudeUploadPick('zip', '', 'global'); };

  // A zipped skill folder: the name comes from the header.
  let view = await pick([['one/SKILL.md', skill('one')], ['one/refs/a.md', 'A']]);
  assert.deepEqual(view?.items.map((i) => [i.kind, i.name, i.files]), [['skill', 'one', 2]]);
  // skills/ and agents/ at the top, a .claude inside a folder.
  view = await pick([['skills/s1/SKILL.md', skill('s1')], ['agents/a1.md', skill('a1')]]);
  assert.deepEqual(view?.items.map((i) => i.name).sort(), ['a1', 's1']);
  view = await pick([['p/.claude/skills/s2/SKILL.md', skill('s2')], ['p/.claude/settings.json', '{}'], ['p/CLAUDE.md', 'x']]);
  assert.deepEqual(view?.items.map((i) => i.name), ['s2']);
  assert.deepEqual(view?.ignored.map((i) => i.path).sort(), ['CLAUDE.md', 'settings.json']);

  await assert.rejects(pick([['a/SKILL.md', skill('a')], ['../evil.md', 'x']]), /unsafe path/);
  await assert.rejects(pick([['/abs/SKILL.md', skill('a')]]), /unsafe path/);
  await assert.rejects(pick([['skills\\x\\SKILL.md', skill('x')]]), /unsafe path/);
  await assert.rejects(pick([['readme.txt', 'x']]), /No \.claude folder/);
  await assert.rejects(pick(Array.from({ length: 1001 }, (_, i): [string, string] => [`skills/s/f${i}`, 'x'])), /more than 1000 files/);
  await assert.rejects(pick([['SKILL.md', skill('big')], ['big.bin', 'x'.repeat(5 * 1024 * 1024 + 1)]]), /larger than 5 MB/);
  writeFileSync(file, 'not a zip');
  await assert.rejects(svc.claudeUploadPick('zip', '', 'global'), /Could not read the ZIP|not a ZIP/);
  await assert.rejects(svc.claudeUploadPick('other', '', 'global'), /folder, or a \.zip or \.md/);
  await assert.rejects(createService(root, { ...noLaunch, home }).claudeUploadPick('zip'), /not available here/);

  // A failure in the second skill removes the first one too (a file and a folder with the same name).
  await pick([['skills/aaa/SKILL.md', skill('aaa')], ['skills/zzz/SKILL.md', skill('zzz')], ['skills/zzz/x', 'file'], ['skills/zzz/x/y', 'under a file']]);
  assert.throws(() => svc.claudeUploadApply('', 'global', ['skill:aaa', 'skill:zzz']), /Nothing was installed/);
  assert.equal(existsSync(join(home, '.claude')), false, 'everything created was removed');
  assert.equal(existsSync(join(home, '.agents')), false);
  for (const d of [home, dir]) rmSync(d, { recursive: true, force: true });
});

test('upload of skills and agents: agents in subfolders of .claude/agents are each offered, same names are blocked and all chosen are installed', async () => {
  const home = mkdtempSync(join(tmpdir(), 'qa-upa-home-'));
  const src = mkdtempSync(join(tmpdir(), 'qa-upa-src-'));
  const agent = (name: string, text: string) => `---\nname: ${name}\ndescription: ${text}\ntools: Read\n---\nBody of ${name}.`;
  const put = (rel: string, text: string) => { mkdirSync(dirname(join(src, rel)), { recursive: true }); writeFileSync(join(src, rel), text); };
  put('kit/.claude/agents/ag-flat.md', agent('ag-flat', 'Loose agent'));
  put('kit/.claude/agents/docs/ag-alpha.md', agent('ag-alpha', 'Alpha from docs'));
  put('kit/.claude/agents/docs/ag-beta.md', agent('ag-beta', 'Beta from docs'));
  put('kit/.claude/agents/docs/notes.txt', 'not an agent');
  put('kit/.claude/agents/kpi/ag-alpha.md', agent('ag-alpha', 'Alpha from kpi'));
  put('kit/.claude/agents/kpi/ag-delta.md', agent('ag-delta', 'Delta from kpi'));
  put('kit/.claude/agents/kpi/deep/ag-gamma.md', agent('ag-gamma', 'Gamma in a deep folder'));
  put('kit/.claude/agents/README.md', '# About these agents');
  const svc = createService(root, { ...noLaunch, home, pickFolder: async () => join(src, 'kit') });
  const library = join(root, 'workspace', 'library');
  const names = ['ag-alpha', 'ag-beta', 'ag-delta', 'ag-flat', 'ag-gamma'];
  const keys = names.map((n) => `agent:${n}`);
  try {
    const view = await svc.claudeUploadPick('folder', 'acme', 'global');
    assert.ok(view);
    assert.equal(view.items.length, 6, 'five names, one of them found in two folders');
    assert.deepEqual(view.items.map((i) => [i.name, i.from ?? '']), [
      ['ag-flat', ''], ['ag-alpha', 'docs'], ['ag-beta', 'docs'], ['ag-alpha', 'kpi'], ['ag-delta', 'kpi'], ['ag-gamma', 'kpi/deep'],
    ], 'every agent is offered, in path order, with the folder it came from');
    const repeated = view.items.filter((i) => i.name === 'ag-alpha');
    assert.equal(repeated[0].blocked, undefined, 'the first by path is the one offered');
    assert.deepEqual(repeated[1].blocked, { reason: 'duplicate', detail: 'agents/docs/ag-alpha.md' });
    assert.equal(view.items.filter((i) => i.blocked).length, 1);
    assert.deepEqual(view.ignored.map((g) => [g.path, g.reason]).sort(), [['agents/README.md', 'other'], ['agents/docs/notes.txt', 'other']], 'listed by full path, not as a generic "agents"');
    assert.equal(existsSync(join(home, '.claude')), false, 'the preview writes nothing');

    const done = svc.claudeUploadApply('', 'global', keys);
    assert.deepEqual(done.installed.map((i) => i.name).sort(), names, 'the blocked repeat is not installed twice');
    assert.deepEqual(readdirSync(join(home, '.claude', 'agents')).sort(), names.map((n) => `${n}.md`), 'installed flat, whatever folder they came from');
    assert.match(readFileSync(join(home, '.claude', 'agents', 'ag-alpha.md'), 'utf8'), /Alpha from docs/);
    // The same kit again: what is installed is blocked, the repeat stays a repeat.
    const again = await svc.claudeUploadPick('folder', 'acme', 'global');
    assert.deepEqual(again?.items.map((i) => i.blocked?.reason).sort(), ['duplicate', 'installed', 'installed', 'installed', 'installed', 'installed']);

    // Bring: the person's own agents, one file each, for every project (no tag).
    await svc.claudeUploadPick('folder', 'acme', 'bring');
    const brought = svc.claudeUploadApply('acme', 'bring', keys);
    assert.equal(brought.installed.length, 5);
    assert.deepEqual(readdirSync(join(library, 'agents', 'uploaded')).sort(), names.map((n) => `${n}.md`));
    assert.deepEqual(Object.keys(svc.uploads()).sort(), keys);
    for (const n of names) assert.equal(svc.agentTags()[n], undefined, n);
    for (const n of names) assert.ok(svc.projectAgents('acme').includes(n), n);
  } finally {
    for (const n of names) { try { svc.setAgentTags(n, []); } catch { /* not created */ } }
    rmSync(join(library, 'agents', 'uploaded'), { recursive: true, force: true });
    rmSync(join(library, 'uploads.json'), { force: true });
    for (const dir of [home, src]) rmSync(dir, { recursive: true, force: true });
  }
});

test('upload of skills and agents: select all and clear work per group and never mark a blocked item', () => {
  const item = (name: string, blocked?: boolean) => ({ kind: 'agent', name, blocked: blocked ? { reason: 'duplicate' } : undefined });
  const docs = [item('a'), item('b'), item('c', true)];
  const kpi = [item('d'), item('e')];
  assert.deepEqual(toggleMarked([], docs), ['agent:a', 'agent:b'], 'the blocked item is never marked');
  assert.deepEqual(toggleMarked(['agent:a'], docs), ['agent:a', 'agent:b'], 'a partial group is completed');
  assert.equal(allMarked(['agent:a', 'agent:b'], docs), true);
  assert.deepEqual(toggleMarked(['agent:a', 'agent:b', 'agent:d'], docs), ['agent:d'], 'clearing a group keeps the marks outside it');
  assert.deepEqual(toggleMarked(['agent:d'], kpi), ['agent:d', 'agent:e']);
  assert.equal(allMarked([], [item('x', true)]), false, 'a group with nothing selectable is never "all marked"');
  assert.deepEqual(toggleMarked([], [item('x', true)]), []);
});

test('set up: a skill or an agent dragged from the panel is accepted only by a terminal of its own project, and only as { kind, name }', () => {
  const skill = { project: 'p1', kind: 'skill', name: 'qa-orchestrator' } as const;
  assert.deepEqual(parseItem(itemPayload(skill)), skill);
  assert.equal(parseItem('not json'), null);
  assert.equal(parseItem(JSON.stringify({ ...skill, kind: 'file' })), null, 'only skills and agents');
  assert.equal(parseItem(JSON.stringify({ ...skill, name: '' })), null);
  assert.equal(parseItem(JSON.stringify({ kind: 'agent', name: 'x' })), null, 'a project is required');
  assert.equal(parseItem('null'), null);
  assert.equal(acceptsItem([ITEM_DRAG], 'p1', skill), true);
  assert.equal(acceptsItem([ITEM_DRAG], 'p2', skill), false, 'another project');
  assert.equal(acceptsItem(['Files'], 'p1', skill), false, 'files from the computer are not ours');
  assert.equal(acceptsItem([ITEM_DRAG], 'p1', null), false, 'nothing is being dragged from the panel');
  // The drop sends only the target: any extra field of the data (a path, free text) is dropped here and refused by the service.
  assert.deepEqual(droppedItem(JSON.stringify({ ...skill, path: '/etc/passwd', text: 'run it' }), 'p1'), { kind: 'skill', name: 'qa-orchestrator' });
  assert.equal(droppedItem(itemPayload(skill), 'p2'), null);
  assert.equal(droppedItem('', 'p1'), null);
});
