// Draws a 3D math scene as an SVG string: an orthographic view of its box (one unit is the same length on the three
// axes, so angles and parallels read true), the axes with their ends numbered, then the objects. No DOM: the same
// picture comes out in the app, in the chat and in the PDF (in Node). Surfaces and planes are cut in pieces drawn
// from the back to the front; lines, curves and points go on top. Every text from the block is escaped.

import { fmt } from './expr.ts';
import { PALETTE } from './render.ts';
import { cross, describe3, len, planeOf, resolve3, sub, valueAt3, type Camera, type Obj3, type Resolved3, type Scene3, type Vec3 } from './scene3d.ts';

export const SURFACE_GRID = 32; // cells per side of a surface (at most 40)
const CURVE_SAMPLES = 600;

export interface Frame3 { width: number; height: number; scale: number; cx: number; cy: number; cam: Camera }
export interface Projected { sx: number; sy: number; depth: number }

const rad = (deg: number) => (deg * Math.PI) / 180;
// A point of space on the screen: turn around z, tilt toward the viewer, then scale and centre. depth grows away.
export function project(p: Vec3, f: Frame3): Projected {
  const [ct, st, ci, si] = [Math.cos(rad(f.cam.turn)), Math.sin(rad(f.cam.turn)), Math.cos(rad(f.cam.tilt)), Math.sin(rad(f.cam.tilt))];
  const x = p.x * ct - p.y * st;
  const y = p.x * st + p.y * ct;
  // The viewer stands in front (toward -y after the turn), raised by the tilt: x right, up, toward the viewer is a
  // right-handed frame, so the picture is never a mirror image.
  const up = p.z * ci + y * si;
  const depth = y * ci - p.z * si;
  return { sx: f.cx + x * f.scale, sy: f.cy - up * f.scale, depth };
}

const corners = (s: Scene3): Vec3[] => {
  const { x, y, z } = s.view;
  return [x[0], x[1]].flatMap((a) => [y[0], y[1]].flatMap((b) => [z[0], z[1]].map((c) => ({ x: a, y: b, z: c }))));
};

// The box of the scene fitted in the picture, then the camera's zoom.
export function frame3(scene: Scene3, width: number, height: number): Frame3 {
  const unit: Frame3 = { width, height, scale: 1, cx: 0, cy: 0, cam: scene.view.camera };
  const pts = corners(scene).map((p) => project(p, unit));
  const [x0, x1] = [Math.min(...pts.map((p) => p.sx)), Math.max(...pts.map((p) => p.sx))];
  const [y0, y1] = [Math.min(...pts.map((p) => p.sy)), Math.max(...pts.map((p) => p.sy))];
  const margin = 28;
  const scale = Math.min((width - margin * 2) / Math.max(x1 - x0, 1e-9), (height - margin * 2) / Math.max(y1 - y0, 1e-9)) * scene.view.camera.zoom;
  return { width, height, scale, cx: width / 2 - ((x0 + x1) / 2) * scale, cy: height / 2 - ((y0 + y1) / 2) * scale, cam: scene.view.camera };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n2 = (v: number) => (Math.round(v * 100) / 100).toString();

export function colorOf3(o: Obj3, scene: Scene3): string {
  if (o.color) return o.color;
  if (o.type === 'point3') return '#1f2937';
  const i = scene.objects.filter((x) => x.type !== 'point3').indexOf(o);
  return PALETTE[Math.max(0, i) % PALETTE.length];
}
// Height colour of a surface: blue low, through green and yellow, to red high.
const heat = (k: number) => `hsl(${Math.round(240 - 240 * Math.max(0, Math.min(1, k)))} 70% 55%)`;

const inside = (p: Vec3, s: Scene3, slack = 1e-9) => p.x >= s.view.x[0] - slack && p.x <= s.view.x[1] + slack && p.y >= s.view.y[0] - slack
  && p.y <= s.view.y[1] + slack && p.z >= s.view.z[0] - slack && p.z <= s.view.z[1] + slack;

// The part of the line p + t·d inside the box (slab method), or null.
function clipLine(p: Vec3, d: Vec3, s: Scene3): [Vec3, Vec3] | null {
  let lo = -Infinity, hi = Infinity;
  for (const k of ['x', 'y', 'z'] as const) {
    const [a, b] = s.view[k];
    if (Math.abs(d[k]) < 1e-12) { if (p[k] < a || p[k] > b) return null; continue; }
    const t1 = (a - p[k]) / d[k], t2 = (b - p[k]) / d[k];
    lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2));
  }
  if (lo > hi) return null;
  const at = (t: number) => ({ x: p.x + d.x * t, y: p.y + d.y * t, z: p.z + d.z * t });
  return [at(lo), at(hi)];
}

// The polygon a plane cuts out of the box: where it crosses the 12 edges, in order around its centre.
function clipPlane(k: { a: number; b: number; c: number; d: number }, s: Scene3): Vec3[] {
  const c = corners(s);
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const side = (p: Vec3) => k.a * p.x + k.b * p.y + k.c * p.z - k.d;
  const pts: Vec3[] = [];
  for (const [i, j] of edges) {
    const [p, q] = [c[i], c[j]], [sp, sq] = [side(p), side(q)];
    if (sp === 0) pts.push(p);
    if ((sp < 0) !== (sq < 0) && sq !== 0) { const t = sp / (sp - sq); pts.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t }); }
  }
  if (pts.length < 3) return [];
  const mid = pts.reduce((m, p) => ({ x: m.x + p.x / pts.length, y: m.y + p.y / pts.length, z: m.z + p.z / pts.length }), { x: 0, y: 0, z: 0 });
  const n = { x: k.a, y: k.b, z: k.c };
  const u0 = sub(pts[0], mid);
  const u = len(u0) > 1e-12 ? u0 : sub(pts[1], mid);
  const v = cross(n, u);
  return pts.sort((p, q) => Math.atan2(dot(sub(p, mid), v), dot(sub(p, mid), u)) - Math.atan2(dot(sub(q, mid), v), dot(sub(q, mid), u)));
}
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;

interface Piece { depth: number; svg: string }

// A convex polygon as triangles: a fan from its centre, each split in four `times` times (4^times pieces each).
function splitPolygon(poly: Vec3[], times: number): Vec3[][] {
  const mid = (a: Vec3, b: Vec3): Vec3 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });
  const c = poly.reduce((m, p) => ({ x: m.x + p.x / poly.length, y: m.y + p.y / poly.length, z: m.z + p.z / poly.length }), { x: 0, y: 0, z: 0 });
  let tris = poly.map((p, i) => [c, p, poly[(i + 1) % poly.length]]);
  for (let n = 0; n < times; n++) {
    tris = tris.flatMap(([a, b, d]) => { const [ab, bd, da] = [mid(a, b), mid(b, d), mid(d, a)]; return [[a, ab, da], [ab, b, bd], [da, bd, d], [ab, bd, da]]; });
  }
  return tris;
}

function box(s: Scene3, f: Frame3): string {
  const c = corners(s).map((p) => project(p, f));
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const d = edges.map(([i, j]) => `M${n2(c[i].sx)} ${n2(c[i].sy)}L${n2(c[j].sx)} ${n2(c[j].sy)}`).join('');
  let out = `<path d="${d}" stroke="currentColor" stroke-opacity="0.18" fill="none"/>`;
  if (!s.view.axes) return out;
  // Each axis through the origin (or the box's nearest side), its name at the far end, its range at the ends.
  const clamp = (v: number, [a, b]: [number, number]) => Math.min(b, Math.max(a, v));
  const o = { x: clamp(0, s.view.x), y: clamp(0, s.view.y), z: clamp(0, s.view.z) };
  for (const k of ['x', 'y', 'z'] as const) {
    const a = project({ ...o, [k]: s.view[k][0] }, f), b = project({ ...o, [k]: s.view[k][1] }, f);
    out += `<line x1="${n2(a.sx)}" y1="${n2(a.sy)}" x2="${n2(b.sx)}" y2="${n2(b.sy)}" stroke="currentColor" stroke-opacity="0.6" stroke-width="1.3"/>`;
    const dx = b.sx - a.sx, dy = b.sy - a.sy, l = Math.hypot(dx, dy) || 1;
    out += `<text x="${n2(b.sx + (dx / l) * 12)}" y="${n2(b.sy + (dy / l) * 12 + 4)}" text-anchor="middle" fill="currentColor" font-size="13" font-weight="600" font-style="italic">${k}</text>`;
    out += `<g fill="currentColor" fill-opacity="0.65" font-size="10" text-anchor="middle"><text x="${n2(a.sx - (dx / l) * 10)}" y="${n2(a.sy - (dy / l) * 10 + 3)}">${fmt(s.view[k][0])}</text>`
      + `<text x="${n2(b.sx - (dy / l) * 10)}" y="${n2(b.sy + (dx / l) * 10 + 3)}">${fmt(s.view[k][1])}</text></g>`;
  }
  return out;
}

function surfacePieces(o: Obj3 & { type: 'surface' }, s: Scene3, r: Resolved3, f: Frame3): Piece[] {
  const ast = r.ast.get(o.id)?.[0];
  if (!ast) return [];
  const n = Math.min(40, SURFACE_GRID);
  const [x0, x1] = s.view.x, [y0, y1] = s.view.y, [z0, z1] = s.view.z;
  const grid: (Vec3 | null)[][] = [];
  for (let i = 0; i <= n; i++) {
    grid.push([]);
    for (let j = 0; j <= n; j++) {
      const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * j) / n, z = valueAt3(ast, x, y);
      grid[i].push(Number.isNaN(z) ? null : { x, y, z });
    }
  }
  const out: Piece[] = [];
  const tint = o.color;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const q = [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]];
      // A cell where the function does not exist, or leaves the box, is a hole.
      if (q.some((p) => !p || p.z < z0 || p.z > z1)) continue;
      const pts = (q as Vec3[]).map((p) => project(p, f));
      const mean = (q as Vec3[]).reduce((m, p) => m + p.z, 0) / 4;
      const fill = tint ?? heat((mean - z0) / (z1 - z0 || 1));
      out.push({ depth: pts.reduce((m, p) => m + p.depth, 0) / 4, svg: `<path data-id="${esc(o.id)}" d="M${pts.map((p) => `${n2(p.sx)} ${n2(p.sy)}`).join('L')}Z" fill="${fill}" fill-opacity="0.85" stroke="#000" stroke-opacity="0.18" stroke-width="0.5"/>` });
    }
  }
  return out;
}

export interface Render3Options { width: number; height: number; selected?: string }

export function renderSvg3(scene: Scene3, opts: Render3Options): string {
  const f = frame3(scene, opts.width, opts.height);
  const r = resolve3(scene);
  const P = (id: string) => r.points.get(id);
  const shown = scene.objects.filter((o) => !o.hidden);
  const pieces: Piece[] = [];
  const top: string[] = [];
  const points: string[] = [];
  for (const o of shown) {
    const color = colorOf3(o, scene);
    const width = o.id === opts.selected ? 3.5 : 2;
    const dash = o.dash ? ' stroke-dasharray="6 4"' : '';
    const seg = (a: Vec3, b: Vec3, extra = '') => { const [p, q] = [project(a, f), project(b, f)]; return `<line data-id="${esc(o.id)}" x1="${n2(p.sx)}" y1="${n2(p.sy)}" x2="${n2(q.sx)}" y2="${n2(q.sy)}" stroke="${color}" stroke-width="${width}"${dash}${extra}/>`; };
    if (o.type === 'surface') pieces.push(...surfacePieces(o, scene, r, f));
    else if (o.type === 'plane') {
      const k = planeOf(o, r);
      const poly = k ? clipPlane(k, scene) : [];
      if (poly.length < 3) continue;
      // Cut in small triangles, each sorted on its own, so a surface crossing the plane shows on the right side of it.
      for (const tri of splitPolygon(poly, 3)) {
        const pts = tri.map((p) => project(p, f));
        pieces.push({ depth: pts.reduce((m, p) => m + p.depth, 0) / 3, svg: `<path data-id="${esc(o.id)}" d="M${pts.map((p) => `${n2(p.sx)} ${n2(p.sy)}`).join('L')}Z" fill="${color}" fill-opacity="0.3" stroke="${color}" stroke-opacity="0.12" stroke-width="0.6"/>` });
      }
      const edge = poly.map((p) => project(p, f));
      top.push(`<path data-id="${esc(o.id)}" d="M${edge.map((p) => `${n2(p.sx)} ${n2(p.sy)}`).join('L')}Z" fill="none" stroke="${color}" stroke-width="${o.id === opts.selected ? 2.5 : 1.2}"${dash}/>`);
    } else if (o.type === 'line3') {
      const [a, b] = [P(o.through[0]), P(o.through[1])];
      const cut = a && b && len(sub(b, a)) > 1e-12 ? clipLine(a, sub(b, a), scene) : null;
      if (cut) top.push(seg(cut[0], cut[1]));
    } else if (o.type === 'segment3' || o.type === 'vector3') {
      const [a, b] = [P(o.from), P(o.to)];
      if (!a || !b) continue;
      top.push(seg(a, b));
      if (o.type === 'vector3') {
        const [p, q] = [project(a, f), project(b, f)];
        const ang = Math.atan2(q.sy - p.sy, q.sx - p.sx), l = 12;
        const wing = (d: number) => `${n2(q.sx - l * Math.cos(ang + d))} ${n2(q.sy - l * Math.sin(ang + d))}`;
        top.push(`<path d="M${wing(0.4)}L${n2(q.sx)} ${n2(q.sy)}L${wing(-0.4)}Z" fill="${color}" stroke="${color}" stroke-width="1"/>`);
      }
    } else if (o.type === 'curve3') {
      const fx = r.ast.get(o.id);
      if (!fx) continue;
      let d = '', pen = false;
      for (let i = 0; i <= CURVE_SAMPLES; i++) {
        const t = o.t[0] + ((o.t[1] - o.t[0]) * i) / CURVE_SAMPLES;
        const p = { x: valueAt3(fx[0], 0, 0, t), y: valueAt3(fx[1], 0, 0, t), z: valueAt3(fx[2], 0, 0, t) };
        if (Number.isNaN(p.x + p.y + p.z) || !inside(p, scene, 1e-6)) { pen = false; continue; }
        const q = project(p, f);
        d += `${pen ? 'L' : 'M'}${n2(q.sx)} ${n2(q.sy)}`;
        pen = true;
      }
      if (d) top.push(`<path data-id="${esc(o.id)}" d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round"${dash}/>`);
    } else if (o.type === 'point3') {
      const p = project(o, f);
      points.push(`<circle data-id="${esc(o.id)}" cx="${n2(p.sx)}" cy="${n2(p.sy)}" r="${o.id === opts.selected ? 6 : 4.5}" fill="${color}" stroke="#fff" stroke-width="1.5"/>`
        + `<text x="${n2(p.sx + 7)}" y="${n2(p.sy - 7)}" fill="currentColor" font-size="13" font-weight="600">${esc(o.label || o.id)}</text>`);
    }
  }
  // Farther pieces first (a greater depth is farther from the viewer). ponytail: one depth per piece, so two
  // surfaces that cross may overlap wrongly near the crossing; split pieces if that ever matters.
  pieces.sort((a, b) => b.depth - a.depth);
  return `<svg xmlns="http://www.w3.org/2000/svg" class="math-plot" viewBox="0 0 ${f.width} ${f.height}" width="${f.width}" height="${f.height}" role="img" aria-label="3D math graph" font-family="system-ui, sans-serif" stroke-linecap="round">`
    + `<rect width="100%" height="100%" fill="transparent"/>${box(scene, f)}${pieces.map((p) => p.svg).join('')}${top.join('')}${points.join('')}</svg>`;
}

// The point under a spot of the picture, for dragging in the editor (only points are grabbed in 3D).
export function hitPoint3(scene: Scene3, f: Frame3, px: number, py: number): string | null {
  let best: { id: string; d: number } | null = null;
  for (const o of scene.objects) {
    if (o.type !== 'point3' || o.hidden) continue;
    const p = project(o, f);
    const d = Math.hypot(p.sx - px, p.sy - py);
    if (d <= 10 && (!best || d < best.d)) best = { id: o.id, d };
  }
  return best?.id ?? null;
}

// The formulas under the graph (view.formulas): every visible object but the points, in its colour.
export function formulasHtml3(scene: Scene3, tex: (latex: string) => string): string {
  if (!scene.view.formulas) return '';
  const r = resolve3(scene);
  const items = scene.objects.filter((o) => !o.hidden && o.type !== 'point3')
    .map((o) => `<li><span class="math-formula-key" style="background:${o.type === 'surface' && !o.color ? 'linear-gradient(90deg, hsl(240 70% 55%), hsl(120 70% 55%), hsl(0 70% 55%))' : esc(colorOf3(o, scene))}"></span>${tex(describe3(o, r).latex)}</li>`);
  return items.length ? `<ul class="math-formulas">${items.join('')}</ul>` : '';
}
