import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from '../scripts/lib/repo.mjs';
import { createProject, saveTag, setProjectTags } from '../scripts/lib/core.ts';
import { NOWHERE, appliesTo, cleanTags, reachOf, withProject } from '../scripts/lib/tags.mjs';
import { agentTags, agentsOfProject, setAgentTags, setAgentsOfProject } from '../scripts/lib/agent-tags.ts';
import { listTemplates, removeTemplate, saveTemplate, saveTemplateModel, setProjectTemplate, styleFor, templateFor, templateModelPath } from '../scripts/lib/doc-style.mjs';

// Fixture: three projects; beta and gamma share the "cliente-x" tag; acme had its own document style
// and only two agents enabled (project.json "agents"), as before tags existed.
const root = mkdtempSync(join(tmpdir(), 'qa-tags-'));
const projects = join(root, 'workspace', 'projects');
const json = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const patchProject = (id: string, extra: object) => {
  const file = join(projects, id, 'project.json');
  writeFileSync(file, JSON.stringify({ ...json(file), ...extra }));
};

before(() => {
  for (const s of ['project-context', 'test-design', 'failure-analysis', 'requirements-review']) cpSync(join(ROOT, 'skills', s), join(root, 'skills', s), { recursive: true });
  cpSync(join(ROOT, 'templates'), join(root, 'templates'), { recursive: true });
  cpSync(join(ROOT, 'agents'), join(root, 'agents'), { recursive: true });
  cpSync(join(ROOT, 'activities'), join(root, 'activities'), { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify({ version: '9.9.9' }));
  for (const [id, name] of [['acme', 'Acme'], ['beta', 'Beta'], ['gamma', 'Gamma']]) createProject(id, name, root);
  saveTag({ name: 'Cliente X' }, root);
  setProjectTags('beta', ['cliente-x'], root);
  setProjectTags('gamma', ['cliente-x'], root);
  patchProject('acme', { agents: ['test-designer', 'failure-analyst'] });
  writeFileSync(join(root, 'workspace', 'document-style.json'), JSON.stringify({ accent: '#112233' }));
  writeFileSync(join(projects, 'acme', 'document-style.json'), JSON.stringify({ accent: '#AA0000' }));
});

after(() => rmSync(root, { recursive: true, force: true }));

test('one rule: no tag = every project; the project\'s own tag; a shared tag', () => {
  assert.ok(appliesTo([], 'acme', root));
  assert.ok(appliesTo(['project:acme'], 'acme', root) && !appliesTo(['project:acme'], 'beta', root));
  assert.ok(appliesTo(['cliente-x'], 'beta', root) && appliesTo(['cliente-x'], 'gamma', root) && !appliesTo(['cliente-x'], 'acme', root));
  assert.deepEqual(cleanTags(['cliente-x', 'project:acme', 'cliente-x', 'Bad Tag', '../x']), ['cliente-x', 'project:acme']);
});

test('agents: the old per-project lists become tags, each project keeps exactly what it had', () => {
  const before = { acme: ['failure-analyst', 'test-designer'], beta: agentsOfProject('beta', root) };
  assert.deepEqual(agentsOfProject('acme', root).sort(), before.acme);
  assert.ok(before.beta.includes('irene'), 'a project without a list keeps every usable agent');
  const tags = agentTags(root);
  assert.equal(tags['test-designer'], undefined, 'in every project: no tag');
  assert.deepEqual(tags['irene'], ['project:beta', 'project:gamma']);

  // A shared tag reaches every project that carries it.
  setAgentTags('irene', ['cliente-x'], root);
  assert.ok(agentsOfProject('gamma', root).includes('irene') && !agentsOfProject('acme', root).includes('irene'));
  // Turning it off where a shared tag brings it is refused, with the tag named.
  assert.throws(() => setAgentsOfProject('beta', agentsOfProject('beta', root).filter((n) => n !== 'irene'), root), /through the tag "cliente-x"/);
  // On in acme through its own tag; every project's own tag is the same as no tag.
  setAgentsOfProject('acme', [...agentsOfProject('acme', root), 'irene'], root);
  assert.deepEqual(agentTags(root)['irene'], ['cliente-x', 'project:acme']);
  setAgentTags('failure-analyst', ['project:acme', 'project:beta', 'project:gamma'], root);
  assert.deepEqual(agentTags(root)['failure-analyst'], ['project:acme', 'project:beta', 'project:gamma']); // kept as chosen: a new project will not get it
  assert.throws(() => setAgentTags('nobody', [], root), /Unknown agent/);
});

test('templates: the old styles become a list; each project uses its default, else the one without tags', () => {
  const list = listTemplates(root);
  assert.deepEqual(list.map((t) => [t.id, t.tags]), [['default', []], ['acme', ['project:acme']]]);
  assert.equal(list[0].style.accent, '#112233');
  assert.equal(json(join(projects, 'acme', 'project.json')).template, 'acme', 'the migrated style is acme\'s default');
  assert.equal(templateFor('acme', root)?.id, 'acme');
  assert.equal(templateFor('beta', root)?.id, 'default');

  // A template for the "cliente-x" projects: it applies, but beta keeps the general one until it is chosen.
  const client = saveTemplate({ name: 'Cliente X', tags: ['cliente-x'], style: { accent: '#00AA00' } }, root);
  assert.equal(templateFor('beta', root)?.id, 'default');
  setProjectTemplate('beta', client.id, root);
  assert.equal(templateFor('beta', root)?.id, client.id);
  assert.throws(() => setProjectTemplate('acme', client.id, root), /does not apply/);
  // The generators read it by the file's project.
  assert.equal(styleFor(join(projects, 'beta', 'runs', 'r', 'outputs', 'x.pdf'), { root }).style.accent, '#00AA00');
  assert.equal(styleFor(join(projects, 'acme', 'outputs', 'x.docx'), { root }).style.accent, '#AA0000');
  assert.equal(styleFor(join(projects, 'gamma', 'x.xlsx'), { root }).style.accent, '#112233');

  // Renaming keeps the id; removing clears the projects' choice; the last one stays.
  assert.equal(saveTemplate({ ...client, name: 'Cliente X (novo)' }, root).id, client.id);
  removeTemplate(client.id, root);
  assert.equal(json(join(projects, 'beta', 'project.json')).template, undefined);
  assert.equal(templateFor('beta', root)?.id, 'default');
  removeTemplate('acme', root);
  assert.throws(() => removeTemplate('default', root), /at least one/);
  assert.throws(() => saveTemplate({ name: '  ' }, root), /name/);
  assert.ok(existsSync(join(root, 'workspace', 'document-style.json')), 'the old file stays, unread');
});

test('a base file: kept next to its template, never the look, replaced in place and removed with it', () => {
  const model = saveTemplateModel({ tags: ['cliente-x'], guidance: 'Keep the summary table.' }, 'Evidência padrão.docx', Buffer.from('fake docx'), root);
  assert.equal(model.name, 'Evidência padrão');
  assert.equal(model.model?.format, 'docx');
  assert.equal(readFileSync(templateModelPath(model.id, root), 'utf8'), 'fake docx');
  const listed = listTemplates(root).find((x) => x.id === model.id);
  assert.equal(listed?.guidance, 'Keep the summary table.');
  assert.deepEqual(listed?.tags, ['cliente-x']);
  // Not a look: the automatic choice and the project default skip it.
  assert.notEqual(templateFor('beta', root)?.id, model.id);
  assert.throws(() => setProjectTemplate('beta', model.id, root), /not a look/);
  // Editing the name and guidance keeps the file; replacing it with another format drops the old file.
  saveTemplate({ ...listed, name: 'Evidence', guidance: 'One row per case.' }, root);
  const old = templateModelPath(model.id, root);
  const replaced = saveTemplateModel({ id: model.id }, 'spec.pdf', Buffer.from('%PDF'), root);
  assert.equal(replaced.name, 'Evidence');
  assert.equal(replaced.guidance, 'One row per case.');
  assert.equal(replaced.model?.format, 'pdf');
  assert.ok(!existsSync(old));
  assert.throws(() => saveTemplateModel({}, 'notes.txt', Buffer.from('x'), root), /docx/);
  assert.throws(() => saveTemplateModel({}, 'empty.md', Buffer.alloc(0), root), /empty/);
  const file = templateModelPath(model.id, root);
  removeTemplate(model.id, root);
  assert.ok(!existsSync(file));
});

test('seen from one project: how an item reaches it, and turning it on or off there through the project\'s own tag', () => {
  const all = ['acme', 'beta', 'gamma'];
  assert.deepEqual(reachOf([], 'acme', root), { state: 'all' });
  assert.deepEqual(reachOf(['project:acme'], 'acme', root), { state: 'own' });
  assert.deepEqual(reachOf(['cliente-x', 'project:beta'], 'beta', root), { state: 'shared', via: 'cliente-x' });
  assert.deepEqual(reachOf(['cliente-x'], 'acme', root), { state: 'off' });
  // On: the project's tag joins the others; every project by its own tag is the same as no tag.
  assert.deepEqual(withProject(['cliente-x'], 'acme', true, all, root), ['cliente-x', 'project:acme']);
  assert.deepEqual(withProject([NOWHERE], 'acme', true, all, root), ['project:acme']);
  assert.deepEqual(withProject(['project:beta', 'project:gamma'], 'acme', true, all, root), []);
  // Off: only this project's tag goes; what reached every project now reaches the others; the last one leaves it nowhere.
  assert.deepEqual(withProject(['project:acme', 'project:beta'], 'acme', false, all, root), ['project:beta']);
  assert.deepEqual(withProject([], 'acme', false, all, root), ['project:beta', 'project:gamma']);
  assert.deepEqual(withProject(['project:acme'], 'acme', false, all, root), [NOWHERE]);
  assert.equal(appliesTo([NOWHERE], 'acme', root), false);
  // A shared tag is the workspace's choice: refused here, with the tag named. Nothing to do is no change.
  assert.throws(() => withProject(['cliente-x'], 'beta', false, all, root), /through the tag "cliente-x"/);
  assert.deepEqual(withProject(['cliente-x'], 'beta', true, all, root), ['cliente-x']);
  assert.deepEqual(withProject(['cliente-x'], 'acme', false, all, root), ['cliente-x']);
});

test('merged agents: what was saved as requirements-analyst or round-reviewer follows irene', async () => {
  const { cleanOperation } = await import('../scripts/lib/operations.ts');
  const { favoritesOf } = await import('../scripts/lib/favorites.ts');
  const { listLearnings } = await import('../scripts/lib/evolution.ts');
  const { listAgents } = await import('../scripts/lib/agents.ts');
  const old = mkdtempSync(join(tmpdir(), 'qa-merged-'));
  try {
    cpSync(join(ROOT, 'agents'), join(old, 'agents'), { recursive: true });
    const library = join(old, 'workspace', 'library');
    mkdirSync(join(library, 'evolution'), { recursive: true });
    writeFileSync(join(library, 'agent-tags.json'), JSON.stringify({ agents: { 'requirements-analyst': ['project:acme'], 'round-reviewer': ['project:beta'] } }));
    writeFileSync(join(library, 'favorites.json'), JSON.stringify({ agents: ['requirements-analyst', 'watson'], skills: ['requirements-analyst'] }));
    writeFileSync(join(library, 'evolution', 'learnings.jsonl'), `${JSON.stringify({ id: 'a', at: 'x', kind: 'agent', name: 'requirements-analyst', text: 't', scope: 'workspace', status: 'open' })}\n`);
    const names = listAgents(old).map((a) => a.name);
    assert.ok(names.includes('irene') && !names.includes('requirements-analyst') && !names.includes('round-reviewer'));
    const op = cleanOperation({ steps: [{ id: 's1', agent: 'library:round-reviewer' }, { id: 's2', agent: 'library:requirements-analyst' }, { id: 's3', agent: 'global:round-reviewer' }] });
    assert.deepEqual(op.steps.map((s) => s.agent), ['library:irene', 'library:irene', 'global:round-reviewer'], 'only Moki\'s own agents are renamed');
    assert.deepEqual(agentTags(old).irene, ['project:acme'], 'the analyst\'s projects, not the round reviewer\'s');
    assert.deepEqual(favoritesOf('agents', old), ['irene', 'watson']);
    assert.deepEqual(favoritesOf('skills', old), ['requirements-analyst'], 'a skill keeps its name');
    assert.equal(listLearnings(old)[0].name, 'irene');
  } finally { rmSync(old, { recursive: true, force: true }); }
});
