import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluate, fmt, parseExpr, toLatex } from '../scripts/lib/math/expr.ts';
import { applyCommand, describe, fitView, nextId, parseScene, removeObject, resolve, serializeScene, type Scene } from '../scripts/lib/math/scene.ts';
import { formulasHtml, frame, hitTest, niceStep, renderSvg } from '../scripts/lib/math/render.ts';

const at = (src: string, x: number) => { const p = parseExpr(src); assert.ok(p.ok, src); return evaluate(p.ast, x); };
const tex = (src: string) => { const p = parseExpr(src); assert.ok(p.ok, src); return toLatex(p.ast); };

test('math expressions: precedence, powers to the right, minus below the power, implicit products', () => {
  assert.equal(at('1 + 2 * 3', 0), 7);
  assert.equal(at('-x^2', 3), -9);
  assert.equal(at('2^3^2', 0), 512);
  assert.equal(at('2^-1', 0), 0.5);
  assert.equal(at('2x', 4), 8);
  assert.equal(at('3x(x+1)', 2), 18);
  assert.equal(at('2xsin(x)', Math.PI / 2), Math.PI);
  assert.equal(at('|x - 5|', 2), 3);
  assert.equal(at('2·x − 1', 3), 5);
  assert.equal(at('x²', 3), 9);
  assert.equal(at('pi', 0), Math.PI);
  assert.equal(at('exp(0) + e', 0), 1 + Math.E);
  assert.ok(Number.isNaN(at('sqrt(x)', -1)));
});

test('math expressions: text that is not mathematics is refused, never run', () => {
  for (const bad of ['alert(1)', 'process.exit()', 'x; 1', 'constructor', 'sin x', '(x', '', 'x'.repeat(301)]) {
    assert.equal(parseExpr(bad).ok, false, bad);
  }
  let depth = 'x';
  for (let i = 0; i < 100; i++) depth = `(${depth})`;
  assert.equal(parseExpr(depth).ok, false);
});

test('math expressions: LaTeX for the formulas panel', () => {
  assert.equal(tex('x^2 - 3'), 'x^{2} - 3');
  assert.equal(tex('1/(x+1)'), '\\frac{1}{x + 1}');
  assert.equal(tex('2sin(x)'), '2\\sin\\left(x\\right)');
  assert.equal(tex('sqrt(x)'), '\\sqrt{x}');
  assert.equal(tex('(x+1)^2'), '\\left(x + 1\\right)^{2}');
  assert.equal(tex('x - (x - 1)'), 'x - \\left(x - 1\\right)');
  assert.equal(fmt(-0.00001), '0');
  assert.equal(fmt(1 / 3), '0.3333');
});

const SRC = JSON.stringify({
  view: { x: [-6, 6], y: [-4, 4] },
  objects: [
    { id: 'A', type: 'point', x: 1, y: 3 }, { id: 'B', type: 'point', x: -1, y: -1 }, { id: 'C', type: 'point', x: 3, y: -1 },
    { id: 'r', type: 'line', through: ['A', 'B'] }, { id: 's', type: 'segment', from: 'B', to: 'C' },
    { id: 'c', type: 'circle', center: 'A', radius: 2 }, { id: 'k', type: 'circle', center: 'B', through: 'C' },
    { id: 'p', type: 'polygon', points: ['A', 'B', 'C'] }, { id: 'f', type: 'function', expr: 'x^2 - 3' },
    { id: 't', type: 'text', x: 2, y: 2, text: '<b>vértice</b>' },
  ],
});

test('math scene: the mathematics of each object is computed', () => {
  const { scene, problems } = parseScene(SRC);
  assert.deepEqual(problems, []);
  const r = resolve(scene as Scene);
  const d = Object.fromEntries((scene as Scene).objects.map((o) => [o.id, describe(o, r)]));
  assert.equal(d.A.latex, 'A = \\left(1,\\ 3\\right)');
  assert.equal(d.r.latex, 'y = 2x + 1');
  assert.equal(d.s.latex, '\\overline{BC} = 4');
  assert.equal(d.c.latex, '(x - 1)^2 + (y - 3)^2 = 4');
  assert.equal(d.k.latex, '(x + 1)^2 + (y + 1)^2 = 16');
  assert.equal(d.p.measures.find((m) => m.name === 'area')?.value, 8);
  assert.equal(d.f.latex, 'f(x) = x^{2} - 3');
});

test('math scene: bad objects are named and skipped, the rest still draws', () => {
  const { scene, problems } = parseScene(JSON.stringify({ objects: [
    { id: 'A', type: 'point', x: 0, y: 0 }, { id: 'A', type: 'point', x: 1, y: 1 }, { id: 'r', type: 'line', through: ['A', 'Z'] },
    { id: 'f', type: 'function', expr: 'alert(1)' }, { id: '1x', type: 'point', x: 0, y: 0 }, { id: 'q', type: 'spiral' },
  ] }));
  assert.equal(scene?.objects.length, 1);
  assert.deepEqual(problems.map((p) => p.object), ['A', 'r', 'f', '#5', 'q']);
  assert.equal(parseScene('{nope').scene, null);
  assert.deepEqual(parseScene('{}').scene?.view.x, [-10, 10]);
});

test('math scene: removing a point removes what is built on it; ids and the written block', () => {
  const scene = parseScene(SRC).scene as Scene;
  assert.deepEqual(removeObject(scene, 'B').objects.map((o) => o.id), ['A', 'C', 'c', 'f', 't']);
  assert.equal(nextId(scene, 'point'), 'D');
  assert.equal(nextId(scene, 'other'), 'g');
  assert.deepEqual(parseScene(serializeScene(scene)).scene, scene);
});

test('math render: an SVG with escaped text, round circles and the object under the pointer', () => {
  const scene = parseScene(SRC).scene as Scene;
  const svg = renderSvg(scene, { width: 600, height: 400 });
  assert.match(svg, /^<svg [^>]*viewBox="0 0 600 400"/);
  assert.ok(!svg.includes('<b>') && svg.includes('&lt;b&gt;'));
  assert.equal(niceStep(12, 10), 1);
  const f = frame(scene.view, 600, 400);
  assert.equal(f.sx(0), 300);
  assert.equal(hitTest(scene, f, f.sx(1), f.sy(3)), 'A');
  assert.equal(hitTest(scene, f, f.sx(-2), f.sy(1)), 'f');
  assert.equal(hitTest(scene, f, 2, 2), null);
});

test('math editor input: points, named functions, y = ... and plain expressions', () => {
  const empty: Scene = { view: { x: [-10, 10], y: [-6, 6], grid: true, axes: true }, objects: [] };
  const a = applyCommand(empty, 'A = (1, pi/2)');
  assert.ok('scene' in a);
  assert.deepEqual(a.scene.objects[0], { id: 'A', type: 'point', x: 1, y: Math.PI / 2 });
  const b = applyCommand(a.scene, 'A = (2; 3)');
  assert.ok('scene' in b && b.scene.objects.length === 1 && b.scene.objects[0].type === 'point' && b.scene.objects[0].x === 2);
  const f = applyCommand(b.scene, 'g(x) = 2x + 1');
  assert.ok('scene' in f && f.id === 'g');
  const y = applyCommand(f.scene, 'y = x^2');
  assert.ok('scene' in y && y.id === 'f');
  assert.ok('scene' in applyCommand(empty, 'sin(x)'));
  assert.deepEqual(applyCommand(f.scene, 'g = (1, 2)'), { error: 'syntax' });
  assert.deepEqual(applyCommand(f.scene, 'A(x) = x'), { error: 'syntax' });
  assert.deepEqual(applyCommand(b.scene, 'B = (x, 1)'), { error: 'coords' });
  assert.deepEqual(applyCommand(empty, 'y = alert(1)'), { error: 'expr' });
  assert.deepEqual(fitView(empty).x, [-10, 10]);
  assert.deepEqual(fitView(b.scene).x, [0, 4]);
});

test('math editor input: constructions by name, Portuguese function names, updates reported', () => {
  let s: Scene = { view: { x: [-10, 10], y: [-6, 6], grid: true, axes: true }, objects: [] };
  const run = (line: string) => { const r = applyCommand(s, line); assert.ok('scene' in r, line); s = r.scene; return r; };
  run('A = (0, 0)'); run('B = (4, 0)'); run('C = (0, 3)');
  assert.deepEqual(run('segmento(A, B)').scene.objects.at(-1), { id: 'f', type: 'segment', from: 'A', to: 'B' });
  assert.equal(run('r: reta(A, C)').id, 'r');
  assert.deepEqual(run('c = círculo(A, 2)').scene.objects.at(-1), { id: 'c', type: 'circle', center: 'A', radius: 2 });
  assert.deepEqual(run('Circulo(B; C)').scene.objects.at(-1), { id: 'g', type: 'circle', center: 'B', through: 'C' });
  assert.deepEqual(run('polígono(A, B, C)').scene.objects.at(-1), { id: 'h', type: 'polygon', points: ['A', 'B', 'C'] });
  assert.equal(run('k(x) = sen(x) + tg(x) - raiz(x)').replaced, false);
  assert.ok(Math.abs(at('sen(pi/2) + raiz(4)', 0) - 3) < 1e-12);
  const again = run('c = círculo(A, 3)');
  assert.equal(again.replaced, true);
  assert.equal(s.objects.filter((o) => o.id === 'c').length, 1);
  assert.deepEqual(applyCommand(s, 'reta(A, Z)'), { error: 'points' });
  assert.deepEqual(applyCommand(s, 'polígono(A, B)'), { error: 'points' });
  assert.deepEqual(applyCommand(s, 'círculo(A, -1)'), { error: 'points' });
  assert.deepEqual(applyCommand(s, 'A = reta(B, C)'), { error: 'taken', id: 'A' });
});

test('math fit: circles whole and the telling points of a function, not only points', () => {
  const view = { x: [-10, 10] as [number, number], y: [-6, 6] as [number, number], grid: true, axes: true };
  const parabola = fitView({ view, objects: [{ id: 'f', type: 'function', expr: 'x^2 - 30' }] });
  assert.ok(parabola.y[0] < -30 && parabola.y[1] > 0, 'vertex and roots in view');
  const circle = fitView({ view, objects: [{ id: 'A', type: 'point', x: 20, y: 0 }, { id: 'c', type: 'circle', center: 'A', radius: 5 }] });
  assert.ok(circle.x[0] < 15 && circle.x[1] > 25 && circle.y[0] < -5 && circle.y[1] > 5);
});

test('math formulas: listed under the graph only when the block asks, escaped and in colour', () => {
  const src = '{"view":{"x":[-5,5],"y":[-5,5],"formulas":true},"objects":[{"id":"A","type":"point","x":0,"y":0},{"id":"B","type":"point","x":2,"y":0},'
    + '{"id":"C","type":"point","x":0,"y":2},{"id":"f","type":"function","expr":"x^2-3","color":"#ff0000"},{"id":"p","type":"polygon","points":["A","B","C"]},'
    + '{"id":"t","type":"text","x":1,"y":1,"text":"<b>"}]}';
  const { scene } = parseScene(src);
  assert.ok(scene?.view.formulas);
  assert.match(serializeScene(scene), /"formulas":true/);
  const html = formulasHtml(scene, (latex) => `[${latex}]`);
  assert.match(html, /^<ul class="math-formulas">/);
  assert.match(html, /background:#ff0000/);
  assert.match(html, /\[f\(x\) = x\^\{2\} - 3\]/);
  assert.match(html, /operatorname\{area\}\(ABC\) = 2/);
  assert.doesNotMatch(html, /<b>|\[A = /);
  assert.equal(formulasHtml({ ...scene, view: { ...scene.view, formulas: undefined } }, String), '');
  assert.equal(parseScene('{"view":{},"objects":[]}').scene?.view.formulas, undefined);
});

test('math render: a polygon in progress is drawn dashed, its first corner ringed', () => {
  const { scene } = parseScene('{"view":{},"objects":[{"id":"A","type":"point","x":0,"y":0},{"id":"B","type":"point","x":2,"y":0},{"id":"C","type":"point","x":0,"y":2}]}');
  assert.ok(scene);
  assert.match(renderSvg(scene, { width: 400, height: 300, draft: ['A', 'B', 'C'] }), /<polyline[^>]+stroke-dasharray/);
  assert.doesNotMatch(renderSvg(scene, { width: 400, height: 300, draft: ['A'] }), /<polyline/);
});
