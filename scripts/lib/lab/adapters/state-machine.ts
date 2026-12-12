// State machine adapter: states and events are entities; a transition is a relation state → state with
// props.event (an event id) and optional props.guard (a flag of rules.context, "!flag" negates it).
//   rules: { context: { <flag>: boolean } }
// The matrix is state × event: the state the event leads to, "denied" when its guard is false, "—" when the state has
// no such transition, "unknown" when the guard's flag is not in the context.
import type { Adapter, CellResult } from '../engine.ts';
import type { Issue, LabModel, Relation } from '../model.ts';

const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const context = (m: LabModel): Record<string, unknown> => isObject(m.rules) && isObject(m.rules.context) ? m.rules.context : {};
const transitions = (m: LabModel) => m.relations.filter((r) => typeof r.props?.event === 'string');

function guard(m: LabModel, r: Relation): { ok: boolean | null; flag?: string } {
  const g = r.props?.guard;
  if (typeof g !== 'string' || !g) return { ok: true };
  const flag = g.replace(/^!/, ''), v = context(m)[flag];
  if (typeof v !== 'boolean') return { ok: null, flag };
  return { ok: g.startsWith('!') ? !v : v, flag };
}

export const stateMachine: Adapter = {
  id: 'state-machine',
  label: 'Máquina de estados',
  validate(m) {
    const issues: Issue[] = [];
    if (m.rules !== null && m.rules !== undefined && !isObject(m.rules)) issues.push({ level: 'error', path: 'rules', message: 'State machine rules are { "context": { <flag>: true|false } }.' });
    for (const [k, v] of Object.entries(context(m))) if (typeof v !== 'boolean') issues.push({ level: 'error', path: `rules.context.${k}`, message: 'A context flag is true or false.' });
    const ids = new Map(m.entities.map((e) => [e.id, e.type]));
    const seen = new Map<string, string>();
    for (const r of transitions(m)) {
      const ev = String(r.props!.event);
      if (!ids.has(ev)) issues.push({ level: 'error', path: `relations.${r.id}.props.event`, message: `Unknown event ${ev}.` });
      const g = guard(m, r);
      if (g.ok === null) issues.push({ level: 'warning', path: `relations.${r.id}.props.guard`, message: `The guard ${g.flag} is not in rules.context: the result is unknown.` });
      const k = `${r.source}|${ev}`, other = seen.get(k);
      if (other && !r.props?.guard) issues.push({ level: 'warning', path: `relations.${r.id}`, message: `${r.source} already has a transition for ${ev} (${other}) and this one has no guard.` });
      seen.set(k, r.id);
    }
    return issues;
  },
  matrix(m, view) {
    const rows = m.entities.filter((e) => e.type === view.rows), columns = m.entities.filter((e) => e.type === view.columns);
    const label = new Map(m.entities.map((e) => [e.id, e.label]));
    const all = transitions(m);
    const cells: Record<string, Record<string, CellResult>> = {};
    for (const s of rows) {
      cells[s.id] = {};
      for (const ev of columns) {
        const ts = all.filter((r) => r.source === s.id && r.props!.event === ev.id).map((r) => ({ r, g: guard(m, r) }));
        const ok = ts.find((t) => t.g.ok === true), unknown = ts.find((t) => t.g.ok === null);
        cells[s.id][ev.id] = ok ? { value: 'allowed', label: `→ ${label.get(ok.r.target)}`, paths: [[ok.r.id]] }
          : unknown ? { value: 'unknown', label: '?', paths: [], reason: `The guard ${unknown.g.flag} has no value.` }
          : ts.length ? { value: 'denied', label: 'bloqueado', paths: [], blockedBy: ts.map((t) => [t.r.id]), reason: `Guard ${ts.map((t) => t.r.props!.guard).join(', ')} is false.` }
          : { value: 'denied', label: '—', paths: [] };
      }
    }
    return { rows, columns, cells };
  },
};
