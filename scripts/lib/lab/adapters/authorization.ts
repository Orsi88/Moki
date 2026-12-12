// Authorization adapter (FGA, ReBAC, RBAC): relations are tuples and rules are rewrites in the style of OpenFGA,
// written as JSON, evaluated without eval. Nothing here assumes roles, a hierarchy or deny-first: a model gets only
// what its rules say.
//   rules: { types: { <entityType>: { <relation>: Rewrite } } }
//   Rewrite: "direct"                     tuples of this relation on the object (subject, or every member of a set)
//          | { computed: "editor" }        another relation of the same object
//          | { from: "parent", relation: "editor" }   the relation on whatever the object's "parent" tuples point to
//          | { union: [..] } | { intersection: [..] } | { exclusion: [base, subtract] }
// A relation type used in a tuple is also a relation of its target type ("direct") when the rules do not define it.
import type { Adapter, CellResult, Value } from '../engine.ts';
import type { Entity, Issue, LabModel, MatrixView, Relation } from '../model.ts';
import { LAB_LIMITS } from '../model.ts';

type Rewrite = 'direct' | { direct: true } | { computed: string } | { from: string; relation: string } | { union: Rewrite[] } | { intersection: Rewrite[] } | { exclusion: [Rewrite, Rewrite] };
interface Result { value: Value; paths: string[][]; reason?: string; excludedBy?: string[][] }
const MAX_PATHS = 8;
const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

function rulesOf(model: LabModel): Record<string, Record<string, Rewrite>> {
  const r = isObject(model.rules) && isObject(model.rules.types) ? model.rules.types : {};
  return r as Record<string, Record<string, Rewrite>>;
}

// The relations a type has: those its rules define, and every relation type that ends at it (direct tuples).
function relationsOf(model: LabModel, type: string): Set<string> {
  const own = Object.keys(rulesOf(model)[type] ?? {});
  return new Set([...own, ...model.relationTypes.filter((r) => r.target.includes(type)).map((r) => r.id)]);
}

function validate(model: LabModel): Issue[] {
  const issues: Issue[] = [];
  const err = (path: string, message: string) => issues.push({ level: 'error', path, message });
  if (!isObject(model.rules) || !isObject(model.rules.types)) { err('rules', 'Authorization rules are { "types": { <type>: { <relation>: rewrite } } }.'); return issues; }
  const types = new Set(model.entityTypes.map((t) => t.id));
  let count = 0;
  const walk = (rw: unknown, type: string, path: string, depth: number): void => {
    if (++count > LAB_LIMITS.rules * 8 || depth > LAB_LIMITS.depth) { err(path, 'The rule is too large or nested too deep.'); return; }
    if (rw === 'direct' || (isObject(rw) && rw.direct === true)) return;
    if (!isObject(rw)) { err(path, 'A rewrite is "direct" or an object (computed, from, union, intersection, exclusion).'); return; }
    if (typeof rw.computed === 'string') { if (!relationsOf(model, type).has(rw.computed)) err(path, `${type} has no relation ${rw.computed}.`); return; }
    if (typeof rw.from === 'string') {
      const via = model.relationTypes.find((r) => r.id === rw.from);
      if (!via || !via.target.includes(type)) { err(path, `${rw.from} is not a relation that ends at ${type}.`); return; }
      if (typeof rw.relation !== 'string') { err(path, 'from needs relation.'); return; }
      for (const t of via.source) if (!relationsOf(model, t).has(rw.relation)) err(path, `${t} (through ${rw.from}) has no relation ${rw.relation}.`);
      return;
    }
    for (const op of ['union', 'intersection'] as const) if (rw[op] !== undefined) {
      if (!Array.isArray(rw[op]) || !(rw[op] as unknown[]).length) { err(path, `${op} lists rewrites.`); return; }
      (rw[op] as unknown[]).forEach((x, i) => walk(x, type, `${path}.${op}[${i}]`, depth + 1)); return;
    }
    if (rw.exclusion !== undefined) {
      if (!Array.isArray(rw.exclusion) || rw.exclusion.length !== 2) { err(path, 'exclusion is [base, subtract].'); return; }
      rw.exclusion.forEach((x, i) => walk(x, type, `${path}.exclusion[${i}]`, depth + 1)); return;
    }
    err(path, `Unknown rewrite ${JSON.stringify(rw).slice(0, 80)}.`);
  };
  for (const [type, rels] of Object.entries(model.rules.types)) {
    if (!types.has(type)) { err(`rules.types.${type}`, `Unknown entity type ${type}.`); continue; }
    if (!isObject(rels)) { err(`rules.types.${type}`, 'List the relations of the type.'); continue; }
    for (const [rel, rw] of Object.entries(rels)) walk(rw, type, `rules.types.${type}.${rel}`, 0);
  }
  for (const v of model.views) if (v.kind === 'matrix') for (const m of v.metric) {
    if (!relationsOf(model, v.columns).has(m)) err(`views.${v.id}.metric`, `${v.columns} has no relation ${m}.`);
  }
  return issues;
}

// One evaluation: memo per (object, relation, subject); a cycle returns "denied" on that branch (no path through it).
// ponytail: memo entries made inside a cycle can miss a path found later in the same cycle; fine for labs, exact
// fixpoint evaluation if a model needs it.
function evaluator(model: LabModel) {
  const rules = rulesOf(model);
  const byTarget = new Map<string, Relation[]>();
  for (const r of model.relations) { const k = `${r.target}|${r.type}`; (byTarget.get(k) ?? byTarget.set(k, []).get(k)!).push(r); }
  const typeOf = new Map(model.entities.map((e) => [e.id, e.type]));
  const memo = new Map<string, Result>(), open = new Set<string>();
  const add = (paths: string[][], extra: string) => paths.slice(0, MAX_PATHS).map((p) => [...p, extra]);

  function check(object: string, relation: string, subject: string, depth: number): Result {
    const key = `${object}#${relation}@${subject}`;
    const known = memo.get(key); if (known) return known;
    if (open.has(key)) return { value: 'denied', paths: [] };
    if (depth > LAB_LIMITS.depth) return { value: 'unknown', paths: [], reason: 'The evaluation went deeper than the limit.' };
    const type = typeOf.get(object);
    if (!type) return { value: 'error', paths: [], reason: `Unknown entity ${object}.` };
    if (!relationsOf(model, type).has(relation)) return { value: 'error', paths: [], reason: `${type} has no relation ${relation}.` };
    open.add(key);
    const rw: Rewrite = rules[type]?.[relation] ?? 'direct';
    const r = rewrite(rw, object, relation, subject, depth + 1);
    open.delete(key);
    memo.set(key, r);
    return r;
  }

  function rewrite(rw: Rewrite, object: string, relation: string, subject: string, depth: number): Result {
    if (rw === 'direct' || ('direct' in rw)) {
      const paths: string[][] = []; let unknown: Result | null = null;
      for (const t of byTarget.get(`${object}|${relation}`) ?? []) {
        if (!t.sourceRelation) { if (t.source === subject) paths.push([t.id]); continue; }
        // A set as the subject ("auditores#member": what every member gets) matches the same set exactly.
        if (`${t.source}#${t.sourceRelation}` === subject) { paths.push([t.id]); continue; }
        const sub = check(t.source, t.sourceRelation, subject, depth);
        if (sub.value === 'allowed') paths.push(...add(sub.paths, t.id));
        else if (sub.value !== 'denied') unknown ??= sub;
      }
      return paths.length ? { value: 'allowed', paths: paths.slice(0, MAX_PATHS) } : unknown ?? { value: 'denied', paths: [] };
    }
    if ('computed' in rw) return check(object, rw.computed, subject, depth);
    if ('from' in rw) {
      const parts = (byTarget.get(`${object}|${rw.from}`) ?? []).map((t) => ({ t, r: check(t.source, rw.relation, subject, depth) }));
      const ok = parts.filter((p) => p.r.value === 'allowed');
      if (ok.length) return { value: 'allowed', paths: ok.flatMap((p) => add(p.r.paths, p.t.id)).slice(0, MAX_PATHS) };
      return parts.find((p) => p.r.value !== 'denied')?.r ?? { value: 'denied', paths: [] };
    }
    if ('union' in rw) {
      const rs = rw.union.map((x) => rewrite(x, object, relation, subject, depth));
      const ok = rs.filter((r) => r.value === 'allowed');
      if (ok.length) return { value: 'allowed', paths: ok.flatMap((r) => r.paths).slice(0, MAX_PATHS) };
      return rs.find((r) => r.value === 'error') ?? rs.find((r) => r.value === 'unknown') ?? { value: 'denied', paths: [] };
    }
    if ('intersection' in rw) {
      const rs = rw.intersection.map((x) => rewrite(x, object, relation, subject, depth));
      const no = rs.find((r) => r.value === 'denied');
      if (no) return { value: 'denied', paths: [], reason: no.reason };
      const bad = rs.find((r) => r.value !== 'allowed');
      return bad ?? { value: 'allowed', paths: rs.flatMap((r) => r.paths).slice(0, MAX_PATHS) };
    }
    const [base, minus] = rw.exclusion;
    const b = rewrite(base, object, relation, subject, depth);
    if (b.value === 'denied' || b.value === 'error') return b;
    const m = rewrite(minus, object, relation, subject, depth);
    if (m.value === 'allowed') return { value: 'denied', paths: [], reason: 'excluded', excludedBy: m.paths };
    if (m.value !== 'denied') return { value: 'unknown', paths: b.paths, reason: m.reason ?? 'The exclusion could not be evaluated.' };
    return b;
  }
  return check;
}

function cell(view: MatrixView, row: Entity, col: Entity, check: ReturnType<typeof evaluator>): CellResult {
  const detail: Record<string, Value> = {}, paths: string[][] = [], reasons: string[] = [], excluded: string[][] = [];
  for (const m of view.metric) {
    const r = check(col.id, m, view.rowsRelation ? `${row.id}#${view.rowsRelation}` : row.id, 0);
    detail[m] = r.value;
    if (r.value === 'allowed') paths.push(...r.paths);
    if (r.reason && r.reason !== 'excluded') reasons.push(`${m}: ${r.reason}`);
    if (r.excludedBy) excluded.push(...r.excludedBy);
  }
  const values = view.metric.map((m) => detail[m]);
  const allowed = view.metric.filter((m) => detail[m] === 'allowed');
  const name = (m: string) => view.labels?.[m] ?? m;
  const value: Value = values.includes('error') ? 'error' : allowed.length ? 'allowed' : values.includes('unknown') ? 'unknown' : 'denied';
  const label = value === 'error' ? 'erro' : value === 'unknown' && !allowed.length ? '?' : !allowed.length ? '—'
    : view.display === 'all' ? allowed.map(name).join(' · ') : name(allowed[0]);
  return { value, label, detail, paths: [...new Set(paths.map((p) => p.join('>')))].map((p) => p.split('>')).slice(0, MAX_PATHS),
    ...(excluded.length ? { blockedBy: excluded } : {}), ...(reasons.length ? { reason: reasons.join(' ') } : {}) };
}

export const authorization: Adapter = {
  id: 'authorization',
  label: 'Autorização (FGA, ReBAC, RBAC)',
  validate,
  matrix(model, view) {
    const check = evaluator(model);
    const rows = model.entities.filter((e) => e.type === view.rows), columns = model.entities.filter((e) => e.type === view.columns);
    const cells: Record<string, Record<string, CellResult>> = {};
    for (const r of rows) { cells[r.id] = {}; for (const c of columns) cells[r.id][c.id] = cell(view, r, c, check); }
    return { rows, columns, cells };
  },
};
