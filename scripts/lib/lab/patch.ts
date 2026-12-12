// Changes to a lab, as data: the AI (moki_lab_patch) and the editor send the same operations. applyPatch returns a
// new model and never touches the given one; the caller validates the result (validateLab) and saves it as a new
// version, so undo is going back to a version. Removing something others depend on needs cascade: true.
import { LabError, type LabModel } from './model.ts';

export type LabKind = 'entity' | 'relation' | 'entityType' | 'relationType' | 'view';
export type LabOp =
  | { op: 'add'; kind: LabKind; value: Record<string, unknown> }
  | { op: 'update'; kind: LabKind; id: string; value: Record<string, unknown> }
  | { op: 'remove'; kind: LabKind; id: string; cascade?: boolean }
  | { op: 'setRules'; value: unknown }
  | { op: 'set'; field: 'title' | 'description'; value: string };

const LIST: Record<LabKind, 'entities' | 'relations' | 'entityTypes' | 'relationTypes' | 'views'> =
  { entity: 'entities', relation: 'relations', entityType: 'entityTypes', relationType: 'relationTypes', view: 'views' };
export const MAX_OPS = 500;

export function applyPatch(model: LabModel, ops: unknown): LabModel {
  if (!Array.isArray(ops) || !ops.length) throw new LabError('operations lists at least one change.');
  if (ops.length > MAX_OPS) throw new LabError(`At most ${MAX_OPS} operations at a time.`);
  const m = structuredClone(model) as LabModel;
  const arr = (k: LabKind) => m[LIST[k]] as unknown as { id: string }[];
  ops.forEach((raw, i) => {
    const o = raw as LabOp & { kind?: LabKind; id?: string };
    const at = `operations[${i}]`;
    if (o.op === 'setRules') { m.rules = structuredClone(o.value); return; }
    if (o.op === 'set') {
      if (o.field !== 'title' && o.field !== 'description') throw new LabError(`${at}: field is title or description.`);
      if (typeof o.value !== 'string') throw new LabError(`${at}: value is text.`);
      m[o.field] = o.value; return;
    }
    if (!o.kind || !(o.kind in LIST)) throw new LabError(`${at}: kind is ${Object.keys(LIST).join(', ')}.`);
    const list = arr(o.kind);
    if (o.op === 'add') {
      const v = o.value;
      if (!v || typeof v !== 'object' || typeof v.id !== 'string') throw new LabError(`${at}: value needs an id.`);
      if (list.some((x) => x.id === v.id)) throw new LabError(`${at}: ${o.kind} ${v.id} already exists.`);
      list.push(structuredClone(v) as { id: string }); return;
    }
    const idx = list.findIndex((x) => x.id === o.id);
    if (idx < 0) throw new LabError(`${at}: ${o.kind} ${o.id} not found.`);
    if (o.op === 'update') {
      if (!o.value || typeof o.value !== 'object') throw new LabError(`${at}: value is an object.`);
      if ('id' in o.value && o.value.id !== o.id) throw new LabError(`${at}: an id cannot change (remove and add).`);
      list[idx] = { ...list[idx], ...structuredClone(o.value) }; return;
    }
    if (o.op !== 'remove') throw new LabError(`${at}: op is add, update, remove, setRules or set.`);
    const deps = dependents(m, o.kind, o.id!);
    if (deps.length && !o.cascade) throw new LabError(`${at}: ${deps.length} item(s) depend on ${o.kind} ${o.id} (${deps.slice(0, 5).map((d) => `${d.kind} ${d.id}`).join(', ')}${deps.length > 5 ? '…' : ''}). Send cascade: true to remove them too.`);
    list.splice(idx, 1);
    for (const d of deps) { const l = arr(d.kind), j = l.findIndex((x) => x.id === d.id); if (j >= 0) l.splice(j, 1); }
  });
  return m;
}

// What goes away with an item: the relations of an entity; the entities (and their relations) of a type; the
// relations of a relation type. Views and rules are left for validation to point out.
export function dependents(m: LabModel, kind: LabKind, id: string): { kind: LabKind; id: string }[] {
  if (kind === 'entity') return m.relations.filter((r) => r.source === id || r.target === id || r.props?.event === id).map((r) => ({ kind: 'relation', id: r.id }));
  if (kind === 'relationType') return m.relations.filter((r) => r.type === id).map((r) => ({ kind: 'relation', id: r.id }));
  if (kind === 'entityType') {
    const ents = m.entities.filter((e) => e.type === id);
    const rels = new Set(ents.flatMap((e) => dependents(m, 'entity', e.id).map((d) => d.id)));
    return [...ents.map((e) => ({ kind: 'entity' as LabKind, id: e.id })), ...[...rels].map((r) => ({ kind: 'relation' as LabKind, id: r }))];
  }
  return [];
}
