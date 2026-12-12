// Moki Interactive Lab: the model contract. A lab is declarative data (types, entities, relations, rules, views) that
// an AI proposes and Moki validates; an adapter (adapters/) evaluates it. The core knows no domain: users, groups,
// documents or states exist only in a model and its adapter. Pure TypeScript (no Node): used by the MCP server, the
// desktop service and the app (where the engine runs in a worker).

export const LAB_LIMITS = { entities: 5000, relations: 20000, text: 200, id: 80, rules: 500, views: 12, props: 40, depth: 32 };
const ID = /^[A-Za-z0-9_][A-Za-z0-9_.:-]*$/;

export interface EntityType { id: string; label?: string; color?: string; icon?: string }
export interface RelationType { id: string; label?: string; source: string[]; target: string[]; sourceRelation?: string[]; style?: 'solid' | 'dashed'; color?: string }
export interface Entity { id: string; type: string; label: string; props?: Record<string, string | number | boolean> }
// source → target, of a relation type. sourceRelation: the subject is a set ("devs#member": every member of devs).
export interface Relation { id: string; type: string; source: string; target: string; sourceRelation?: string; props?: Record<string, string | number | boolean> }
// rowsRelation: each row is a set, its members ("member": what the members of each group get).
export interface MatrixView { id: string; kind: 'matrix'; label?: string; rows: string; rowsRelation?: string; columns: string; metric: string[]; display?: 'first' | 'all'; groupBy?: string; labels?: Record<string, string> }
export interface GraphView { id: string; kind: 'graph'; label?: string; layers?: string[]; direction?: 'down' | 'right' }
export type LabView = MatrixView | GraphView;

export interface LabModel {
  schemaVersion: 1; title: string; description?: string; adapter: string;
  entityTypes: EntityType[]; relationTypes: RelationType[]; entities: Entity[]; relations: Relation[];
  rules: unknown; views: LabView[];
}

export interface Issue { level: 'error' | 'warning'; path: string; message: string }
export class LabError extends Error { issues: Issue[]; constructor(message: string, issues: Issue[] = []) { super(message); this.issues = issues; } }

const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max = LAB_LIMITS.text) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';
const list = (v: unknown) => Array.isArray(v) ? v : typeof v === 'string' ? [v] : [];

// The structure every lab shares, whatever its adapter. Returns the cleaned model and its issues; an adapter adds
// its own (engine.validateLab). Errors make the model unusable; warnings are shown and kept.
export function checkModel(input: unknown): { model: LabModel; issues: Issue[] } {
  const issues: Issue[] = [];
  const err = (path: string, message: string) => issues.push({ level: 'error', path, message });
  const warn = (path: string, message: string) => issues.push({ level: 'warning', path, message });
  const m = isObject(input) ? input : {};
  if (!isObject(input)) err('', 'The lab must be a JSON object.');
  if (m.schemaVersion !== 1) err('schemaVersion', 'schemaVersion must be 1.');
  const id = (v: unknown, path: string) => {
    if (typeof v !== 'string' || !ID.test(v) || v.length > LAB_LIMITS.id) err(path, `Invalid id ${JSON.stringify(v)} (letters, digits, _ . : -).`);
    return String(v);
  };
  const props = (v: unknown, path: string) => {
    if (v === undefined) return undefined;
    if (!isObject(v) || Object.keys(v).length > LAB_LIMITS.props || Object.values(v).some((x) => !['string', 'number', 'boolean'].includes(typeof x))) { err(path, 'props must be an object of text, numbers and booleans.'); return undefined; }
    return v as Record<string, string | number | boolean>;
  };
  const unique = <T extends { id: string }>(items: T[], path: string) => {
    const seen = new Set<string>();
    items.forEach((x, i) => { if (seen.has(x.id)) err(`${path}[${i}].id`, `Repeated id ${x.id}.`); seen.add(x.id); });
    return seen;
  };

  const entityTypes: EntityType[] = list(m.entityTypes).map((t, i) => ({ id: id(isObject(t) ? t.id : t, `entityTypes[${i}].id`), ...(isObject(t) && t.label ? { label: text(t.label) } : {}),
    ...(isObject(t) && typeof t.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(t.color) ? { color: t.color } : {}), ...(isObject(t) && t.icon ? { icon: text(t.icon, 40) } : {}) }));
  const types = unique(entityTypes, 'entityTypes');
  if (!entityTypes.length) err('entityTypes', 'Declare at least one entity type.');

  const relationTypes: RelationType[] = list(m.relationTypes).map((r, i) => {
    const o = isObject(r) ? r : {};
    const rt: RelationType = { id: id(o.id, `relationTypes[${i}].id`), source: list(o.source).map(String), target: list(o.target).map(String) };
    if (o.label) rt.label = text(o.label);
    if (o.sourceRelation !== undefined) rt.sourceRelation = list(o.sourceRelation).map(String);
    if (o.style === 'dashed' || o.style === 'solid') rt.style = o.style;
    if (typeof o.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(o.color)) rt.color = o.color;
    for (const t of [...rt.source, ...rt.target]) if (!types.has(t)) err(`relationTypes[${i}]`, `Unknown entity type ${t}.`);
    if (!rt.source.length || !rt.target.length) err(`relationTypes[${i}]`, 'source and target list entity types.');
    return rt;
  });
  const relTypes = new Map(relationTypes.map((r) => [r.id, r]));
  unique(relationTypes, 'relationTypes');

  const entities: Entity[] = list(m.entities).map((e, i) => {
    const o = isObject(e) ? e : {};
    const ent: Entity = { id: id(o.id, `entities[${i}].id`), type: String(o.type ?? ''), label: text(o.label) || String(o.id ?? '') };
    const p = props(o.props, `entities[${i}].props`); if (p) ent.props = p;
    if (!types.has(ent.type)) err(`entities[${i}].type`, `Unknown entity type ${ent.type}.`);
    return ent;
  });
  if (entities.length > LAB_LIMITS.entities) err('entities', `At most ${LAB_LIMITS.entities} entities.`);
  unique(entities, 'entities');
  const byId = new Map(entities.map((e) => [e.id, e]));

  const relations: Relation[] = list(m.relations).map((r, i) => {
    const o = isObject(r) ? r : {};
    const rel: Relation = { id: id(o.id, `relations[${i}].id`), type: String(o.type ?? ''), source: String(o.source ?? ''), target: String(o.target ?? '') };
    if (o.sourceRelation !== undefined) rel.sourceRelation = String(o.sourceRelation);
    const p = props(o.props, `relations[${i}].props`); if (p) rel.props = p;
    const rt = relTypes.get(rel.type), s = byId.get(rel.source), t = byId.get(rel.target);
    if (!rt) err(`relations[${i}].type`, `Unknown relation type ${rel.type}.`);
    if (!s) err(`relations[${i}].source`, `Unknown entity ${rel.source}.`);
    if (!t) err(`relations[${i}].target`, `Unknown entity ${rel.target}.`);
    if (rt && s && !rt.source.includes(s.type)) err(`relations[${i}]`, `${rel.type} cannot start at a ${s.type}.`);
    if (rt && t && !rt.target.includes(t.type)) err(`relations[${i}]`, `${rel.type} cannot end at a ${t.type}.`);
    if (rt && rel.sourceRelation && !(rt.sourceRelation ?? []).includes(rel.sourceRelation)) err(`relations[${i}].sourceRelation`, `${rel.type} does not accept ${rel.sourceRelation} sets.`);
    return rel;
  });
  if (relations.length > LAB_LIMITS.relations) err('relations', `At most ${LAB_LIMITS.relations} relations.`);
  unique(relations, 'relations');
  const seenEdge = new Set<string>();
  relations.forEach((r, i) => { const k = `${r.type}|${r.source}|${r.sourceRelation ?? ''}|${r.target}`; if (seenEdge.has(k)) warn(`relations[${i}]`, `Redundant: the same ${r.type} from ${r.source} to ${r.target} is already there.`); seenEdge.add(k); });

  const views: LabView[] = list(m.views).slice(0, LAB_LIMITS.views).map((v, i) => {
    const o = isObject(v) ? v : {};
    if (o.kind === 'matrix') {
      const mv: MatrixView = { id: id(o.id, `views[${i}].id`), kind: 'matrix', rows: String(o.rows ?? ''), columns: String(o.columns ?? ''), metric: list(o.metric).map(String) };
      if (o.label) mv.label = text(o.label);
      if (o.display === 'all' || o.display === 'first') mv.display = o.display;
      if (typeof o.groupBy === 'string') mv.groupBy = o.groupBy;
      if (typeof o.rowsRelation === 'string' && ID.test(o.rowsRelation)) mv.rowsRelation = o.rowsRelation;
      if (isObject(o.labels)) mv.labels = Object.fromEntries(Object.entries(o.labels).map(([k, x]) => [k, text(x, 40)]));
      if (!types.has(mv.rows)) err(`views[${i}].rows`, `Unknown entity type ${mv.rows}.`);
      if (!types.has(mv.columns)) err(`views[${i}].columns`, `Unknown entity type ${mv.columns}.`);
      if (!mv.metric.length) err(`views[${i}].metric`, 'A matrix needs at least one metric.');
      return mv;
    }
    const gv: GraphView = { id: id(o.id, `views[${i}].id`), kind: 'graph' };
    if (o.label) gv.label = text(o.label);
    if (o.direction === 'right' || o.direction === 'down') gv.direction = o.direction;
    if (o.layers !== undefined) { gv.layers = list(o.layers).map(String); for (const t of gv.layers) if (!types.has(t)) err(`views[${i}].layers`, `Unknown entity type ${t}.`); }
    if (o.kind !== 'graph') err(`views[${i}].kind`, 'kind is graph or matrix.');
    return gv;
  });
  if (!views.length) views.push({ id: 'graph', kind: 'graph' });

  const model: LabModel = { schemaVersion: 1, title: text(m.title) || 'Lab', ...(m.description ? { description: text(m.description, 600) } : {}), adapter: String(m.adapter ?? ''),
    entityTypes, relationTypes, entities, relations, rules: m.rules ?? null, views };
  if (!text(m.title)) err('title', 'title is required.');
  return { model, issues };
}

export const errorsOf = (issues: Issue[]) => issues.filter((i) => i.level === 'error');
