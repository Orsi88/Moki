// The 3D scene of a ```math block ("view": {"3d": true}): a box of space (x, y and z ranges), a camera, and the
// objects in it. Like the 2D scene: parsed from JSON keeping every valid object and naming each problem; objects
// point at points by id; describe() gives each object's mathematics, computed here - never guessed.

import { evaluate, fmt, parseExpr, toLatex, type Ast } from './expr.ts';
import type { SceneProblem } from './scene.ts';

export interface Camera { turn: number; tilt: number; zoom: number } // degrees around z, degrees above the xy plane
export interface View3 { '3d': true; x: [number, number]; y: [number, number]; z: [number, number]; camera: Camera; axes: boolean; formulas?: boolean }
interface Base { id: string; color?: string; label?: string; dash?: boolean; hidden?: boolean }
export interface Point3 extends Base { type: 'point3'; x: number; y: number; z: number }
export interface Segment3 extends Base { type: 'segment3' | 'vector3'; from: string; to: string }
export interface Line3 extends Base { type: 'line3'; through: [string, string] }
// A plane: a·x + b·y + c·z = d, or through three points.
export interface Plane extends Base { type: 'plane'; a?: number; b?: number; c?: number; d?: number; through?: [string, string, string] }
export interface Surface extends Base { type: 'surface'; expr: string }
export interface Curve3 extends Base { type: 'curve3'; x: string; y: string; z: string; t: [number, number] }
export type Obj3 = Point3 | Segment3 | Line3 | Plane | Surface | Curve3;
export interface Scene3 { view: View3; objects: Obj3[] }

export const TYPES3: Obj3['type'][] = ['point3', 'segment3', 'vector3', 'line3', 'plane', 'surface', 'curve3'];
export const MAX_OBJECTS3 = 200;
const MAX_COORD = 1e6;
const ID = /^[A-Za-z][A-Za-z0-9_']{0,15}$/;
const COLOR = /^#[0-9a-f]{6}$/i;
export const DEFAULT_CAMERA: Camera = { turn: -35, tilt: 25, zoom: 1 };
const DEFAULT_RANGE: [number, number] = [-5, 5];

export const is3d = (data: unknown): boolean => !!data && typeof data === 'object' && (data as { view?: Record<string, unknown> }).view?.['3d'] === true;

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_COORD ? v : null);
const range = (v: unknown, fallback: [number, number]): [number, number] => {
  if (!Array.isArray(v) || v.length !== 2) return fallback;
  const a = num(v[0]);
  const b = num(v[1]);
  return a !== null && b !== null && b - a > 1e-9 ? [a, b] : fallback;
};

// "2x + y - z = 4", "z = 3", "x - 2y = 0": a·x + b·y + c·z = d, or null when it is not a plane.
export function parsePlane(src: string): { a: number; b: number; c: number; d: number } | null {
  const sides = src.replace(/[−–]/g, '-').replace(/\s+/g, '').replace(/,/g, '.').split('=');
  if (sides.length !== 2 || !sides[0] || !sides[1]) return null;
  const k = { x: 0, y: 0, z: 0, n: 0 };
  for (const [side, sign] of [[sides[0], 1], [sides[1], -1]] as const) {
    const terms = side.match(/[+-]?[^+-]+/g);
    if (!terms || terms.join('') !== side) return null;
    for (const term of terms) {
      const m = /^([+-]?)(\d*\.?\d*)\*?([xyz]?)$/.exec(term);
      if (!m || (!m[2] && !m[3])) return null;
      const value = (m[1] === '-' ? -1 : 1) * (m[2] ? Number(m[2]) : 1);
      if (!Number.isFinite(value)) return null;
      k[(m[3] || 'n') as 'x' | 'y' | 'z' | 'n'] += sign * value;
    }
  }
  if (!k.x && !k.y && !k.z) return null;
  return { a: k.x, b: k.y, c: k.z, d: -k.n };
}

export function parseScene3(data: Record<string, unknown>): { scene: Scene3; problems: SceneProblem[] } {
  const v = (data.view && typeof data.view === 'object' ? data.view : {}) as Record<string, unknown>;
  const cam = (v.camera && typeof v.camera === 'object' ? v.camera : {}) as Record<string, unknown>;
  const view: View3 = {
    '3d': true, x: range(v.x, DEFAULT_RANGE), y: range(v.y, DEFAULT_RANGE), z: range(v.z, DEFAULT_RANGE), axes: v.axes !== false,
    camera: {
      turn: num(cam.turn) ?? DEFAULT_CAMERA.turn,
      tilt: Math.max(-90, Math.min(90, num(cam.tilt) ?? DEFAULT_CAMERA.tilt)),
      zoom: Math.max(0.2, Math.min(5, num(cam.zoom) ?? 1)),
    },
    ...(v.formulas === true ? { formulas: true } : {}),
  };
  const problems: SceneProblem[] = [];
  const raw = Array.isArray(data.objects) ? data.objects : [];
  if (data.objects !== undefined && !Array.isArray(data.objects)) problems.push({ message: '"objects" must be a list.' });
  if (raw.length > MAX_OBJECTS3) problems.push({ message: `More than ${MAX_OBJECTS3} objects: only the first ${MAX_OBJECTS3} show.` });
  const objects: Obj3[] = [];
  const types = new Map<string, Obj3['type']>();
  raw.slice(0, MAX_OBJECTS3).forEach((item, i) => {
    const o = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const id = String(o.id ?? '');
    const fail = (message: string) => { problems.push({ object: ID.test(id) ? id : `#${i + 1}`, message }); };
    if (!ID.test(id)) return fail('An object needs an "id": a letter, then letters, digits, _ or \' (up to 16).');
    if (types.has(id)) return fail(`The id "${id}" is used twice.`);
    const base: Base = { id };
    if (typeof o.color === 'string' && COLOR.test(o.color)) base.color = o.color.toLowerCase();
    if (typeof o.label === 'string' && o.label.trim()) base.label = o.label.trim().slice(0, 40);
    if (o.dash === true) base.dash = true;
    if (o.hidden === true) base.hidden = true;
    const point = (ref: unknown) => typeof ref === 'string' && types.get(ref) === 'point3';
    const expr = (src: unknown, vars: ('x' | 'y' | 't')[]) => { const p = parseExpr(String(src ?? ''), vars); return p.ok ? null : p.error; };
    let obj: Obj3 | null = null;
    switch (o.type) {
      case 'point3': {
        const [x, y, z] = [num(o.x), num(o.y), num(o.z)];
        if (x === null || y === null || z === null) return fail(`"x", "y" and "z" must be numbers between -${MAX_COORD} and ${MAX_COORD}.`);
        obj = { ...base, type: 'point3', x, y, z };
        break;
      }
      case 'segment3': case 'vector3':
        if (!point(o.from) || !point(o.to)) return fail('"from" and "to" must be ids of points listed before it.');
        obj = { ...base, type: o.type, from: String(o.from), to: String(o.to) };
        break;
      case 'line3': {
        const t = Array.isArray(o.through) ? o.through : [];
        if (t.length !== 2 || !point(t[0]) || !point(t[1])) return fail('"through" must name two points listed before it.');
        obj = { ...base, type: 'line3', through: [String(t[0]), String(t[1])] };
        break;
      }
      case 'plane': {
        if (o.through !== undefined) {
          const t = Array.isArray(o.through) ? o.through : [];
          if (t.length !== 3 || !t.every(point)) return fail('"through" must name three points listed before it.');
          obj = { ...base, type: 'plane', through: [String(t[0]), String(t[1]), String(t[2])] };
          break;
        }
        const k = typeof o.expr === 'string' ? parsePlane(o.expr) : { a: num(o.a) ?? 0, b: num(o.b) ?? 0, c: num(o.c) ?? 0, d: num(o.d) ?? 0 };
        if (!k || (!k.a && !k.b && !k.c)) return fail('A plane needs "expr" like "2x + y - z = 4", numbers "a", "b", "c", "d", or three points "through".');
        obj = { ...base, type: 'plane', ...k };
        break;
      }
      case 'surface': {
        const bad = expr(o.expr, ['x', 'y']);
        if (bad) return fail(`z = ${String(o.expr ?? '')}: ${bad}`);
        obj = { ...base, type: 'surface', expr: String(o.expr).trim() };
        break;
      }
      case 'curve3': {
        for (const k of ['x', 'y', 'z'] as const) { const bad = expr(o[k], ['t']); if (bad) return fail(`${k}(t) = ${String(o[k] ?? '')}: ${bad}`); }
        const t = range(o.t, [0, 2 * Math.PI]);
        obj = { ...base, type: 'curve3', x: String(o.x).trim(), y: String(o.y).trim(), z: String(o.z).trim(), t };
        break;
      }
      default:
        return fail(`Unknown type "${String(o.type ?? '')}": use ${TYPES3.join(', ')}.`);
    }
    types.set(id, obj.type);
    objects.push(obj);
  });
  return { scene: { view, objects }, problems };
}

// One object per line, like the 2D block.
export function serializeScene3(scene: Scene3): string {
  const view = JSON.stringify(scene.view);
  if (!scene.objects.length) return `{"view":${view},\n "objects":[]}`;
  return `{"view":${view},\n "objects":[\n${scene.objects.map((o) => `  ${JSON.stringify(o)}`).join(',\n')}\n ]}`;
}

export type Vec3 = { x: number; y: number; z: number };
export const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
export const len = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);

export interface Resolved3 { points: Map<string, Point3>; ast: Map<string, Ast[]> }
export function resolve3(scene: Scene3): Resolved3 {
  const points = new Map<string, Point3>();
  const ast = new Map<string, Ast[]>();
  for (const o of scene.objects) {
    if (o.type === 'point3') points.set(o.id, o);
    if (o.type === 'surface') { const p = parseExpr(o.expr, ['x', 'y']); if (p.ok) ast.set(o.id, [p.ast]); }
    if (o.type === 'curve3') {
      const parts = [o.x, o.y, o.z].map((s) => parseExpr(s, ['t']));
      if (parts.every((p) => p.ok)) ast.set(o.id, parts.map((p) => (p as { ast: Ast }).ast));
    }
  }
  return { points, ast };
}

// The plane of an object as a·x + b·y + c·z = d (three points in a line make none).
export function planeOf(o: Plane, r: Resolved3): { a: number; b: number; c: number; d: number } | null {
  if (!o.through) return { a: o.a ?? 0, b: o.b ?? 0, c: o.c ?? 0, d: o.d ?? 0 };
  const [p, q, s] = o.through.map((id) => r.points.get(id));
  if (!p || !q || !s) return null;
  const n = cross(sub(q, p), sub(s, p));
  if (len(n) < 1e-12) return null;
  return { a: n.x, b: n.y, c: n.z, d: n.x * p.x + n.y * p.y + n.z * p.z };
}

export const valueAt3 = (ast: Ast, x: number, y: number, t = 0): number => { const v = evaluate(ast, x, y, t); return Number.isFinite(v) ? v : NaN; };

export type Measure3 = 'length' | 'normal';
export interface Description3 { latex: string; measures: { name: Measure3; value: number }[] }
const triple = (a: number, b: number, c: number) => `\\left(${fmt(a)},\\ ${fmt(b)},\\ ${fmt(c)}\\right)`;
// a·x + b·y + c·z with the signs a person writes.
function linear3(k: { a: number; b: number; c: number }): string {
  let out = '';
  for (const [v, name] of [[k.a, 'x'], [k.b, 'y'], [k.c, 'z']] as const) {
    const f = fmt(v);
    if (f === '0') continue;
    const mag = f.replace('-', '') === '1' ? '' : f.replace('-', '');
    out += out ? (f.startsWith('-') ? ` - ${mag}${name}` : ` + ${mag}${name}`) : `${f.startsWith('-') ? '-' : ''}${mag}${name}`;
  }
  return out || '0';
}

export function describe3(o: Obj3, r: Resolved3): Description3 {
  const P = (id: string) => r.points.get(id);
  const name = o.label || o.id;
  switch (o.type) {
    case 'point3': return { latex: `${o.id} = ${triple(o.x, o.y, o.z)}`, measures: [] };
    case 'segment3': case 'vector3': {
      const a = P(o.from), b = P(o.to);
      if (!a || !b) return { latex: '?', measures: [] };
      const d = sub(b, a);
      return o.type === 'segment3'
        ? { latex: `\\overline{${o.from}${o.to}} = ${fmt(len(d))}`, measures: [{ name: 'length', value: len(d) }] }
        : { latex: `\\vec{${name}} = ${triple(d.x, d.y, d.z)}`, measures: [{ name: 'length', value: len(d) }] };
    }
    case 'line3': {
      const a = P(o.through[0]), b = P(o.through[1]);
      if (!a || !b) return { latex: '?', measures: [] };
      const d = sub(b, a);
      return { latex: `(x, y, z) = ${triple(a.x, a.y, a.z)} + t\\,${triple(d.x, d.y, d.z)}`, measures: [] };
    }
    case 'plane': {
      const k = planeOf(o, r);
      if (!k) return { latex: `\\text{${o.through?.join(', ')}}`, measures: [] };
      return { latex: `${linear3(k)} = ${fmt(k.d)}`, measures: [{ name: 'normal', value: len({ x: k.a, y: k.b, z: k.c }) }] };
    }
    case 'surface': {
      const p = parseExpr(o.expr, ['x', 'y']);
      return { latex: `z = ${p.ok ? toLatex(p.ast) : '?'}`, measures: [] };
    }
    case 'curve3': {
      const tex = [o.x, o.y, o.z].map((s) => { const p = parseExpr(s, ['t']); return p.ok ? toLatex(p.ast) : '?'; });
      return { latex: `${name}(t) = \\left(${tex.join(',\\ ')}\\right),\\ t \\in [${fmt(o.t[0])}, ${fmt(o.t[1])}]`, measures: [] };
    }
  }
}

// Removes an object and everything built on it.
export function removeObject3(scene: Scene3, id: string): Scene3 {
  const gone = new Set([id]);
  for (const o of scene.objects) {
    const refs = o.type === 'segment3' || o.type === 'vector3' ? [o.from, o.to] : o.type === 'line3' ? o.through : o.type === 'plane' ? o.through ?? [] : [];
    if (refs.some((x) => gone.has(x))) gone.add(o.id);
  }
  return { ...scene, objects: scene.objects.filter((o) => !gone.has(o.id)) };
}

export function nextId3(scene: Scene3, kind: 'point' | 'other'): string {
  const used = new Set(scene.objects.map((o) => o.id));
  const letters = kind === 'point' ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' : 'fghpqrsuvwabcdejkmn';
  for (let n = 0; ; n++) for (const c of letters) { const id = n ? `${c}${n}` : c; if (!used.has(id)) return id; }
}

// A line typed in the 3D editor: "A = (1, 2, 3)", "z = x^2 - y^2", "vetor(A, B)", "segmento(A, B)", "reta(A, B)",
// "plano: 2x + y - z = 4", "plano(A, B, C)", "curva(cos t, sin t, t/4)". An existing name of the same type is updated.
export type Command3Error = 'syntax' | 'taken' | 'coords' | 'expr' | 'points';
export type Command3Result = { scene: Scene3; id: string; replaced: boolean } | { error: Command3Error; id?: string };
const BUILD3: Record<string, 'segment3' | 'vector3' | 'line3' | 'plane' | 'curve3'> = {
  segment: 'segment3', segmento: 'segment3', vector: 'vector3', vetor: 'vector3', vec: 'vector3', line: 'line3', reta: 'line3', recta: 'line3',
  plane: 'plane', plano: 'plane', curve: 'curve3', curva: 'curve3',
};
const plainWord = (w: string) => w.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function applyCommand3(scene: Scene3, line: string): Command3Result {
  const text = line.trim().replace(/[−–]/g, '-');
  const constant = (src: string) => { const p = parseExpr(src, []); return p.ok ? evaluate(p.ast, 0) : NaN; };
  const put = (obj: Obj3): Command3Result => {
    const at = scene.objects.findIndex((o) => o.id === obj.id);
    if (at >= 0 && scene.objects[at].type !== obj.type) return { error: 'taken', id: obj.id };
    const old = at >= 0 ? scene.objects[at] : null;
    const kept = old ? { ...obj, ...(old.color ? { color: old.color } : {}), ...(old.label ? { label: old.label } : {}) } : obj;
    const objects = at >= 0 ? scene.objects.map((o, i) => (i === at ? kept : o)) : [...scene.objects, kept];
    if (objects.length > MAX_OBJECTS3) return { error: 'syntax' };
    return { scene: { ...scene, objects }, id: obj.id, replaced: at >= 0 };
  };
  const isPoint = (id: string) => scene.objects.some((o) => o.id === id && o.type === 'point3');
  const point = /^([A-Z][A-Za-z0-9_']{0,15})\s*=\s*\((.+)\)$/.exec(text);
  if (point) {
    const parts = point[2].includes(';') ? point[2].split(';') : point[2].split(',');
    const [x, y, z] = parts.map(constant);
    if (parts.length !== 3 || ![x, y, z].every((v) => Number.isFinite(v) && Math.abs(v) <= MAX_COORD)) return { error: 'coords' };
    return put({ id: point[1], type: 'point3', x, y, z });
  }
  const named = /^(?:([A-Za-z][A-Za-z0-9_']{0,15})\s*[:=]\s*)?(\p{L}+)\s*(?::\s*(.+)|\((.*)\))$/u.exec(text);
  const kind = named ? BUILD3[plainWord(named[2])] : undefined;
  if (named && kind) {
    const id = named[1] ?? nextId3(scene, 'other');
    if (kind === 'plane' && named[3] !== undefined) {
      const k = parsePlane(named[3]);
      return k ? put({ id, type: 'plane', ...k }) : { error: 'expr' };
    }
    const inside = named[4] ?? '';
    if (kind === 'curve3') {
      const parts = inside.split(/[,;](?![^(]*\))/).map((s) => s.trim());
      if (parts.length !== 3 || parts.some((s) => !parseExpr(s, ['t']).ok)) return { error: 'expr' };
      return put({ id, type: 'curve3', x: parts[0], y: parts[1], z: parts[2], t: [0, 2 * Math.PI] });
    }
    const args = inside.split(/[,;]/).map((a) => a.trim());
    if (kind === 'plane') {
      if (args.length !== 3 || !args.every(isPoint)) { const k = parsePlane(inside); return k ? put({ id, type: 'plane', ...k }) : { error: 'points' }; }
      return put({ id, type: 'plane', through: [args[0], args[1], args[2]] });
    }
    if (args.length !== 2 || !args.every(isPoint) || args[0] === args[1]) return { error: 'points' };
    return put(kind === 'line3' ? { id, type: 'line3', through: [args[0], args[1]] } : { id, type: kind, from: args[0], to: args[1] });
  }
  const surface = /^(?:([a-z][A-Za-z0-9_']{0,15})\s*\(\s*x\s*,\s*y\s*\)|z)\s*=\s*(.+)$/.exec(text);
  if (surface) {
    if (!parseExpr(surface[2], ['x', 'y']).ok) return { error: 'expr' };
    return put({ id: surface[1] ?? nextId3(scene, 'other'), type: 'surface', expr: surface[2].trim() });
  }
  const k = parsePlane(text);
  if (k) return put({ id: nextId3(scene, 'other'), type: 'plane', ...k });
  return { error: 'syntax' };
}
