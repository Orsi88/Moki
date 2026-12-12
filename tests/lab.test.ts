// Interactive Lab core (scripts/lib/lab): model checks, the authorization and state machine adapters, patches,
// storage with versions. Acceptance criteria of the spec in brackets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { matrixOf, validateLab, type MatrixResult } from '../scripts/lib/lab/engine.ts';
import { errorsOf, type LabModel } from '../scripts/lib/lab/model.ts';
import { applyPatch } from '../scripts/lib/lab/patch.ts';
import { createLab, listLabs, listVersions, readLab, restoreLab, saveLab } from '../scripts/lib/lab/store.ts';
import { TEMPLATES } from '../scripts/lib/lab/templates.ts';

const fga = () => TEMPLATES.fga.model();
const labels = (r: MatrixResult) => Object.fromEntries(r.rows.map((row) => [row.label, r.columns.map((c) => r.cells[row.id][c.id].label)]));
const tmp = () => mkdtempSync(join(tmpdir(), 'qa-lab-'));

test('[CA01] two domains run on the same core, each valid', () => {
  for (const t of Object.values(TEMPLATES)) assert.deepEqual(errorsOf(validateLab(t.model()).issues), [], t.label);
  const sm = matrixOf(TEMPLATES['state-machine'].model());
  assert.equal(sm.cells.rascunho.enviar.label, '→ Revisão');
  assert.equal(sm.cells.revisao.publicar.value, 'denied'); // guard aprovado is false
  assert.equal(sm.cells.publicado.enviar.label, '—');
  const approved = applyPatch(TEMPLATES['state-machine'].model(), [{ op: 'setRules', value: { context: { aprovado: true } } }]);
  assert.equal(matrixOf(approved).cells.revisao.publicar.label, '→ Publicado');
});

test('FGA 10.2: the matrix of the spec, with paths', () => {
  const r = matrixOf(fga());
  assert.deepEqual(labels(r), {
    Luffy: ['Admin', 'Admin', 'Admin', 'Admin'],
    Zoro: ['Editor', 'Editor', 'Leitor', '—'],
    Nami: ['—', '—', 'Editor', 'Editor'],
    Robin: ['Leitor', 'Leitor', 'Leitor', '—'],
    Sanji: ['—', 'Leitor', '—', '—'],
  });
  assert.deepEqual(r.cells.luffy.doc_a.paths[0], ['luffy-member-admins', 'admins.member-admin-projetos', 'projetos-parent-doc_a']);
  assert.equal(r.cells.zoro.doc_d.value, 'denied');
});

test('[CA02] [CA12] a patch changes the result without rebuilding the lab', () => {
  const m = applyPatch(fga(), [{ op: 'add', kind: 'relation', value: { id: 'sanji-editor-d', type: 'editor', source: 'sanji', target: 'doc_d' } }]);
  assert.equal(matrixOf(m).cells.sanji.doc_d.label, 'Editor');
  assert.equal(m.entities.length, fga().entities.length);
});

test('[CA14] access stays through an alternative path', () => {
  let m = applyPatch(fga(), [{ op: 'remove', kind: 'relation', id: 'zoro-member-devs' }]);
  let r = matrixOf(m);
  assert.deepEqual(labels(r).Zoro, ['Leitor', 'Leitor', 'Leitor', '—']);
  assert.ok(r.cells.zoro.doc_a.paths.some((p) => p.includes('zoro-member-auditores')));
  m = applyPatch(m, [{ op: 'remove', kind: 'relation', id: 'zoro-member-auditores' }]);
  assert.deepEqual(labels(matrixOf(m)).Zoro, ['—', '—', '—', '—']);
  // Sanji keeps B through the direct grant only; removing it denies.
  assert.equal(matrixOf(applyPatch(fga(), [{ op: 'remove', kind: 'relation', id: 'sanji-viewer-doc_b' }])).cells.sanji.doc_b.label, '—');
});

test('[CA15] a block works only through the rule that defines it', () => {
  const blocked = applyPatch(fga(), [{ op: 'add', kind: 'relation', value: { id: 'b1', type: 'blocked', source: 'zoro', target: 'doc_b' } }]);
  const cell = matrixOf(blocked).cells.zoro.doc_b;
  assert.equal(cell.label, '—');
  assert.deepEqual(cell.blockedBy?.[0], ['b1']);
  // Without the exclusion in the rule, the same tuple changes nothing.
  const rules = structuredClone(fga().rules) as { types: { document: Record<string, unknown> } };
  rules.types.document.can_edit = { computed: 'editor' }; rules.types.document.can_admin = { computed: 'admin' }; rules.types.document.can_view = { computed: 'viewer' };
  const noRule = applyPatch(blocked, [{ op: 'setRules', value: rules }]);
  assert.equal(matrixOf(noRule).cells.zoro.doc_b.label, 'Editor');
});

test('[CA07] hiding is not removing: the result comes only from the model', () => {
  const m = fga(), before = JSON.stringify(matrixOf(m).cells);
  // A view change (which layers the graph shows) does not touch the evaluation.
  const hidden = applyPatch(m, [{ op: 'update', kind: 'view', id: 'graph', value: { layers: ['user', 'document'] } }]);
  assert.equal(JSON.stringify(matrixOf(hidden).cells), before);
});

test('[CA11] an invalid model is refused with a diagnosis', () => {
  const bad = fga() as unknown as Record<string, unknown>;
  (bad.relations as unknown[]).push({ id: 'x', type: 'parent', source: 'luffy', target: 'doc_a' });
  (bad.rules as { types: Record<string, Record<string, unknown>> }).types.document.can_view = { computed: 'nope' };
  const errors = errorsOf(validateLab(bad).issues);
  assert.ok(errors.some((e) => /parent cannot start at a user/.test(e.message)), JSON.stringify(errors));
  assert.equal(errorsOf(validateLab({ schemaVersion: 1, title: 'x', adapter: 'nope', entityTypes: [{ id: 't' }] }).issues)[0].path, 'adapter');
  assert.throws(() => createLab(tmp(), bad), /error/);
  assert.throws(() => applyPatch(fga(), [{ op: 'remove', kind: 'entity', id: 'zoro' }]), /depend on entity zoro/);
  assert.equal(applyPatch(fga(), [{ op: 'remove', kind: 'entity', id: 'zoro', cascade: true }]).relations.some((r) => r.source === 'zoro'), false);
});

test('[CA20] a failure is an error, never a denial', () => {
  const m = fga();
  (m.rules as { types: Record<string, unknown> }).types.document = { can_view: { computed: 'missing' } };
  const r = matrixOf(m as LabModel);
  assert.ok(r.error);
  assert.ok(Object.values(r.cells).every((row) => Object.values(row).every((c) => c.value === 'error')));
  // Too deep: unknown with a reason, not denied.
  const deep = fga();
  const chain = Array.from({ length: 40 }, (_, i) => ({ id: `g${i}`, type: 'group', label: `G${i}` }));
  deep.entities.push(...chain);
  deep.relations.push(...chain.slice(1).map((g, i) => ({ id: `n${i}`, type: 'member', source: `g${i}`, target: g.id, sourceRelation: 'member' })),
    { id: 'deep', type: 'viewer', source: 'g39', target: 'doc_d', sourceRelation: 'member' }, { id: 'robin-g0', type: 'member', source: 'robin', target: 'g0' });
  const cell = matrixOf(deep).cells.robin.doc_d;
  assert.equal(cell.value, 'unknown');
  assert.ok(cell.reason);
});

test('a matrix by group: what the members of each group get', () => {
  const m = fga();
  const v = m.views.find((x) => x.kind === 'matrix')!;
  m.views = m.views.map((x) => (x === v ? { ...v, rows: 'group', rowsRelation: 'member' } : x));
  assert.deepEqual(errorsOf(validateLab(m).issues), []);
  assert.deepEqual(labels(matrixOf(m)), {
    Admins: ['Admin', 'Admin', 'Admin', 'Admin'],
    Devs: ['Editor', 'Editor', '—', '—'],
    'Finanças': ['—', '—', 'Editor', 'Editor'],
    Auditores: ['Leitor', 'Leitor', 'Leitor', '—'],
  });
});

test('a membership cycle ends and is not an error', () => {
  const m = applyPatch(fga(), [
    { op: 'add', kind: 'relation', value: { id: 'c1', type: 'member', source: 'devs', sourceRelation: 'member', target: 'auditores' } },
    { op: 'add', kind: 'relation', value: { id: 'c2', type: 'member', source: 'auditores', sourceRelation: 'member', target: 'devs' } },
  ]);
  const r = matrixOf(m);
  assert.equal(r.error, undefined);
  assert.equal(r.cells.robin.doc_a.label, 'Editor'); // Robin in auditores, now inside devs
});

test('storage: versions, conflict, restore, symbolic links refused', () => {
  const p = tmp();
  try {
    const lab = createLab(p, fga(), 'chat-1');
    assert.equal(lab.version, 1);
    assert.equal(readLab(p, lab.id).manifest.chat, 'chat-1');
    const m = applyPatch(readLab(p, lab.id).model, [{ op: 'remove', kind: 'relation', id: 'sanji-viewer-doc_b' }]);
    assert.equal(saveLab(p, lab.id, m, 1).version, 2);
    assert.throws(() => saveLab(p, lab.id, m, 1), /Conflict/);
    assert.equal(restoreLab(p, lab.id, 1, 2).version, 3);
    assert.equal(readLab(p, lab.id).model.relations.length, fga().relations.length);
    assert.deepEqual(listVersions(p, lab.id).map((v) => v.version), [3, 2, 1]);
    assert.equal(listLabs(p).length, 1);
    assert.throws(() => readLab(p, '../x'), /Invalid lab id/);
    const q = tmp(); mkdirSync(join(q, 'elsewhere'));
    try { symlinkSync(join(q, 'elsewhere'), join(q, '.labs'), 'junction'); assert.throws(() => listLabs(q), /symbolic link/); } finally { rmSync(q, { recursive: true, force: true }); }
  } finally { rmSync(p, { recursive: true, force: true }); }
});

test('[CA19] a lab is read only from its own project', () => {
  const a = tmp(), b = tmp();
  try {
    const lab = createLab(a, fga());
    assert.throws(() => readLab(b, lab.id), /not found/);
    assert.equal(listLabs(b).length, 0);
  } finally { rmSync(a, { recursive: true, force: true }); rmSync(b, { recursive: true, force: true }); }
});
