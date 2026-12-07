// The scene of a ```math block: a Cartesian plane (view) and the objects drawn on it, written as JSON in the fence.
// parseScene keeps every valid object and names each problem, so a block with one bad object still draws the rest.
// Lines, segments, circles and polygons point at points by id: moving a point moves what is built on it.
// describe() gives each object's mathematics (equation, length, area...), computed here - never guessed.

import { evaluate, fmt, parseExpr, toLatex, usesX, type Ast } from './expr.ts';

// formulas: the document shows the formula of each object under the graph (the editor's "Formulas in the document").
export interface View { x: [number, number]; y: [number, number]; grid: boolean; axes: boolean; formulas?: boolean }
interface Base { id: string; color?: string; label?: string; dash?: boolean; hidden?: boolean }
export interface PointObj extends Base { type: 'point'; x: number; y: number }
export interface SegmentObj extends Base { type: 'segment'; from: string; to: string }
export interface LineObj extends Base { type: 'line'; through: [string, string] }
export interface CircleObj extends Base { type: 'circle'; center: string; radius?: number; through?: string }
export interface PolygonObj extends Base { type: 'polygon'; points: string[] }
export interface FunctionObj extends Base { type: 'function'; expr: string }
export interface TextObj extends Base { type: 'text'; x: number; y: number; text: string }
export type MathObj = PointObj | SegmentObj | LineObj | CircleObj | PolygonObj | FunctionObj | TextObj;
export type MathType = MathObj['type'];
export interface Scene { view: View; objects: MathObj[] }
export interface SceneProblem { object?: string; message: string }

export const TYPES: MathType[] = ['point', 'segment', 'line', 'circle', 'polygon', 'function', 'text'];
export const MAX_OBJECTS = 200;
const MAX_COORD = 1e6;
const MAX_POLYGON = 50;
const ID = /^[A-Za-z][A-Za-z0-9_']{0,15}$/;
const COLOR = /^#[0-9a-f]{6}$/i;
export const DEFAULT_VIEW: View = { x: [-10, 10], y: [-6, 6], grid: true, axes: true };

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_COORD ? v : null);
const range = (v: unknown, fallback: [number, number]): [number, number] => {
  if (!Array.isArray(v) || v.length !== 2) return fallback;
  const a = num(v[0]);
  const b = num(v[1]);
  return a !== null && b !== null && b - a > 1e-9 ? [a, b] : fallback;
};

export function parseScene(source: string): { scene: Scene | null; problems: SceneProblem[] } {
  let data: unknown;
  try { data = JSON.parse(source); } catch { return { scene: null, problems: [{ message: 'The math block is not valid JSON.' }] }; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { scene: null, problems: [{ message: 'The math block must be a JSON object with "view" and "objects".' }] };
  const d = data as Record<string, unknown>;
  const v = (d.view && typeof d.view === 'object' ? d.view : {}) as Record<string, unknown>;
  const view: View = { x: range(v.x, DEFAULT_VIEW.x), y: range(v.y, DEFAULT_VIEW.y), grid: v.grid !== false, axes: v.axes !== false, ...(v.formulas === true ? { formulas: true } : {}) };
  const problems: SceneProblem[] = [];
  const raw = Array.isArray(d.objects) ? d.objects : [];
  if (d.objects !== undefined && !Array.isArray(d.objects)) problems.push({ message: '"objects" must be a list.' });
  if (raw.length > MAX_OBJECTS) problems.push({ message: `More than ${MAX_OBJECTS} objects: only the first ${MAX_OBJECTS} show.` });
  const objects: MathObj[] = [];
  const types = new Map<string, MathType>();
  raw.slice(0, MAX_OBJECTS).forEach((item, i) => {
    const o = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const id = String(o.id ?? '');
    const where = ID.test(id) ? id : `#${i + 1}`;
    const fail = (message: string) => { problems.push({ object: where, message }); };
    if (!ID.test(id)) return fail('An object needs an "id": a letter, then letters, digits, _ or \' (up to 16).');
    if (types.has(id)) return fail(`The id "${id}" is used twice.`);
    const base: Base = { id };
    if (typeof o.color === 'string' && COLOR.test(o.color)) base.color = o.color.toLowerCase();
    if (typeof o.label === 'string' && o.label.trim()) base.label = o.label.trim().slice(0, 40);
    if (o.dash === true) base.dash = true;
    if (o.hidden === true) base.hidden = true;
    const point = (ref: unknown) => typeof ref === 'string' && types.get(ref) === 'point';
    let obj: MathObj | null = null;
    switch (o.type) {
      case 'point': case 'text': {
        const x = num(o.x);
        const y = num(o.y);
        if (x === null || y === null) return fail(`"x" and "y" must be numbers between -${MAX_COORD} and ${MAX_COORD}.`);
        if (o.type === 'point') obj = { ...base, type: 'point', x, y };
        else {
          const text = String(o.text ?? '').trim().slice(0, 200);
          if (!text) return fail('A text needs "text".');
          obj = { ...base, type: 'text', x, y, text };
        }
        break;
      }
      case 'segment':
        if (!point(o.from) || !point(o.to)) return fail('"from" and "to" must be ids of points listed before it.');
        obj = { ...base, type: 'segment', from: String(o.from), to: String(o.to) };
        break;
      case 'line': {
        const t = Array.isArray(o.through) ? o.through : [];
        if (t.length !== 2 || !point(t[0]) || !point(t[1])) return fail('"through" must name two points listed before it.');
        obj = { ...base, type: 'line', through: [String(t[0]), String(t[1])] };
        break;
      }
      case 'circle': {
        if (!point(o.center)) return fail('"center" must be the id of a point listed before it.');
        const radius = num(o.radius);
        if (o.through !== undefined) {
          if (!point(o.through)) return fail('"through" must be the id of a point listed before it.');
          obj = { ...base, type: 'circle', center: String(o.center), through: String(o.through) };
        } else if (radius !== null && radius > 0) obj = { ...base, type: 'circle', center: String(o.center), radius };
        else return fail('A circle needs a positive "radius" or a point it passes "through".');
        break;
      }
      case 'polygon': {
        const pts = Array.isArray(o.points) ? o.points : [];
        if (pts.length < 3 || pts.length > MAX_POLYGON || !pts.every(point)) return fail(`"points" must name 3 to ${MAX_POLYGON} points listed before it.`);
        obj = { ...base, type: 'polygon', points: pts.map(String) };
        break;
      }
      case 'function': {
        const parsed = parseExpr(String(o.expr ?? ''));
        if (!parsed.ok) return fail(`f(x) = ${String(o.expr ?? '')}: ${parsed.error}`);
        obj = { ...base, type: 'function', expr: String(o.expr).trim() };
        break;
      }
      default:
        return fail(`Unknown type "${String(o.type ?? '')}": use ${TYPES.join(', ')}.`);
    }
    types.set(id, obj.type);
    objects.push(obj);
  });
  return { scene: { view, objects }, problems };
}

// One object per line: short diffs, and easy for a person or an AI to read and write.
export function serializeScene(scene: Scene): string {
  const view = JSON.stringify(scene.view);
  if (!scene.objects.length) return `{"view":${view},\n "objects":[]}`;
  return `{"view":${view},\n "objects":[\n${scene.objects.map((o) => `  ${JSON.stringify(o)}`).join(',\n')}\n ]}`;
}

// What each id resolves to, ready to draw. Functions carry their parsed tree.
export interface Resolved {
  points: Map<string, PointObj>;
  ast: Map<string, Ast>;
}
export function resolve(scene: Scene): Resolved {
  const points = new Map<string, PointObj>();
  const ast = new Map<string, Ast>();
  for (const o of scene.objects) {
    if (o.type === 'point') points.set(o.id, o);
    if (o.type === 'function') { const p = parseExpr(o.expr); if (p.ok) ast.set(o.id, p.ast); }
  }
  return { points, ast };
}

export const radiusOf = (o: CircleObj, r: Resolved): number => {
  if (o.radius !== undefined) return o.radius;
  const c = r.points.get(o.center);
  const t = o.through ? r.points.get(o.through) : undefined;
  return c && t ? Math.hypot(t.x - c.x, t.y - c.y) : 0;
};

export function polygonArea(pts: { x: number; y: number }[]): number {
  let s = 0;
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; s += p.x * q.y - q.x * p.y; });
  return Math.abs(s) / 2;
}

// a·x + b with the signs a person writes: 2x - 3, -x + 1, 5, x.
function linear(m: number, b: number): string {
  const mm = fmt(m);
  const slope = mm === '0' ? '' : mm === '1' ? 'x' : mm === '-1' ? '-x' : `${mm}x`;
  const bb = fmt(b);
  if (!slope) return bb;
  if (bb === '0') return slope;
  return bb.startsWith('-') ? `${slope} - ${bb.slice(1)}` : `${slope} + ${bb}`;
}
// (x - h)^2 with the sign folded: (x + 2)^2, x^2.
const shifted = (v: string, c: number) => { const cc = fmt(c); return cc === '0' ? `${v}^2` : cc.startsWith('-') ? `(${v} + ${cc.slice(1)})^2` : `(${v} - ${cc})^2`; };

export type MeasureName = 'slope' | 'intercept' | 'length' | 'radius' | 'area' | 'perimeter' | 'circumference';
export interface Description { latex: string; measures: { name: MeasureName; value: number }[] }

export function describe(o: MathObj, r: Resolved): Description {
  const P = (id: string) => r.points.get(id);
  const name = o.label || o.id;
  switch (o.type) {
    case 'point': return { latex: `${o.id} = \\left(${fmt(o.x)},\\ ${fmt(o.y)}\\right)`, measures: [] };
    case 'text': return { latex: `\\text{${o.text.replace(/[\\{}$&#^_%~]/g, '')}}`, measures: [] };
    case 'function': {
      const p = parseExpr(o.expr);
      return { latex: `${name}(x) = ${p.ok ? toLatex(p.ast) : '?'}`, measures: [] };
    }
    case 'segment': {
      const a = P(o.from);
      const b = P(o.to);
      const len = a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
      return { latex: `\\overline{${o.from}${o.to}} = ${fmt(len)}`, measures: [{ name: 'length', value: len }] };
    }
    case 'line': {
      const a = P(o.through[0]);
      const b = P(o.through[1]);
      if (!a || !b || (a.x === b.x && a.y === b.y)) return { latex: `\\text{${o.through[0]} = ${o.through[1]}}`, measures: [] };
      if (Math.abs(b.x - a.x) < 1e-12) return { latex: `x = ${fmt(a.x)}`, measures: [] };
      const m = (b.y - a.y) / (b.x - a.x);
      const c = a.y - m * a.x;
      return { latex: `y = ${linear(m, c)}`, measures: [{ name: 'slope', value: m }, { name: 'intercept', value: c }] };
    }
    case 'circle': {
      const c = P(o.center);
      const rad = radiusOf(o, r);
      if (!c) return { latex: '?', measures: [] };
      return {
        latex: `${shifted('x', c.x)} + ${shifted('y', c.y)} = ${fmt(rad * rad)}`,
        measures: [{ name: 'radius', value: rad }, { name: 'area', value: Math.PI * rad * rad }, { name: 'circumference', value: 2 * Math.PI * rad }],
      };
    }
    case 'polygon': {
      const pts = o.points.map(P).filter((p): p is PointObj => !!p);
      const perimeter = pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + Math.hypot(q.x - p.x, q.y - p.y); }, 0);
      return { latex: o.points.join(''), measures: [{ name: 'area', value: polygonArea(pts) }, { name: 'perimeter', value: perimeter }] };
    }
  }
}

// The value of a function at x, or NaN where it does not exist.
export const valueAt = (ast: Ast, x: number): number => { const y = evaluate(ast, x); return Number.isFinite(y) ? y : NaN; };

// Removes an object and everything built on it (a point takes its lines, circles...).
export function removeObject(scene: Scene, id: string): Scene {
  const gone = new Set([id]);
  for (const o of scene.objects) {
    const refs = o.type === 'segment' ? [o.from, o.to] : o.type === 'line' ? o.through : o.type === 'circle' ? [o.center, o.through ?? ''] : o.type === 'polygon' ? o.points : [];
    if (refs.some((x) => gone.has(x))) gone.add(o.id);
  }
  return { ...scene, objects: scene.objects.filter((o) => !gone.has(o.id)) };
}

// The next free id: A, B, ... Z, A1, B1 ... for points; f, g, h, p, q, r ... for the rest.
export function nextId(scene: Scene, kind: 'point' | 'other'): string {
  const used = new Set(scene.objects.map((o) => o.id));
  const letters = kind === 'point' ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' : 'fghpqrstuvwabcdejkmn';
  for (let n = 0; ; n++) {
    for (const c of letters) { const id = n ? `${c}${n}` : c; if (!used.has(id)) return id; }
  }
}

// A view that shows everything drawn, with some margin: points, texts and circles whole, and the telling points of
// each function (where it turns, crosses the x axis or meets the y axis) over the x range in sight and of the
// other objects. A function alone has no edge, so its far values never stretch the view. Empty: the default plane.
export function fitView(scene: Scene): View {
  const shown = scene.objects.filter((o) => !o.hidden);
  const r = resolve(scene);
  const spots: { x: number; y: number }[] = [];
  for (const o of shown) {
    if (o.type === 'point' || o.type === 'text') spots.push(o);
    if (o.type === 'circle') {
      const c = r.points.get(o.center);
      const rad = radiusOf(o, r);
      if (c) spots.push({ x: c.x - rad, y: c.y - rad }, { x: c.x + rad, y: c.y + rad });
    }
  }
  const lo = Math.min(scene.view.x[0], ...spots.map((p) => p.x));
  const hi = Math.max(scene.view.x[1], ...spots.map((p) => p.x));
  for (const o of shown) {
    const ast = o.type === 'function' ? r.ast.get(o.id) : undefined;
    if (!ast) continue;
    const n = 400;
    const xs = Array.from({ length: n + 1 }, (_, i) => lo + ((hi - lo) * i) / n);
    const ys = xs.map((x) => valueAt(ast, x));
    const at0 = valueAt(ast, 0);
    if (Number.isFinite(at0) && lo <= 0 && hi >= 0) spots.push({ x: 0, y: at0 });
    for (let i = 1; i < n; i++) {
      const [a, b, c] = [ys[i - 1], ys[i], ys[i + 1]];
      if (![a, b, c].every(Number.isFinite)) continue;
      if ((b < a && b <= c) || (b > a && b >= c)) spots.push({ x: xs[i], y: b });
      if (a === 0 || (a < 0) !== (b < 0)) spots.push({ x: xs[i], y: 0 });
    }
  }
  const good = spots.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x) <= MAX_COORD && Math.abs(p.y) <= MAX_COORD);
  if (!good.length) return { ...scene.view, x: [...DEFAULT_VIEW.x], y: [...DEFAULT_VIEW.y] };
  const xs = good.map((p) => p.x);
  const ys = good.map((p) => p.y);
  const pad = (a: number, b: number): [number, number] => {
    const mid = (a + b) / 2;
    const half = Math.max(2, ((b - a) / 2) * 1.3);
    return [mid - half, mid + half];
  };
  return { ...scene.view, x: pad(Math.min(...xs), Math.max(...xs)), y: pad(Math.min(...ys), Math.max(...ys)) };
}

// The constructions typed by name, in English, Portuguese or Spanish: segmento(A, B), reta(A, B), círculo(A, 2),
// círculo(A, B), polígono(A, B, C). Accents and case do not matter.
const BUILD: Record<string, 'segment' | 'line' | 'circle' | 'polygon'> = {
  segment: 'segment', segmento: 'segment', line: 'line', reta: 'line', recta: 'line',
  circle: 'circle', circulo: 'circle', circunferencia: 'circle', polygon: 'polygon', poligono: 'polygon', triangulo: 'polygon', triangle: 'polygon',
};
const plainWord = (w: string) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// A line typed in the editor's input: "A = (1, 2)", "f(x) = x^2 - 3", "y = 2x + 1", "x^2" or a construction
// ("reta(A, B)", "c: círculo(A, 2)"). A name that exists with the same type is updated, and the result says so
// (replaced), so the editor can tell the person; a name of another type is refused.
export type CommandError = 'syntax' | 'taken' | 'coords' | 'expr' | 'points';
export type CommandResult = { scene: Scene; id: string; replaced: boolean } | { error: CommandError; id?: string };
export function applyCommand(scene: Scene, line: string): CommandResult {
  const text = line.trim().replace(/[−–]/g, '-');
  const constant = (src: string) => { const p = parseExpr(src); return p.ok && !usesX(p.ast) ? evaluate(p.ast, 0) : NaN; };
  const put = (obj: MathObj): CommandResult => {
    const at = scene.objects.findIndex((o) => o.id === obj.id);
    if (at >= 0 && scene.objects[at].type !== obj.type) return { error: 'taken', id: obj.id };
    const objects = at >= 0 ? scene.objects.map((o, i) => (i === at ? obj : o)) : [...scene.objects, obj];
    if (objects.length > MAX_OBJECTS) return { error: 'syntax' };
    return { scene: { ...scene, objects }, id: obj.id, replaced: at >= 0 };
  };
  const build = /^(?:([A-Za-z][A-Za-z0-9_']{0,15})\s*[:=]\s*)?(\p{L}+)\s*\((.*)\)$/u.exec(text);
  const kind = build ? BUILD[plainWord(build[2])] : undefined;
  if (build && kind) {
    const args = build[3].split(/[,;]/).map((a) => a.trim());
    const isPoint = (id: string) => scene.objects.some((o) => o.id === id && o.type === 'point');
    const id = build[1] ?? nextId(scene, 'other');
    const keep = (o: MathObj) => { const old = scene.objects.find((x) => x.id === id && x.type === o.type); return old ? { ...o, color: old.color, label: old.label, dash: old.dash } : o; };
    if (kind === 'polygon') {
      if (args.length < 3 || args.length > MAX_POLYGON || !args.every(isPoint)) return { error: 'points' };
      return put(keep({ id, type: 'polygon', points: args }));
    }
    if (args.length !== 2 || !isPoint(args[0])) return { error: 'points' };
    if (kind === 'circle' && !isPoint(args[1])) {
      const radius = constant(args[1]);
      if (!(radius > 0) || radius > MAX_COORD) return { error: 'points' };
      return put(keep({ id, type: 'circle', center: args[0], radius }));
    }
    if (!isPoint(args[1]) || args[0] === args[1]) return { error: 'points' };
    return put(keep(kind === 'segment' ? { id, type: 'segment', from: args[0], to: args[1] }
      : kind === 'line' ? { id, type: 'line', through: [args[0], args[1]] } : { id, type: 'circle', center: args[0], through: args[1] }));
  }
  const point = /^([A-Z][A-Za-z0-9_']{0,15})\s*=\s*\((.+)\)$/.exec(text);
  if (point) {
    const inside = point[2];
    const parts = inside.includes(';') ? inside.split(';') : inside.split(',');
    const [x, y] = parts.map(constant);
    if (parts.length !== 2 || !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > MAX_COORD || Math.abs(y) > MAX_COORD) return { error: 'coords' };
    const old = scene.objects.find((o) => o.id === point[1]);
    return put({ ...(old?.type === 'point' ? old : {}), id: point[1], type: 'point', x, y });
  }
  const named = /^([a-z][A-Za-z0-9_']{0,15})\s*\(\s*x\s*\)\s*=\s*(.+)$/.exec(text);
  const plain = /^y\s*=\s*(.+)$/.exec(text);
  const expr = named ? named[2] : plain ? plain[1] : /=/.test(text) ? '' : text;
  if (!expr) return { error: 'syntax' };
  if (!parseExpr(expr).ok) return { error: 'expr' };
  const id = named ? named[1] : nextId(scene, 'other');
  const old = scene.objects.find((o) => o.id === id);
  return put({ ...(old?.type === 'function' ? old : {}), id, type: 'function', expr: expr.trim() });
}
