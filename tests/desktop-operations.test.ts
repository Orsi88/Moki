// The desktop service: multi-agent operations. The fixture is tests/desktop-fixture.ts; this file has a folder of its own.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync, readdirSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createService } from '../desktop/service.ts';
import { ROOT } from '../scripts/lib/repo.mjs';
import { desktopFixture, type DesktopService } from './desktop-fixture.ts';

const fx = desktopFixture();
const { root } = fx;
let service: DesktopService;
before(() => { service = fx.service; }); // after the fixture's own before()

test('operations: exported with the library agents they use and imported on another computer, replaced or copied', async () => {
  const mine = service.duplicateAgent('irene');
  const op = service.saveOperation({ name: 'Leva e traz', description: '', steps: [{ id: 's1', agent: `library:${mine.name}`, x: 0, y: 0 }, { id: 's2', agent: 'library:test-designer', x: 300, y: 0 }],
    links: [{ from: 's1', to: 's2', gate: 'approval', map: {} }] });
  const out = join(mkdtempSync(join(tmpdir(), 'qa-opfile-')), 'op.moki-operation.json');
  const svc = createService(root, { ...noLaunch, saveFile: async () => out, pickFile: async () => out });
  try {
    const sent = await svc.exportOperation(op.id);
    assert.equal(sent?.agents, 1, 'only the person\'s own agent travels; built-in ones are everywhere');
    const pack = JSON.parse(readFileSync(out, 'utf8'));
    assert.equal(pack.agents[0].name, mine.name);
    // The other computer: the agent is not there.
    const agentFile = join(root, 'workspace', 'library', 'agents', pack.agents[0].file);
    rmSync(agentFile);
    const seen = await svc.importOperationPick();
    assert.deepEqual([seen?.exists, seen?.agents], [true, [{ name: mine.name, status: 'new' }]]);
    const copied = svc.importOperationApply('copy');
    assert.equal(copied.id, `${op.id}-2`);
    assert.ok(existsSync(agentFile), 'the agent came with it');
    writeFileSync(agentFile, `${readFileSync(agentFile, 'utf8')}\nchanged here`);
    await svc.importOperationPick();
    const replaced = svc.importOperationApply('replace');
    assert.deepEqual([replaced.id, replaced.kept], [op.id, [mine.name]], 'the agent changed here stays as it is');
    assert.match(readFileSync(agentFile, 'utf8'), /changed here/);
    assert.throws(() => svc.importOperationApply('copy'), /Choose the operation file again/);
    // Linked to a project as a default: listed as the project's own, first.
    service.setupProject('acme', { description: '', linkedSkills: [], defaults: [{ kind: 'operation', id: op.id }] });
    assert.equal(service.projectOperations('acme')[0]?.id, op.id);
    service.setupProject('acme', { description: '', linkedSkills: [], defaults: [] });
  } finally {
    for (const id of [op.id, `${op.id}-2`]) { try { service.deleteOperation(id); } catch { /* gone */ } }
    service.deleteAgent(mine.name);
  }
});

test('operations: a line of agents; arrows pass outputs, the rest goes to the initial form; saved in the library', () => {
  const keys = service.operationAgents().map((a) => a.key);
  assert.ok(keys.includes('library:story-reviewer') && keys.includes('library:test-designer'));
  assert.ok(!keys.includes('library:automation-engineer'), 'agents not usable yet are left out');

  const ra = 'library:story-reviewer';
  const td = 'library:test-designer';
  const fa = 'library:failure-analyst';
  const base = { name: 'Revisão e testes', description: '', steps: [{ id: 's1', agent: ra, x: 20, y: 40 }, { id: 's2', agent: td, x: 300, y: 40.6 }] };
  const saved = service.saveOperation({ ...base, links: [{ from: 's1', to: 's2', gate: 'approval', map: { 'Business rules': 'review-matrix.json' } }] });
  assert.equal(saved.id, 'revisao-e-testes');
  assert.equal(saved.steps[1].y, 41, 'positions are whole pixels');
  assert.deepEqual(saved.check.order, ['s1', 's2']);
  assert.deepEqual(saved.check.initialInputs.map((i) => `${i.step}:${i.input}`), ['s1:User stories', 's2:User stories', 's2:Acceptance criteria']);
  assert.deepEqual(saved.check.approvals, ['s2']);
  assert.deepEqual(saved.check.errors, []);
  const file = join(root, 'workspace', 'library', 'operations', 'revisao-e-testes.json');
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).links[0].map['Business rules'], 'review-matrix.json');
  assert.equal(service.operations().length, 1);

  // Renamed: same id. A second one with the same name is refused; another name gets its own id.
  assert.equal(service.saveOperation({ ...saved, name: 'Revisão completa' }).id, 'revisao-e-testes');
  assert.throws(() => service.saveOperation({ ...base, name: 'revisão completa', links: [] }), /already an operation named/);
  assert.equal(service.saveOperation({ ...base, name: 'Outra', links: [] }).id, 'outra');

  // Lanes: coloured bands of the board, kept as drawn (width within limits); a bad colour is refused.
  const lanes = [{ id: 'l1', name: 'Análise', color: '#7FB2E5', width: 90 }, { id: 'l2', name: 'Testes', color: '#8fbf7f', width: 320 }];
  assert.deepEqual(service.saveOperation({ ...base, id: 'outra', name: 'Outra', lanes, links: [] }).lanes,
    [{ id: 'l1', name: 'Análise', color: '#7fb2e5', width: 160 }, { id: 'l2', name: 'Testes', color: '#8fbf7f', width: 320 }]);
  assert.throws(() => service.saveOperation({ ...base, id: 'outra', name: 'Outra', lanes: [{ id: 'l1', name: 'X', color: 'red', width: 200 }], links: [] }), /Invalid lane "X"/);

  const fill = (m: { text: string; params: Record<string, string> }) => m.text.replace(/\{(\w+)\}/g, (_, k: string) => m.params[k]);
  const check = (links: unknown[], steps = base.steps) => {
    const c = service.checkOperation({ ...base, steps, links });
    return { ...c, errors: c.errors.map(fill), warnings: c.warnings.map(fill) };
  };
  const three = [...base.steps, { id: 's3', agent: fa, x: 600, y: 40 }];
  assert.match(check([{ from: 's1', to: 's2', gate: 'auto', map: {} }, { from: 's1', to: 's3', gate: 'auto', map: {} }], three).errors.join(), /two steps/);
  assert.match(check([{ from: 's1', to: 's2', gate: 'auto', map: {} }, { from: 's2', to: 's1', gate: 'auto', map: {} }]).errors.join(), /loop/);
  assert.match(check([{ from: 's1', to: 's2', gate: 'auto', map: { 'User stories': 'made-up.md' } }]).errors.join(), /not an output of story-reviewer/);
  assert.match(check([{ from: 's1', to: 's2', gate: 'auto', map: { Nope: 'review-matrix.json' } }]).errors.join(), /not an input of test-designer/);
  assert.match(check([{ from: 's1', to: 's2', gate: 'later', map: {} }]).errors.join(), /unknown kind/);
  assert.match(check([], [{ id: 's1', agent: 'library:gone', x: 0, y: 0 }]).errors.join(), /not available/);
  assert.match(check([]).warnings.join(), /not linked to the others: test-designer/);
  // The failure analyst delivers no file: in the middle, the next step would receive nothing.
  const middle = check([{ from: 's3', to: 's1', gate: 'auto', map: {} }, { from: 's1', to: 's2', gate: 'auto', map: {} }], three);
  assert.deepEqual(middle.order, ['s3', 's1', 's2']);
  assert.match(middle.warnings.join(), /failure-analyst delivers no files/);
  assert.deepEqual(middle.approvals, [], 'auto arrows and no MCP that executes: nothing waits');
  assert.throws(() => service.saveOperation({ ...base, name: 'Loop', links: [{ from: 's1', to: 's2', gate: 'auto', map: {} }, { from: 's2', to: 's1', gate: 'auto', map: {} }] }), /Not saved: .*loop/);
  assert.throws(() => service.saveOperation({ ...base, name: '  ', links: [] }), /Give the operation a name/);

  assert.equal(service.deleteOperation('outra'), true);
  assert.equal(service.deleteOperation('revisao-e-testes'), true);
  assert.deepEqual(service.operations(), []);
  assert.throws(() => service.deleteOperation('../x'), /Unknown operation/);
});

// docs/operation-recipes.md: the recipes are built from the built-in agents' contracts; drawn as documented, the board has no error.
test('operation recipe Pente-fino: the round reviewer and Wiggins chain with no error, asking only the MF at the start', () => {
  const fill = (m: { text: string; params: Record<string, string> }) => m.text.replace(/\{(\w+)\}/g, (_, k: string) => m.params[k]);
  const op = {
    schemaVersion: 1, id: 'pente-fino', name: 'Pente-fino', description: 'MF review with the team', start: 's1', maxRounds: 4, lanes: [],
    steps: [
      { id: 's1', agent: 'library:irene', x: 40, y: 40 },
      { id: 's2', agent: 'library:wiggins', x: 340, y: 40 },
      { id: 's3', agent: 'library:wiggins', x: 340, y: 200 },
    ],
    links: [
      { from: 's1', to: 's2', gate: 'approval', map: { 'Publication to make': 'publication-*.md' }, when: 'matrix-ready' },
      { from: 's1', to: 's2', gate: 'approval', map: { 'Publication to make': 'publication-*.md' }, when: 'pending' },
      { from: 's2', to: 's1', gate: 'approval', map: {}, when: 'published' },
      { from: 's1', to: 's3', gate: 'approval', map: { 'Publication to make': 'publication-*.md' }, when: 'report-ready' },
    ],
  };
  const c = service.checkOperation(op);
  assert.deepEqual(c.errors.map(fill), []);
  assert.deepEqual(c.initialInputs.map((i) => i.input), ['MF number or URL']);
});

test('operations in a project: linked, started with the initial form, run step by step through files', async () => {
  const { validateSchema } = await import('../scripts/lib/schema.mjs');
  const runSchema = JSON.parse(readFileSync(join(ROOT, 'schemas', 'execution-state.schema.json'), 'utf8'));
  const started: { tool: string; prompt: string }[] = [];
  const svc = createService(root, {
    ...noLaunch,
    launch: (tool, prompt) => { started.push({ tool, prompt }); return { opened: true, message: '', terminal: { id: `t${started.length}`, title: tool } }; },
    detectTools: () => ({ claude: true, codex: true, 'cursor-agent': false, gemini: false, antigravity: false }) as never,
  });
  const op = svc.saveOperation({
    name: 'Fluxo QA', description: '', lanes: [{ id: 'l1', name: 'Análise', color: '#7fb2e5', width: 300 }],
    steps: [{ id: 's1', agent: 'library:story-reviewer', x: 20, y: 60 }, { id: 's2', agent: 'library:test-designer', x: 320, y: 60 }],
    links: [{ from: 's1', to: 's2', gate: 'approval', map: { 'Business rules': 'review-matrix.json' } }],
  });
  assert.throws(() => svc.operationPlan('acme', 'made-up'), /Unknown operation/);
  assert.equal(svc.operationPlan('acme', op.id).operation.id, op.id);
  assert.deepEqual(svc.setProjectOperations('acme', [op.id, 'made-up']), [op.id]);
  assert.deepEqual(svc.projectOperations('acme').map((o) => o.id), [op.id]);
  const plan = svc.operationPlan('acme', op.id);
  assert.deepEqual(plan.steps.map((s) => s.agent), ['story-reviewer', 'test-designer']);
  assert.ok('claude' in plan.mcpsByTool && Array.isArray(plan.mcpsByTool.antigravity));

  assert.throws(() => svc.startOperation('acme', op.id, { tools: { s1: 'claude' } }), /Choose an AI tool for every step/);
  assert.throws(() => svc.startOperation('acme', op.id, { tools: { s1: 'claude', s2: 'gemini' } }), /not installed/);
  assert.throws(() => svc.startOperation('acme', op.id, { tools: { s1: 'claude', s2: 'codex' }, answers: [{ step: 's1', input: 'User stories', files: ['inbox/nope.md'] }] }), /Not in the project inbox/);
  const run = svc.startOperation('acme', op.id, {
    tools: { s1: 'claude', s2: 'codex' }, context: 'Revisar o login', background: 'Cliente ACME, 3 semanas de desenvolvimento',
    answers: [{ step: 's1', input: 'User stories', text: 'US-1 login', files: ['inbox/us-1.md'] }, { step: 'x', input: 'ignored', text: 'x', files: [] }],
  });
  const dir = join(root, 'workspace', 'projects', 'acme', 'runs', run.id);
  assert.match(run.id, /^\d{8}-\d{4}-op-fluxo-qa$/);
  assert.deepEqual(run.steps.map((s) => [s.id, s.ai, s.lane]), [['s1', 'claude', 'Análise'], ['s2', 'codex', '']]);
  assert.deepEqual(run.visits.map((v) => [v.slot, v.status]), [['s1', 'ready']]);
  const request = readFileSync(join(dir, 'inputs', 'request.md'), 'utf8');
  assert.match(request, /Revisar o login/);
  assert.match(request, /### User stories\n\nUS-1 login\n\n- File: `workspace\/projects\/acme\/inbox\/us-1\.md`/);
  assert.doesNotMatch(request, /ignored/);
  assert.match(request, /## Background for the agents\n\nTo understand the request only: never put it in a deliverable\.\n\nCliente ACME, 3 semanas de desenvolvimento/);
  // A correction said in the operation's conversation, taught to the step's agent in this project, with where it came from.
  svc.teach('agent', 'test-designer', 'Sempre incluir o caso de senha expirada', 'acme', 'Fluxo QA · s2');
  const taught = readFileSync(join(root, 'workspace', 'projects', 'acme', 'learnings.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { name: string; source: string; scope: string }).at(-1);
  assert.deepEqual([taught?.name, taught?.source, taught?.scope], ['test-designer', 'Fluxo QA · s2', 'project']);

  // Step 1: started by the app, done when its handoff and every declared output are there.
  assert.deepEqual(svc.advanceOperations('acme'), [{ run: run.id, step: 's1' }]);
  const first = svc.startOperationStep('acme', run.id, 's1', 'Portuguese (pt-BR)');
  assert.equal(started[0].tool, 'claude');
  assert.match(first.prompt, /Act as the story-reviewer agent: read workspace\/library\/agents\/quality\/story-reviewer\.md/);
  assert.match(first.prompt, /multi-agent operation "Fluxo QA"/);
  assert.match(first.prompt, new RegExp(`write workspace/projects/acme/runs/${run.id}/handoff/s1\\.md`));
  assert.match(first.prompt, new RegExp(`write the question in workspace/projects/acme/runs/${run.id}/waiting/s1\\.md`));
  assert.doesNotMatch(first.prompt, /outcome:/, 'no results declared: no outcome asked');
  assert.throws(() => svc.startOperationStep('acme', run.id, 's1', 'English'), /cannot start now/, 'never twice');
  assert.equal(svc.operationRun('acme', run.id).visits[0].terminal, 't1');

  // The agent stops to ask something: the run waits for the user, with the question.
  writeFileSync(join(dir, 'waiting', 's1.md'), 'Qual ambiente devo considerar?');
  svc.advanceOperations('acme');
  let state = svc.operationRun('acme', run.id);
  assert.equal(state.status, 'awaiting-input');
  assert.equal(state.visits[0].question, 'Qual ambiente devo considerar?');
  assert.deepEqual(state.pending.map((p) => p.description), ['Qual ambiente devo considerar?']);
  rmSync(join(dir, 'waiting', 's1.md'));
  svc.advanceOperations('acme');
  assert.equal(svc.operationRun('acme', run.id).status, 'in-progress', 'answered: back to work');

  mkdirSync(join(dir, 'outputs', 's1'), { recursive: true });
  writeFileSync(join(dir, 'outputs', 's1', 'review-matrix.json'), '{}');
  writeFileSync(join(dir, 'outputs', 's1', 'Matriz.xlsx'), 'x');
  writeFileSync(join(dir, 'handoff', 's1.md'), 'Revisei.');
  assert.deepEqual(svc.advanceOperations('acme'), []);
  assert.deepEqual(svc.operationRun('acme', run.id).visits[0].missing, ['*.pdf']);
  writeFileSync(join(dir, 'outputs', 's1', 'Relatório.pdf'), 'x');
  assert.deepEqual(svc.advanceOperations('acme'), [], 'an approval arrow: nothing starts on its own');
  state = svc.operationRun('acme', run.id);
  assert.equal(state.status, 'awaiting-approval');
  assert.deepEqual(state.visits.map((v) => [v.slot, v.status]), [['s1', 'done'], ['s2', 'awaiting-approval']]);
  assert.ok(!svc.openRuns('acme').some((r) => r.id === run.id), 'not resumed as a single activity: Moki runs it');

  // Paused: approving does not start it; resuming does.
  assert.equal(svc.pauseOperation('acme', run.id, true).status, 'paused');
  assert.equal(svc.approveOperationStep('acme', run.id), 's2');
  assert.deepEqual(svc.advanceOperations('acme'), []);
  svc.pauseOperation('acme', run.id, false);
  assert.deepEqual(svc.advanceOperations('acme'), [{ run: run.id, step: 's2' }]);
  const second = svc.startOperationStep('acme', run.id, 's2', 'English');
  assert.equal(started[1].tool, 'codex');
  assert.match(second.prompt, new RegExp(`delivered its files in workspace/projects/acme/runs/${run.id}/outputs/s1/`));
  assert.match(second.prompt, /"Business rules" is review-matrix\.json/);
  assert.match(second.prompt, /answered in the request: "User stories", "Acceptance criteria"/);

  mkdirSync(join(dir, 'outputs', 's2', 'export'), { recursive: true });
  for (const f of ['mapping.md', 'test-cases.json', 'export/Casos.xlsx']) writeFileSync(join(dir, 'outputs', 's2', f), 'x');
  writeFileSync(join(dir, 'handoff', 's2.md'), 'Casos prontos.');
  svc.advanceOperations('acme');
  state = svc.operationRun('acme', run.id);
  assert.equal(state.status, 'completed');
  assert.ok(state.artifacts.includes(`workspace/projects/acme/runs/${run.id}/outputs/s2/export/Casos.xlsx`));
  assert.deepEqual(state.approvals.map((a) => [a.step, a.decision]), [['s2', 'approved']]);
  assert.deepEqual(validateSchema(runSchema, JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8'))), [], 'a valid run for the framework');
  assert.match(readFileSync(join(root, 'workspace', 'projects', 'acme', 'activity-log.md'), 'utf8'), new RegExp(`operation: Fluxo QA \\| ${run.id}`));

  const other = svc.startOperation('acme', op.id, { tools: { s1: 'claude', s2: 'claude' } });
  assert.equal(svc.cancelOperation('acme', other.id).status, 'cancelled');
  assert.deepEqual(svc.advanceOperations('acme'), []);
  assert.throws(() => svc.pauseOperation('acme', other.id, true), /has ended/);
  assert.deepEqual(svc.operationRuns('acme').map((r) => r.status).sort(), ['cancelled', 'completed']);

  svc.setProjectOperations('acme', []);
  svc.deleteOperation(op.id);
  rmSync(join(root, 'workspace', 'projects', 'acme', 'runs', run.id), { recursive: true });
  rmSync(join(root, 'workspace', 'projects', 'acme', 'runs', other.id), { recursive: true });
});

test('operations branch on the result of an agent, loop back up to a limit, and ask the user when nothing fits', () => {
  const svc = createService(root, {
    ...noLaunch,
    launch: () => ({ opened: true, message: '' }),
    detectTools: () => ({ claude: true }) as never,
  });
  // A reviewer that ends "approved" or "rejected", and a fixer: rejected → fix → review again; approved → test design.
  const reviewer = service.duplicateAgent('irene');
  service.saveAgentContract(reviewer.name, { inputs: ['User stories'], outputs: ['review.md'], outcomes: ['approved', 'rejected'], mcps: [], ai: '' });
  const fixer = service.duplicateAgent('irene');
  service.saveAgentContract(fixer.name, { inputs: [], outputs: ['fixed.md'], mcps: [], ai: '' });
  const r = `library:${reviewer.name}`;
  const base = {
    name: 'Revisa até aprovar', description: '', lanes: [],
    steps: [{ id: 's1', agent: r, x: 0, y: 0 }, { id: 's2', agent: `library:${fixer.name}`, x: 300, y: 200 }, { id: 's3', agent: 'library:test-designer', x: 600, y: 0 }],
  };
  const links = [
    { from: 's1', to: 's3', gate: 'auto', map: {}, when: 'approved' },
    { from: 's1', to: 's2', gate: 'auto', map: {}, when: 'rejected' },
    { from: 's2', to: 's1', gate: 'auto', map: {} },
  ];
  const fill = (m: { text: string; params: Record<string, string> }) => m.text.replace(/\{(\w+)\}/g, (_, k: string) => m.params[k]);
  const check = (l: unknown[], extra = {}) => { const c = svc.checkOperation({ ...base, links: l, ...extra }); return { ...c, errors: c.errors.map(fill), warnings: c.warnings.map(fill) }; };
  const ok = check(links);
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.order, ['s1', 's3', 's2']);
  assert.equal(ok.start, 's1', 'the step no arrow leads to... or the one chosen');
  assert.match(check([links[0]]).warnings.join(), /If [\w-]+ ends with "rejected", the operation ends there/);
  assert.match(check([...links, { from: 's1', to: 's2', gate: 'auto', map: {}, when: 'approved' }]).errors.join(), /two arrows for the result "approved"/);
  assert.match(check([{ ...links[0], when: 'maybe' }, links[1], links[2]]).errors.join(), /"maybe" is not a result of/);
  assert.match(check([{ from: 's1', to: 's2', gate: 'auto', map: {} }, { from: 's1', to: 's3', gate: 'auto', map: {} }]).errors.join(), /without a result to choose between them/);
  assert.match(check([{ from: 's2', to: 's1', gate: 'auto', map: {} }, { from: 's1', to: 's2', gate: 'auto', map: {} }]).errors.join(), /loop with no result to leave it/);
  assert.match(check(links, { maxRounds: 0 }).errors.join(), /from 1 to 10 times/);

  const op = svc.saveOperation({ ...base, links, maxRounds: 2 });
  svc.setProjectOperations('acme', [op.id]);
  const run = svc.startOperation('acme', op.id, { tools: { s1: 'claude', s2: 'claude', s3: 'claude' } });
  const dir = join(root, 'workspace', 'projects', 'acme', 'runs', run.id);
  const finish = (slot: string, file: string, handoff: string) => {
    mkdirSync(join(dir, 'outputs', slot), { recursive: true });
    writeFileSync(join(dir, 'outputs', slot, file), 'x');
    writeFileSync(join(dir, 'handoff', `${slot}.md`), handoff);
    return svc.advanceOperations('acme');
  };
  const slots = () => svc.operationRun('acme', run.id).visits.map((v) => `${v.slot}:${v.status}${v.outcome ? `:${v.outcome}` : ''}`);

  const prompt = svc.startOperationStep('acme', run.id, 's1', 'English').prompt;
  assert.match(prompt, /first line must be "outcome: <result>", the result being exactly one of: approved, rejected/);
  assert.deepEqual(finish('s1', 'review.md', 'outcome: rejected\nFaltam regras.'), [{ run: run.id, step: 's2' }]);
  svc.startOperationStep('acme', run.id, 's2', 'English');
  assert.deepEqual(finish('s2', 'fixed.md', 'Ajustei.'), [{ run: run.id, step: 's1-2' }], 'back to the review: its second time');
  const again = svc.startOperationStep('acme', run.id, 's1-2', 'English').prompt;
  assert.match(again, /this step runs again: time 2/);
  assert.match(again, new RegExp(`Your earlier work in this run: workspace/projects/acme/runs/${run.id}/outputs/s1/`));
  assert.match(again, new RegExp(`delivered its files in workspace/projects/acme/runs/${run.id}/outputs/s2/`));

  // Rejected again: the fixer would run a second time (maxRounds 2 allows it), then the review a third time (no: the limit).
  finish('s1-2', 'review.md', '**Outcome:** Rejected');
  svc.startOperationStep('acme', run.id, 's2-2', 'English');
  assert.deepEqual(finish('s2-2', 'fixed.md', 'Ajustei de novo.'), []);
  let state = svc.operationRun('acme', run.id);
  assert.equal(state.status, 'awaiting-input');
  assert.equal(state.decision?.kind, 'limit');
  assert.deepEqual(slots(), ['s1:done:rejected', 's2:done', 's1-2:done:rejected', 's2-2:done']);
  svc.chooseOperationPath('acme', run.id, 's1');
  svc.startOperationStep('acme', run.id, 's1-3', 'English');

  // No valid result: the user picks the path.
  finish('s1-3', 'review.md', 'Acho que está bom.');
  state = svc.operationRun('acme', run.id);
  assert.equal(state.decision?.kind, 'path');
  assert.deepEqual(state.decision?.options.map((o) => `${o.to}:${o.when}`), ['s3:approved', 's2:rejected']);
  assert.throws(() => svc.chooseOperationPath('acme', run.id, 's9'), /Choose one of the steps offered/);
  svc.chooseOperationPath('acme', run.id, 's3');
  assert.deepEqual(svc.advanceOperations('acme'), [{ run: run.id, step: 's3' }]);
  svc.startOperationStep('acme', run.id, 's3', 'English');
  for (const f of ['mapping.md', 'test-cases.json']) { mkdirSync(join(dir, 'outputs', 's3'), { recursive: true }); writeFileSync(join(dir, 'outputs', 's3', f), 'x'); }
  finish('s3', 'casos.xlsx', 'Feito.');
  state = svc.operationRun('acme', run.id);
  assert.equal(state.status, 'completed');
  assert.deepEqual(state.approvals.map((a) => a.notes), [`went on to ${reviewer.name}`, 'went on to test-designer']);

  // A result with no arrow ends the operation there.
  const short = svc.saveOperation({ ...base, name: 'Só revisa', links: [links[0]] });
  svc.setProjectOperations('acme', [op.id, short.id]);
  const run2 = svc.startOperation('acme', short.id, { tools: { s1: 'claude', s3: 'claude' } });
  const dir2 = join(root, 'workspace', 'projects', 'acme', 'runs', run2.id);
  svc.startOperationStep('acme', run2.id, 's1', 'English');
  mkdirSync(join(dir2, 'outputs', 's1'), { recursive: true });
  writeFileSync(join(dir2, 'outputs', 's1', 'review.md'), 'x');
  writeFileSync(join(dir2, 'handoff', 's1.md'), 'outcome: rejected');
  svc.advanceOperations('acme');
  assert.equal(svc.operationRun('acme', run2.id).status, 'completed');

  svc.setProjectOperations('acme', []);
  for (const o of [op.id, short.id]) svc.deleteOperation(o);
  for (const d of [dir, dir2]) rmSync(d, { recursive: true });
  for (const a of [reviewer.name, fixer.name]) service.deleteAgent(a);
});

test('operations: a step whose terminal closes fails until tried again, a rejected step goes back with the reasons, cancelling closes the terminal', async () => {
  const { validateSchema } = await import('../scripts/lib/schema.mjs');
  const runSchema = JSON.parse(readFileSync(join(ROOT, 'schemas', 'execution-state.schema.json'), 'utf8'));
  let n = 0;
  const killed: string[] = [];
  const svc = createService(root, {
    ...noLaunch,
    launch: () => ({ opened: true, message: '', terminal: { id: `t${++n}`, title: 'claude' } }),
    detectTools: () => ({ claude: true }) as never,
    killTerminal: (id) => { killed.push(id); },
  });
  const base = {
    description: '', lanes: [{ id: 'l1', name: 'Análise', color: '#7fb2e5', width: 300 }],
    steps: [{ id: 's1', agent: 'library:story-reviewer', x: 20, y: 60 }, { id: 's2', agent: 'library:test-designer', x: 320, y: 60 }],
    links: [{ from: 's1', to: 's2', gate: 'approval', map: {} }],
  };
  const op = svc.saveOperation({ ...base, name: 'Revisa e testa' });
  const tight = svc.saveOperation({ ...base, name: 'Uma volta só', maxRounds: 1 });
  svc.setProjectOperations('acme', [op.id, tight.id]);
  const tools = { tools: { s1: 'claude', s2: 'claude' } };
  const deliver = (dir: string, slot: string) => {
    mkdirSync(join(dir, 'outputs', slot), { recursive: true });
    for (const f of ['review-matrix.json', 'Matriz.xlsx', 'Relatório.pdf']) writeFileSync(join(dir, 'outputs', slot, f), 'x');
    writeFileSync(join(dir, 'handoff', `${slot}.md`), 'Revisei.');
  };

  const run = svc.startOperation('acme', op.id, tools);
  const dir = join(root, 'workspace', 'projects', 'acme', 'runs', run.id);
  assert.deepEqual(run.steps.map((s) => [s.x, s.y]), [[20, 60], [320, 60]], 'the board as it was when the run started');
  assert.deepEqual(run.lanes?.map((l) => l.name), ['Análise']);

  // Its terminal closes before the summary: the step failed, the run is blocked, nothing starts until it is tried again.
  svc.startOperationStep('acme', run.id, 's1', 'English');
  assert.equal(svc.operationStepExited('acme', 't9'), false, 'a terminal of no step');
  // It ends while another workspace is open: its own operation learns it, and the open workspace stays open.
  const away = svc.createWorkspace('Outro lugar');
  assert.equal(svc.operationStepExited('acme', 't1', join(root, 'workspace')), true);
  assert.equal(svc.workspaces().active, away.id);
  svc.selectWorkspace('default');
  svc.forgetWorkspace(away.id);
  rmSync(away.path, { recursive: true, force: true });
  let state = svc.operationRun('acme', run.id);
  assert.equal(state.status, 'blocked');
  assert.equal(state.visits[0].status, 'failed');
  assert.match(state.visits[0].error ?? '', /terminal closed before it wrote its summary/);
  assert.deepEqual(svc.advanceOperations('acme'), []);
  assert.throws(() => svc.startOperationStep('acme', run.id, 's1', 'English'), /cannot start now/);
  assert.throws(() => svc.approveOperationStep('acme', run.id), /Nothing is waiting/);
  assert.equal(svc.retryOperationStep('acme', run.id), 's1');
  assert.throws(() => svc.retryOperationStep('acme', run.id), /Nothing failed/);
  assert.deepEqual(svc.advanceOperations('acme'), [{ run: run.id, step: 's1' }]);
  svc.startOperationStep('acme', run.id, 's1', 'English');
  assert.equal(svc.operationRun('acme', run.id).visits[0].attempts, 1);

  // Its terminal closes after it delivered everything: done, and the run moves on.
  deliver(dir, 's1');
  assert.equal(svc.operationStepExited('acme', 't2'), true);
  state = svc.operationRun('acme', run.id);
  assert.equal(state.status, 'awaiting-approval');
  assert.equal(state.canRedo, true);

  // Your comments on what it delivered: counted while it waits for approval, and sent back with what you wrote.
  writeFileSync(join(dir, 'outputs', 's1', 'notes.md'), '# Notas\n\nO <!--c:k1-->login<!--/c:k1--> aceita tudo.\n\n<!-- moki-comments\n[{"id":"k1","author":"ana","at":"2026-12-01T10:00:00.000Z","text":"Qual a regra?","replies":[]}]\n-->\n');
  assert.deepEqual((await svc.operationReviewComments('acme', run.id)).map((c) => [c.quote, c.text]), [['login', 'Qual a regra?']]);
  // Rejected and sent back: the step before runs again with the reasons; the rejected visit stays, cancelled.
  await svc.rejectWithComments('acme', run.id, 'Falta a regra de senha.');
  state = svc.operationRun('acme', run.id);
  assert.deepEqual(state.visits.map((v) => `${v.slot}:${v.status}`), ['s1:done', 's2:cancelled', 's1-2:ready']);
  assert.match(state.visits[2].notes ?? '', new RegExp(`^Falta a regra de senha\\. Fix the 1 comment\\(s\\).*review-s1\\.md.*\\(attached files: workspace/projects/acme/runs/${run.id}/inputs/review-s1\\.md\\)$`));
  assert.match(readFileSync(join(dir, 'inputs', 'review-s1.md'), 'utf8'), /- notes\.md "login": Qual a regra\?/);
  assert.deepEqual(state.approvals.map((a) => [a.step, a.decision]), [['s2', 'rejected']]);
  assert.deepEqual(svc.advanceOperations('acme'), [{ run: run.id, step: 's1-2' }]);
  const again = svc.startOperationStep('acme', run.id, 's1-2', 'English').prompt;
  assert.match(again, /The user rejected what came after your earlier work and asked: Falta a regra de senha\./);
  assert.match(again, new RegExp(`Your earlier work in this run: workspace/projects/acme/runs/${run.id}/outputs/s1/`));
  assert.doesNotMatch(again, /The step before/, 'it reads what it read the first time');

  // Rejected again, without sending back: the operation ends, cancelled.
  deliver(dir, 's1-2');
  svc.advanceOperations('acme');
  const ended = svc.rejectOperationStep('acme', run.id, '', false);
  assert.equal(ended.status, 'cancelled');
  assert.equal(ended.ended, true);
  assert.deepEqual(validateSchema(runSchema, JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8'))), [], 'still a valid run for the framework');
  const events = svc.operationRun('acme', run.id).events ?? [];
  for (const e of ['s1 failed', 's1 tried again', 's2 rejected: s1-2 runs again', 's2-2 rejected: ended']) assert.ok(events.some((x) => x.includes(e)), e);

  // At the limit of rounds, rejecting can only end the operation.
  const short = svc.startOperation('acme', tight.id, tools);
  const shortDir = join(root, 'workspace', 'projects', 'acme', 'runs', short.id);
  svc.startOperationStep('acme', short.id, 's1', 'English');
  deliver(shortDir, 's1');
  svc.advanceOperations('acme');
  assert.equal(svc.operationRun('acme', short.id).canRedo, false);
  assert.throws(() => svc.rejectOperationStep('acme', short.id, 'x', true), /already ran as many times/);

  // Cancelling closes the terminal of the step that runs.
  const other = svc.startOperation('acme', op.id, tools);
  svc.startOperationStep('acme', other.id, 's1', 'English');
  assert.equal(svc.cancelOperation('acme', other.id).status, 'cancelled');
  assert.deepEqual(killed, [`t${n}`]);
  assert.equal(svc.operationRun('acme', other.id).visits[0].status, 'cancelled');
  assert.equal(svc.operationStepExited('acme', `t${n}`), false, 'a cancelled run is left as it is');

  svc.setProjectOperations('acme', []);
  for (const o of [op.id, tight.id]) svc.deleteOperation(o);
  for (const id of [run.id, short.id, other.id]) rmSync(join(root, 'workspace', 'projects', 'acme', 'runs', id), { recursive: true });
});

test('operations: the question of a step is answered from Moki, in its terminal or by reopening it when its terminal is gone', () => {
  let n = 0;
  const alive = new Set<string>();
  const typed: [string, string][] = [];
  const killed: string[] = [];
  const svc = createService(root, {
    ...noLaunch,
    launch: () => { const id = `t${++n}`; alive.add(id); return { opened: true, message: '', terminal: { id, title: 'claude' } }; },
    detectTools: () => ({ claude: true }) as never,
    terminalAlive: (id) => alive.has(id),
    writeTerminal: (id, data) => { typed.push([id, data]); },
    killTerminal: (id) => { killed.push(id); alive.delete(id); },
  });
  const op = svc.saveOperation({
    name: 'Pergunta e responde', description: '', lanes: [],
    steps: [{ id: 's1', agent: 'library:story-reviewer', x: 20, y: 60 }, { id: 's2', agent: 'library:test-designer', x: 320, y: 60 }],
    links: [{ from: 's1', to: 's2', gate: 'approval', map: {} }],
  });
  svc.setProjectOperations('acme', [op.id]);
  const run = svc.startOperation('acme', op.id, { tools: { s1: 'claude', s2: 'claude' } });
  const dir = join(root, 'workspace', 'projects', 'acme', 'runs', run.id);
  assert.throws(() => svc.answerOperationStep('acme', run.id, 'x'), /No step is waiting for an answer/);

  // Its terminal is open: the answer is typed there, on one line, and the run goes on as before.
  svc.startOperationStep('acme', run.id, 's1', 'English');
  writeFileSync(join(dir, 'waiting', 's1.md'), 'Qual ambiente\ndevo considerar?');
  svc.advanceOperations('acme');
  assert.equal(svc.operationRun('acme', run.id).visits[0].live, true);
  assert.throws(() => svc.answerOperationStep('acme', run.id, '  '), /Write your answer/);
  assert.deepEqual(svc.answerOperationStep('acme', run.id, 'Homologação,\nnão produção'), { sent: 'terminal' });
  assert.deepEqual(typed, [['t1', 'Homologação, não produção\r']]);
  assert.equal(svc.operationRun('acme', run.id).visits[0].status, 'running');

  // Moki restarted: its terminal is gone. Answering reopens the step in a new terminal, with the question and the answer.
  alive.clear();
  assert.equal(svc.operationRun('acme', run.id).visits[0].live, false);
  assert.deepEqual(svc.answerOperationStep('acme', run.id, 'Produção'), { sent: 'reopened' });
  let v = svc.operationRun('acme', run.id).visits[0];
  assert.equal(v.status, 'ready');
  assert.deepEqual(v.resume, { question: 'Qual ambiente devo considerar?', answer: 'Produção' });
  assert.ok(!existsSync(join(dir, 'waiting', 's1.md')), 'the old question is answered');
  assert.equal(typed.length, 1, 'nothing typed into a terminal that is gone');
  assert.deepEqual(svc.advanceOperations('acme'), [{ run: run.id, step: 's1' }]);
  const prompt = svc.startOperationStep('acme', run.id, 's1', 'English').prompt;
  assert.match(prompt, /You were waiting for the user: Qual ambiente devo considerar\? The user's answer: Produção/);
  assert.match(prompt, new RegExp(`Continue from what you already delivered in workspace/projects/acme/runs/${run.id}/outputs/s1/`));

  // Reopening a step whose terminal is still open closes that one first.
  assert.equal(svc.reopenOperationStep('acme', run.id), 's1');
  assert.deepEqual(killed, ['t2']);
  v = svc.operationRun('acme', run.id).visits[0];
  assert.equal(v.status, 'ready');
  assert.equal(v.attempts, 2);
  assert.ok((svc.operationRun('acme', run.id).events ?? []).some((e) => e.includes('s1 reopened with your answer')));

  svc.setProjectOperations('acme', []);
  svc.deleteOperation(op.id);
  rmSync(dir, { recursive: true });
});

test('operations: a step whose AI tool cannot open fails once (no retry loop) and is tried again with another AI', () => {
  const installed = { claude: true, codex: false };
  const svc = createService(root, {
    ...noLaunch,
    // As the launcher does when the command is missing.
    launch: (tool) => (tool === 'codex' ? { opened: false, message: 'OpenAI Codex CLI is not installed on this computer (command "codex" not found).' } : { opened: true, message: '' }),
    detectTools: () => installed as never,
  });
  const op = svc.saveOperation({
    name: 'Sem codex', description: '', lanes: [],
    steps: [{ id: 's1', agent: 'library:story-reviewer', x: 20, y: 60 }, { id: 's2', agent: 'library:test-designer', x: 320, y: 60 }],
    links: [{ from: 's1', to: 's2', gate: 'approval', map: {} }],
  });
  svc.setProjectOperations('acme', [op.id]);
  installed.codex = true; // installed when the run started, gone since
  const run = svc.startOperation('acme', op.id, { tools: { s1: 'codex', s2: 'claude' } });
  installed.codex = false;
  const dir = join(root, 'workspace', 'projects', 'acme', 'runs', run.id);

  assert.equal(svc.startOperationStep('acme', run.id, 's1', 'English').opened, false);
  let state = svc.operationRun('acme', run.id);
  assert.equal(state.visits[0].status, 'failed');
  assert.match(state.visits[0].error ?? '', /Codex CLI is not installed/);
  assert.equal(state.status, 'blocked');
  assert.deepEqual(svc.advanceOperations('acme'), [], 'a step that could not open is not started again by itself');

  assert.throws(() => svc.retryOperationStep('acme', run.id, 'codex'), /not installed on this computer/);
  assert.throws(() => svc.retryOperationStep('acme', run.id, 'made-up'), /Choose an AI tool/);
  assert.equal(svc.retryOperationStep('acme', run.id, 'claude'), 's1');
  state = svc.operationRun('acme', run.id);
  assert.equal(state.steps.find((s) => s.id === 's1')?.ai, 'claude', 'from now on in this run');
  assert.deepEqual(svc.advanceOperations('acme'), [{ run: run.id, step: 's1' }]);
  assert.equal(svc.startOperationStep('acme', run.id, 's1', 'English').opened, true);
  assert.equal(svc.operationRun('acme', run.id).visits[0].status, 'running');

  svc.setProjectOperations('acme', []);
  svc.deleteOperation(op.id);
  rmSync(dir, { recursive: true });
});

test('operations: the first time, an example in the app language; deleted, it does not come back', () => {
  const dir = join(root, 'workspace', 'library', 'operations');
  rmSync(dir, { recursive: true, force: true });
  const [example] = service.operations('pt-BR');
  assert.equal(example.name, 'Exemplo: da história às evidências');
  assert.deepEqual(example.lanes.map((l) => l.name), ['Análise', 'Testes', 'Evidências']);
  assert.deepEqual(example.check.order.map((id) => example.steps.find((s) => s.id === id)?.agent), ['library:irene', 'library:test-designer', 'library:evidence-builder']);
  assert.deepEqual([example.check.errors, example.check.warnings], [[], []], 'a clean example');
  assert.deepEqual(example.check.approvals, ['s2', 's3']);
  service.deleteOperation(example.id);
  assert.deepEqual(service.operations('pt-BR'), []);
  rmSync(dir, { recursive: true, force: true });
  assert.equal(service.operations('en')[0].name, 'Example: from the story to the evidence');
  rmSync(dir, { recursive: true, force: true });
});

const noLaunch = { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {} };

test('operations run without the window: steps start out of sight, their terminal closes when done; roles name the steps; a stopped step is accepted, the operation ended with its final deliverable', () => {
  let n = 0;
  const alive = new Set<string>();
  const killed: string[] = [];
  const shown: string[] = [];
  const prompts: string[] = [];
  const svc = createService(root, {
    ...noLaunch,
    launch: (_tool, prompt) => { prompts.push(prompt); return { opened: true, message: '', terminal: { id: `t${++n}`, title: 'claude' } }; },
    detectTools: () => ({ claude: true }) as never,
    startTerminal: (id) => { alive.add(id); shown.push(id); return ''; },
    terminalAlive: (id) => alive.has(id),
    killTerminal: (id) => { alive.delete(id); killed.push(id); },
  });
  const op = svc.saveOperation({
    name: 'Papéis', description: '', lanes: [{ id: 'l1', name: 'Revisão', color: '#7fb2e5', width: 300 }],
    steps: [{ id: 's1', agent: 'library:story-reviewer', x: 20, y: 60 }, { id: 's2', agent: 'library:test-designer', x: 320, y: 60, role: 'Desenhar os testes' }],
    links: [{ from: 's1', to: 's2', gate: 'auto', map: {} }],
  });
  assert.equal(svc.operations().find((o) => o.id === op.id)?.steps[1].role, 'Desenhar os testes', 'the role is saved');
  assert.throws(() => svc.saveOperation({ ...op, steps: op.steps.map((s) => ({ ...s, role: 'x'.repeat(60) })) }), /Keep step roles under 40 characters/);
  svc.setProjectOperations('acme', [op.id]);
  assert.deepEqual(svc.operationPlan('acme', op.id).steps.map((s) => s.role), ['Revisão', 'Desenhar os testes'], 'no role written: the lane under it');

  const run = svc.startOperation('acme', op.id, { tools: { s1: 'claude', s2: 'claude' }, answers: [{ step: 's1', input: 'User stories', text: 'US-1', files: [] }] });
  const dir = join(root, 'workspace', 'projects', 'acme', 'runs', run.id);
  assert.deepEqual(run.steps.map((s) => s.role), ['Revisão', 'Desenhar os testes']);
  assert.match(readFileSync(join(dir, 'inputs', 'request.md'), 'utf8'), /## For Revisão \(/);

  // The main process drives it: the first step starts in a terminal no tab shows.
  assert.deepEqual(svc.driveOperations('acme'), [{ run: run.id, step: 's1' }]);
  assert.deepEqual(shown, ['t1']);
  assert.equal(svc.operationRun('acme', run.id).visits[0].live, true);
  assert.ok(typeof svc.operationRun('acme', run.id).visits[0].activityAt === 'number');

  // Done: the next step starts on its own; the finished step's terminal closes a few seconds later, not at once.
  mkdirSync(join(dir, 'outputs', 's1'), { recursive: true });
  for (const f of ['review-matrix.json', 'Matriz.xlsx', 'Relatório.pdf']) writeFileSync(join(dir, 'outputs', 's1', f), 'x');
  writeFileSync(join(dir, 'handoff', 's1.md'), 'Revisei.');
  assert.deepEqual(svc.driveOperations('acme'), [{ run: run.id, step: 's2' }]);
  assert.equal(killed.length, 0, 'it may still be printing its last lines');
  const state = JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8'));
  state.visits[0].finishedAt = new Date(Date.now() - 60_000).toISOString();
  writeFileSync(join(dir, 'state.json'), JSON.stringify(state));
  svc.driveOperations('acme');
  assert.deepEqual(killed, ['t1']);
  const requestFile = /in the file (\S+) \(/.exec(prompts[1])?.[1] ?? '';
  assert.match(requestFile && existsSync(join(root, requestFile)) ? readFileSync(join(root, requestFile), 'utf8') : prompts[1], /Your role in this operation: Desenhar os testes\. Do that part only\./);

  // The second step stops with part of its work: accepted as it is, the operation ends (no arrow after it).
  mkdirSync(join(dir, 'outputs', 's2'), { recursive: true });
  writeFileSync(join(dir, 'outputs', 's2', 'mapping.md'), 'x');
  const accepted = svc.acceptOperationStep('acme', run.id);
  assert.deepEqual(killed, ['t1', 't2'], 'its terminal closes');
  assert.equal(accepted.visits[1].status, 'done');
  assert.ok(accepted.artifacts.includes(`workspace/projects/acme/runs/${run.id}/outputs/s2/mapping.md`));
  assert.equal(accepted.status, 'completed');
  assert.throws(() => svc.finishOperation('acme', run.id, ''), /has ended/);

  // Ended by the user, naming its final deliverable among the files it delivered.
  const other = svc.startOperation('acme', op.id, { tools: { s1: 'claude', s2: 'claude' } });
  const otherDir = join(root, 'workspace', 'projects', 'acme', 'runs', other.id);
  svc.driveOperations('acme');
  mkdirSync(join(otherDir, 'outputs', 's1'), { recursive: true });
  writeFileSync(join(otherDir, 'outputs', 's1', 'Matriz.xlsx'), 'x');
  const files = svc.operationRun('acme', other.id).files ?? [];
  assert.deepEqual(files, [{ slot: 's1', path: `runs/${other.id}/outputs/s1/Matriz.xlsx` }]);
  assert.throws(() => svc.finishOperation('acme', other.id, `runs/${other.id}/inputs/request.md`));
  const finished = svc.finishOperation('acme', other.id, files[0].path);
  assert.equal(finished.ended, true);
  assert.ok(killed.includes('t3'), 'the step under way stops');
  assert.deepEqual(svc.driveOperations('acme'), []);
});

test('an operation keeps its conversation: what happened, the agent question once, your answer, approvals and the end; an older run shows its log', () => {
  let n = 0;
  const alive = new Set<string>();
  const typed: string[] = [];
  const svc = createService(root, {
    ...noLaunch,
    launch: () => ({ opened: true, message: '', terminal: { id: `c${++n}`, title: 'claude' } }),
    detectTools: () => ({ claude: true }) as never,
    startTerminal: (id) => { alive.add(id); return ''; },
    terminalAlive: (id) => alive.has(id),
    killTerminal: (id) => { alive.delete(id); },
    writeTerminal: (_id, data) => { typed.push(data); },
  });
  const op = svc.saveOperation({
    name: 'Conversa', description: '', lanes: [{ id: 'l1', name: 'Revisão', color: '#7fb2e5', width: 300 }],
    steps: [{ id: 's1', agent: 'library:story-reviewer', x: 20, y: 60 }, { id: 's2', agent: 'library:test-designer', x: 320, y: 60 }],
    links: [{ from: 's1', to: 's2', gate: 'approval', map: {} }],
  });
  const run = svc.startOperation('acme', op.id, { tools: { s1: 'claude', s2: 'claude' } });
  const dir = join(root, 'workspace', 'projects', 'acme', 'runs', run.id);
  const kinds = () => (svc.operationRun('acme', run.id).chat ?? []).map((m) => m.kind);
  svc.driveOperations('acme');
  mkdirSync(join(dir, 'waiting'), { recursive: true });
  writeFileSync(join(dir, 'waiting', 's1.md'), 'Bloqueia depois de **3** tentativas?');
  svc.driveOperations('acme');
  svc.driveOperations('acme');
  assert.deepEqual(kinds(), ['started', 'question'], 'the question is said once');
  mkdirSync(join(root, 'workspace', 'projects', 'acme', 'temporary', 'attachments'), { recursive: true });
  writeFileSync(join(root, 'workspace', 'projects', 'acme', 'temporary', 'attachments', 'tela.png'), 'x');
  assert.throws(() => svc.answerOperationStep('acme', run.id, 'olha', ['../other/x.png']), /Attach files of this project/);
  assert.equal(svc.answerOperationStep('acme', run.id, 'Sim, bloqueia', ['temporary/attachments/tela.png']).sent, 'terminal');
  assert.deepEqual(typed, ['Sim, bloqueia (attached files: workspace/projects/acme/temporary/attachments/tela.png)\r'], 'the agent gets the paths');
  rmSync(join(dir, 'waiting', 's1.md'));
  mkdirSync(join(dir, 'outputs', 's1'), { recursive: true });
  for (const f of ['review-matrix.json', 'Matriz.xlsx', 'Relatório.pdf']) writeFileSync(join(dir, 'outputs', 's1', f), 'x');
  writeFileSync(join(dir, 'handoff', 's1.md'), 'Revisei.');
  svc.driveOperations('acme');
  svc.approveOperationStep('acme', run.id);
  svc.driveOperations('acme');
  const chat = svc.operationRun('acme', run.id).chat ?? [];
  assert.deepEqual(chat.map((m) => m.kind), ['started', 'question', 'answer', 'done', 'waiting', 'approved', 'started']);
  assert.equal(chat[1].text, 'Bloqueia depois de **3** tentativas?');
  assert.equal(chat[2].text, 'Sim, bloqueia');
  assert.deepEqual(chat[2].files, ['temporary/attachments/tela.png'], 'the conversation keeps the attachment');
  assert.ok(chat[3].files?.includes(`runs/${run.id}/outputs/s1/Matriz.xlsx`), 'the files it delivered, from the project');
  assert.equal(chat[4].slot, 's2');
  svc.finishOperation('acme', run.id, `runs/${run.id}/outputs/s1/Matriz.xlsx`);
  assert.deepEqual((svc.operationRun('acme', run.id).chat ?? []).at(-1), { ...(svc.operationRun('acme', run.id).chat ?? []).at(-1), kind: 'ended', files: [`runs/${run.id}/outputs/s1/Matriz.xlsx`] });

  // A run from before the conversation: its log lines.
  rmSync(join(dir, 'chat.jsonl'));
  const old = svc.operationRun('acme', run.id).chat ?? [];
  assert.ok(old.length > 0 && old.every((m) => m.kind === 'log' && m.text));
});

test('Moriarty declares the results an operation branches on: adjustments back to the author, approved onwards', async () => {
  const { listAgents } = await import('../scripts/lib/agents.ts');
  const moriarty = listAgents(ROOT).find((a) => a.name === 'moriarty');
  assert.deepEqual(moriarty?.outcomes, ['adjustments', 'approved']);
});

test('operations: a files arrow waits for new files in the inbox and starts the step with them once they stop arriving', () => {
  let n = 0;
  const svc = createService(root, {
    ...noLaunch,
    launch: () => ({ opened: true, message: '', terminal: { id: `f${++n}`, title: 'claude' } }),
    detectTools: () => ({ claude: true }) as never,
  });
  const op = svc.saveOperation({
    name: 'Espera questionários', description: '', lanes: [],
    steps: [{ id: 's1', agent: 'library:story-reviewer', x: 20, y: 60 }, { id: 's2', agent: 'library:test-designer', x: 320, y: 60 }],
    links: [{ from: 's1', to: 's2', gate: 'files', map: {} }],
  });
  svc.setProjectOperations('acme', [op.id]);
  const run = svc.startOperation('acme', op.id, { tools: { s1: 'claude', s2: 'claude' } });
  const project = join(root, 'workspace', 'projects', 'acme');
  const dir = join(project, 'runs', run.id);
  assert.deepEqual(svc.advanceOperations('acme'), [{ run: run.id, step: 's1' }]);
  svc.startOperationStep('acme', run.id, 's1', 'English');
  mkdirSync(join(dir, 'outputs', 's1'), { recursive: true });
  for (const f of ['review-matrix.json', 'Matriz.xlsx', 'Relatório.pdf']) writeFileSync(join(dir, 'outputs', 's1', f), 'x');
  writeFileSync(join(dir, 'handoff', 's1.md'), 'Revisei.');
  assert.deepEqual(svc.advanceOperations('acme'), []);
  let state = svc.operationRun('acme', run.id);
  assert.deepEqual([state.visits[1].slot, state.visits[1].status, state.visits[1].gate], ['s2', 'awaiting-approval', 'files']);
  assert.ok(state.visits[1].waitingSince);
  assert.equal(state.chat?.at(-1)?.kind, 'waiting');

  // The wait began two minutes ago: a file already there does not count, one that arrived a second ago waits for more.
  const began = Date.now() - 120_000;
  const saved = JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8'));
  saved.visits[1].waitingSince = new Date(began).toISOString();
  writeFileSync(join(dir, 'state.json'), JSON.stringify(saved));
  mkdirSync(join(project, 'inbox'), { recursive: true });
  const at = (file: string, ms: number) => { writeFileSync(join(project, 'inbox', file), 'x'); utimesSync(join(project, 'inbox', file), new Date(ms), new Date(ms)); };
  const old = new Date(began - 60_000);
  for (const f of readdirSync(join(project, 'inbox'))) utimesSync(join(project, 'inbox', f), old, old); // what other tests left was there before
  at('antigo.pdf', began - 60_000);
  at('scan-1.pdf', Date.now() - 1_000);
  assert.deepEqual(svc.advanceOperations('acme'), []);
  assert.equal(svc.operationRun('acme', run.id).visits[1].status, 'awaiting-approval', 'still within the quiet time');

  // Nothing more for over 30 s: the step starts by itself, told which files arrived.
  at('scan-1.pdf', Date.now() - 40_000);
  at('scan-2.pdf', Date.now() - 35_000);
  assert.deepEqual(svc.advanceOperations('acme'), [{ run: run.id, step: 's2' }]);
  const second = svc.startOperationStep('acme', run.id, 's2', 'English').prompt;
  // What regenerates a deliverable is kept apart from it, listed with the step's files, and the step is told where it goes.
  assert.match(second, new RegExp(`keep its source in workspace/projects/acme/runs/${run.id}/source/s2/`));
  mkdirSync(join(dir, 'source', 's1'), { recursive: true });
  writeFileSync(join(dir, 'source', 's1', 'Relatório.md'), '# Relatório');
  assert.deepEqual(svc.operationOutputs('acme', run.id, 's1', true).map((f) => f.name), ['Relatório.md']);
  assert.ok(!svc.operationOutputs('acme', run.id, 's1').some((f) => f.name === 'Relatório.md'), 'not among its deliverables');
  state = svc.operationRun('acme', run.id);
  assert.deepEqual(state.visits[1].arrived, ['inbox/scan-1.pdf', 'inbox/scan-2.pdf']);
  assert.deepEqual(state.approvals.map((a) => [a.step, a.decision, a.by]), [['s2', 'approved', 'files']]);
  assert.equal(state.chat?.find((m) => m.kind === 'arrived')?.files?.length, 2);
  assert.match(second, /Files that arrived in the project inbox while the operation waited for them: workspace\/projects\/acme\/inbox\/scan-1\.pdf, workspace\/projects\/acme\/inbox\/scan-2\.pdf\. Read them\./);
  for (const f of ['antigo.pdf', 'scan-1.pdf', 'scan-2.pdf']) rmSync(join(project, 'inbox', f));
});

test('operations: a step whose agent executes through an MCP waits for approval even after an auto arrow', () => {
  const svc = createService(root, { ...noLaunch, launch: () => ({ opened: true, message: '' }), detectTools: () => ({ claude: true }) as never });
  const writer = service.duplicateAgent('irene');
  service.saveAgentContract(writer.name, { inputs: [], outputs: ['notes.md'], mcps: [], ai: '' });
  const publisher = service.duplicateAgent('irene');
  service.saveAgentContract(publisher.name, { inputs: [], outputs: [], mcps: [{ name: 'jira', mode: 'execute' }], ai: '' });
  const op = svc.saveOperation({
    name: 'Escreve e publica', description: '', lanes: [],
    steps: [{ id: 's1', agent: `library:${writer.name}`, x: 0, y: 0 }, { id: 's2', agent: `library:${publisher.name}`, x: 300, y: 0 }],
    links: [{ from: 's1', to: 's2', gate: 'auto', map: {} }],
  });
  assert.deepEqual(op.check.approvals, ['s2']);
  svc.setProjectOperations('acme', [op.id]);
  const run = svc.startOperation('acme', op.id, { tools: { s1: 'claude', s2: 'claude' } });
  const dir = join(root, 'workspace', 'projects', 'acme', 'runs', run.id);
  try {
    svc.startOperationStep('acme', run.id, 's1', 'English');
    mkdirSync(join(dir, 'outputs', 's1'), { recursive: true });
    writeFileSync(join(dir, 'outputs', 's1', 'notes.md'), 'x');
    writeFileSync(join(dir, 'handoff', 's1.md'), 'Pronto.');
    assert.deepEqual(svc.advanceOperations('acme'), [], 'nothing starts by itself');
    assert.equal(svc.operationRun('acme', run.id).visits.find((v) => v.slot === 's2')?.status, 'awaiting-approval');
  } finally {
    svc.deleteOperation(op.id);
    rmSync(dir, { recursive: true, force: true });
  }
});
