// Draws a math scene as an SVG string: grid, axes with numbers, then the objects. No DOM, so the same picture comes
// out in the app, in the chat and in the PDF (in Node). One scale on both axes, so a circle stays round: the view is
// fitted inside the size asked and the shorter range grows. Every text from the block is escaped.

import { fmt } from './expr.ts';
import { describe, radiusOf, resolve, valueAt, type MathObj, type Resolved, type Scene, type View } from './scene.ts';

export const PALETTE = ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0891b2', '#db2777', '#4d7c0f'];
const MAX_SAMPLES = 2000;

export interface Frame {
  width: number; height: number; x0: number; x1: number; y0: number; y1: number; scale: number;
  sx: (x: number) => number; sy: (y: number) => number; wx: (px: number) => number; wy: (py: number) => number;
}

export function frame(view: View, width: number, height: number): Frame {
  const scale = Math.min(width / (view.x[1] - view.x[0]), height / (view.y[1] - view.y[0]));
  const cx = (view.x[0] + view.x[1]) / 2;
  const cy = (view.y[0] + view.y[1]) / 2;
  const hw = width / scale / 2;
  const hh = height / scale / 2;
  const x0 = cx - hw;
  const y1 = cy + hh;
  return {
    width, height, x0, x1: cx + hw, y0: cy - hh, y1, scale,
    sx: (x) => (x - x0) * scale, sy: (y) => (y1 - y) * scale,
    wx: (px) => x0 + px / scale, wy: (py) => y1 - py / scale,
  };
}

// 1, 2 or 5 times a power of ten, so about `lines` grid lines fit.
export function niceStep(span: number, lines = 10): number {
  const raw = span / lines;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n2 = (v: number) => (Math.round(v * 100) / 100).toString();

// The points of y = f(x) on screen, cut where it does not exist or jumps (tan, 1/x), as SVG path data.
function functionPath(ast: Parameters<typeof valueAt>[0], f: Frame): string {
  const samples = Math.min(MAX_SAMPLES, Math.max(200, Math.round(f.width * 1.5)));
  const span = f.y1 - f.y0;
  const lo = f.y0 - span * 2;
  const hi = f.y1 + span * 2;
  let d = '';
  let prev: number | null = null;
  for (let i = 0; i <= samples; i++) {
    const x = f.x0 + ((f.x1 - f.x0) * i) / samples;
    const y = valueAt(ast, x);
    if (Number.isNaN(y) || (prev !== null && Math.abs(y - prev) > span * 1.5 && (y > f.y1 || y < f.y0 || prev > f.y1 || prev < f.y0))) {
      prev = Number.isNaN(y) ? null : y;
      if (!Number.isNaN(y)) d += `M${n2(f.sx(x))} ${n2(f.sy(Math.min(hi, Math.max(lo, y))))}`;
      continue;
    }
    d += `${prev === null ? 'M' : 'L'}${n2(f.sx(x))} ${n2(f.sy(Math.min(hi, Math.max(lo, y))))}`;
    prev = y;
  }
  return d;
}

// draft: the points of a construction in progress (the editor's polygon), joined by a dashed line, the first ringed.
export interface RenderOptions { width: number; height: number; selected?: string; draft?: string[] }

export function colorOf(o: MathObj, scene: Scene): string {
  if (o.color) return o.color;
  const i = scene.objects.filter((x): boolean => x.type !== 'point' && x.type !== 'text').indexOf(o);
  return o.type === 'point' ? '#1f2937' : o.type === 'text' ? 'currentColor' : PALETTE[Math.max(0, i) % PALETTE.length];
}

// Multiples of the step inside [a, b], counted by index so 0.1 + 0.2 never drifts.
const ticks = (a: number, b: number, step: number): number[] => {
  const out: number[] = [];
  for (let i = Math.ceil(a / step); i * step <= b && out.length < 500; i++) out.push(i * step);
  return out;
};

// The grid step of a frame: also what the editor snaps to.
export const gridStep = (f: Frame): number => niceStep(f.x1 - f.x0, Math.max(4, Math.round(f.width / 70)));

function grid(view: View, f: Frame): string {
  const step = gridStep(f);
  const xs = ticks(f.x0, f.x1, step);
  const ys = ticks(f.y0, f.y1, step);
  const parts: string[] = [];
  if (view.grid) {
    const d = xs.map((x) => `M${n2(f.sx(x))} 0V${f.height}`).join('') + ys.map((y) => `M0 ${n2(f.sy(y))}H${f.width}`).join('');
    parts.push(`<path d="${d}" stroke="currentColor" stroke-opacity="0.12" stroke-width="1" fill="none"/>`);
  }
  if (view.axes) {
    // Axes on the zero lines, or kept at the edge when zero is out of sight, so the numbers always show.
    const ax = Math.min(f.height - 14, Math.max(2, f.sy(0)));
    const ay = Math.min(f.width - 2, Math.max(2, f.sx(0)));
    const left = ay > f.width - 30;
    parts.push(`<path d="M0 ${n2(ax)}H${f.width}M${n2(ay)} 0V${f.height}" stroke="currentColor" stroke-opacity="0.55" stroke-width="1.2" fill="none"/>`);
    const labels = xs.filter((x) => Math.abs(x) > step / 2).map((x) => `<text x="${n2(f.sx(x))}" y="${n2(ax + 13)}" text-anchor="middle">${fmt(x)}</text>`)
      .concat(ys.filter((y) => Math.abs(y) > step / 2).map((y) => `<text x="${n2(left ? ay - 4 : ay + 4)}" y="${n2(f.sy(y) + 4)}" text-anchor="${left ? 'end' : 'start'}">${fmt(y)}</text>`));
    parts.push(`<g fill="currentColor" fill-opacity="0.7" font-size="11">${labels.join('')}</g>`);
  }
  return parts.join('');
}

function drawObject(o: MathObj, scene: Scene, r: Resolved, f: Frame, selected: boolean): string {
  const color = colorOf(o, scene);
  const dash = o.dash ? ' stroke-dasharray="6 4"' : '';
  const width = selected ? 3.5 : 2;
  const P = (id: string) => r.points.get(id);
  const attrs = `data-id="${esc(o.id)}" stroke="${color}" stroke-width="${width}"${dash}`;
  switch (o.type) {
    case 'function': {
      const ast = r.ast.get(o.id);
      return ast ? `<path ${attrs} fill="none" stroke-linejoin="round" d="${functionPath(ast, f)}"/>` : '';
    }
    case 'segment': {
      const a = P(o.from);
      const b = P(o.to);
      return a && b ? `<line ${attrs} x1="${n2(f.sx(a.x))}" y1="${n2(f.sy(a.y))}" x2="${n2(f.sx(b.x))}" y2="${n2(f.sy(b.y))}"/>` : '';
    }
    case 'line': {
      const a = P(o.through[0]);
      const b = P(o.through[1]);
      if (!a || !b || (a.x === b.x && a.y === b.y)) return '';
      // Far beyond the view on both sides: the SVG cuts it at the border.
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const k = ((f.x1 - f.x0) + (f.y1 - f.y0)) * 2 / len;
      const p = { x: a.x - (b.x - a.x) * k, y: a.y - (b.y - a.y) * k };
      const q = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
      return `<line ${attrs} x1="${n2(f.sx(p.x))}" y1="${n2(f.sy(p.y))}" x2="${n2(f.sx(q.x))}" y2="${n2(f.sy(q.y))}"/>`;
    }
    case 'circle': {
      const c = P(o.center);
      const rad = radiusOf(o, r);
      return c && rad > 0 ? `<circle ${attrs} fill="none" cx="${n2(f.sx(c.x))}" cy="${n2(f.sy(c.y))}" r="${n2(rad * f.scale)}"/>` : '';
    }
    case 'polygon': {
      const pts = o.points.map(P).filter((p) => !!p).map((p) => `${n2(f.sx(p.x))},${n2(f.sy(p.y))}`).join(' ');
      return `<polygon ${attrs} fill="${color}" fill-opacity="0.15" stroke-linejoin="round" points="${pts}"/>`;
    }
    case 'point': {
      const x = n2(f.sx(o.x));
      const y = n2(f.sy(o.y));
      return `<circle data-id="${esc(o.id)}" cx="${x}" cy="${y}" r="${selected ? 6 : 4.5}" fill="${color}" stroke="#fff" stroke-width="1.5"/>`
        + `<text x="${n2(f.sx(o.x) + 7)}" y="${n2(f.sy(o.y) - 7)}" fill="currentColor" font-size="13" font-weight="600">${esc(o.label || o.id)}</text>`;
    }
    case 'text':
      return `<text data-id="${esc(o.id)}" x="${n2(f.sx(o.x))}" y="${n2(f.sy(o.y))}" fill="${color}" font-size="14"${selected ? ' font-weight="700"' : ''}>${esc(o.text)}</text>`;
  }
}

// The name of a function or line next to it, at the right edge of the view where it is visible.
function curveLabel(o: MathObj, scene: Scene, r: Resolved, f: Frame): string {
  if (o.type !== 'function') return '';
  const ast = r.ast.get(o.id);
  if (!ast) return '';
  for (let i = 0; i < 40; i++) {
    const x = f.x1 - ((f.x1 - f.x0) * (i + 1)) / 50;
    const y = valueAt(ast, x);
    if (Number.isFinite(y) && y > f.y0 && y < f.y1) {
      return `<text x="${n2(f.sx(x) - 4)}" y="${n2(f.sy(y) - 8)}" text-anchor="end" fill="${colorOf(o, scene)}" font-size="13" font-style="italic">${esc(o.label || o.id)}</text>`;
    }
  }
  return '';
}

// Fills, then lines and curves, then points and texts on top, so a point can always be grabbed.
const LAYER: Record<MathObj['type'], number> = { polygon: 0, circle: 1, line: 1, segment: 1, function: 1, point: 2, text: 3 };

export function renderSvg(scene: Scene, opts: RenderOptions): string {
  const f = frame(scene.view, opts.width, opts.height);
  const r = resolve(scene);
  const shown = scene.objects.filter((o) => !o.hidden).sort((a, b) => LAYER[a.type] - LAYER[b.type]);
  const body = shown.map((o) => drawObject(o, scene, r, f, o.id === opts.selected) + curveLabel(o, scene, r, f)).join('') + draft(opts.draft, r, f);
  return `<svg xmlns="http://www.w3.org/2000/svg" class="math-plot" viewBox="0 0 ${f.width} ${f.height}" width="${f.width}" height="${f.height}" role="img" aria-label="Math graph" font-family="system-ui, sans-serif" stroke-linecap="round">`
    + `<rect width="100%" height="100%" fill="transparent"/>${grid(scene.view, f)}${body}</svg>`;
}

function draft(ids: string[] | undefined, r: Resolved, f: Frame): string {
  const pts = (ids ?? []).map((id) => r.points.get(id)).filter((p) => !!p);
  if (pts.length < 2) return '';
  const line = pts.map((p) => `${n2(f.sx(p.x))},${n2(f.sy(p.y))}`).join(' ');
  return `<polyline points="${line}" fill="none" stroke="currentColor" stroke-opacity="0.6" stroke-width="1.5" stroke-dasharray="5 4"/>`
    + `<circle cx="${n2(f.sx(pts[0].x))}" cy="${n2(f.sy(pts[0].y))}" r="10" fill="none" stroke="currentColor" stroke-width="1.5"/>`;
}

// The formulas shown under the graph when the block asks for them (view.formulas): one per visible object that has
// mathematics - functions, lines, segments, circles, polygons (area) - in its colour. `tex` turns LaTeX into markup
// (KaTeX as MathML, which the app and the PDF's browser draw without a stylesheet); every other text is escaped.
export function formulasHtml(scene: Scene, tex: (latex: string) => string): string {
  if (!scene.view.formulas) return '';
  const r = resolve(scene);
  const items = scene.objects.filter((o) => !o.hidden && o.type !== 'point' && o.type !== 'text').map((o) => {
    const d = describe(o, r);
    const area = d.measures.find((m) => m.name === 'area');
    const latex = o.type === 'polygon' ? `\\operatorname{area}(${o.points.join('')}) = ${fmt(area?.value ?? 0)}` : d.latex;
    return `<li><span class="math-formula-key" style="background:${esc(colorOf(o, scene))}"></span>${tex(latex)}</li>`;
  });
  return items.length ? `<ul class="math-formulas">${items.join('')}</ul>` : '';
}

// The object under a spot of the picture (pixels): points first, then texts, lines and curves within a few pixels.
export function hitTest(scene: Scene, f: Frame, px: number, py: number): string | null {
  const r = resolve(scene);
  const near = 9;
  const shown = scene.objects.filter((o) => !o.hidden);
  let best: { id: string; d: number } | null = null;
  const take = (id: string, d: number, bias = 0) => { if (d <= near && (!best || d + bias < best.d)) best = { id, d: d + bias }; };
  const toSeg = (ax: number, ay: number, bx: number, by: number, line: boolean) => {
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy || 1;
    let t = ((px - ax) * dx + (py - ay) * dy) / l2;
    if (!line) t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  };
  for (const o of shown) {
    const P = (id: string) => r.points.get(id);
    if (o.type === 'point') take(o.id, Math.hypot(f.sx(o.x) - px, f.sy(o.y) - py), -near);
    else if (o.type === 'text') take(o.id, Math.hypot(f.sx(o.x) - px, f.sy(o.y) - 5 - py) / 2, -1);
    else if (o.type === 'segment' || o.type === 'line') {
      const a = P(o.type === 'segment' ? o.from : o.through[0]);
      const b = P(o.type === 'segment' ? o.to : o.through[1]);
      if (a && b) take(o.id, toSeg(f.sx(a.x), f.sy(a.y), f.sx(b.x), f.sy(b.y), o.type === 'line'));
    } else if (o.type === 'circle') {
      const c = P(o.center);
      if (c) take(o.id, Math.abs(Math.hypot(f.sx(c.x) - px, f.sy(c.y) - py) - radiusOf(o, r) * f.scale));
    } else if (o.type === 'function') {
      const ast = r.ast.get(o.id);
      const y = ast ? valueAt(ast, f.wx(px)) : NaN;
      if (Number.isFinite(y)) take(o.id, Math.abs(f.sy(y) - py));
    } else if (o.type === 'polygon') {
      const pts = o.points.map(P).filter((p) => !!p);
      pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; take(o.id, toSeg(f.sx(p.x), f.sy(p.y), f.sx(q.x), f.sy(q.y), false)); });
    }
  }
  return (best as { id: string } | null)?.id ?? null;
}
