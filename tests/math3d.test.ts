// The 3D math block (scripts/lib/math/scene3d.ts, render3d.ts) and the reader that tells 2D from 3D (math.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseExpr } from '../scripts/lib/math/expr.ts';
import { readMath, mathSvg } from '../scripts/lib/math/math.ts';
import { applyCommand3, describe3, parsePlane, parseScene3, planeOf, removeObject3, resolve3, serializeScene3, type Scene3 } from '../scripts/lib/math/scene3d.ts';
import { formulasHtml3, frame3, hitPoint3, project, renderSvg3 } from '../scripts/lib/math/render3d.ts';

const scene = (objects: unknown[], view: Record<string, unknown> = {}): Scene3 => parseScene3({ view: { '3d': true, ...view }, objects }).scene;

test('math 3D expressions: y and t only where they belong; the 2D graph keeps only x', () => {
  assert.ok(parseExpr('x^2 - y^2', ['x', 'y']).ok);
  assert.match((parseExpr('x + y') as { error: string }).error, /only x/);
  assert.match((parseExpr('t', ['x', 'y']) as { error: string }).error, /only x, y/);
  assert.ok(parseExpr('cos(t) + tan(t)', ['t']).ok, 'tan is not t·a·n');
});

test('math 3D planes: typed equations, three points, the normal', () => {
  assert.deepEqual(parsePlane('2x + y - z = 4'), { a: 2, b: 1, c: -1, d: 4 });
  assert.deepEqual(parsePlane('z = 3'), { a: 0, b: 0, c: 1, d: 3 });
  assert.deepEqual(parsePlane('x - 2y = 0.5 + z'), { a: 1, b: -2, c: -1, d: 0.5 });
  assert.equal(parsePlane('x^2 = 1'), null);
  assert.equal(parsePlane('4 = 4'), null);
  const s = scene([{ id: 'A', type: 'point3', x: 1, y: 0, z: 0 }, { id: 'B', type: 'point3', x: 0, y: 1, z: 0 }, { id: 'C', type: 'point3', x: 0, y: 0, z: 1 },
    { id: 'p', type: 'plane', through: ['A', 'B', 'C'] }, { id: 'q', type: 'plane', expr: '2x + y - z = 4' }]);
  const k = planeOf(s.objects[3] as never, resolve3(s));
  assert.ok(k && Math.abs(k.a - 1) < 1e-12 && Math.abs(k.b - 1) < 1e-12 && Math.abs(k.c - 1) < 1e-12 && Math.abs(k.d - 1) < 1e-12);
  assert.equal(describe3(s.objects[4], resolve3(s)).latex, '2x + y - z = 4');
});

test('math 3D scene: bad objects are named and skipped; vectors, curves and surfaces described', () => {
  const { scene: s, problems } = parseScene3({ view: { '3d': true, camera: { tilt: 200 } }, objects: [
    { id: 'A', type: 'point3', x: 1, y: 2, z: 3 }, { id: 'B', type: 'point3', x: 4, y: 6, z: 3 },
    { id: 'v', type: 'vector3', from: 'A', to: 'B' }, { id: 's', type: 'surface', expr: 'x^2 - y^2' },
    { id: 'h', type: 'curve3', x: 'cos(t)', y: 'sin(t)', z: 't/4', t: [0, 6] },
    { id: 'bad', type: 'surface', expr: 'alert(1)' }, { id: 'w', type: 'vector3', from: 'A', to: 'Z' }, { id: 'c', type: 'curve3', x: 'x', y: '0', z: '0' },
  ] });
  assert.deepEqual(problems.map((p) => p.object), ['bad', 'w', 'c']);
  assert.equal(s.view.camera.tilt, 90, 'tilt kept between -90 and 90');
  const r = resolve3(s);
  assert.equal(describe3(s.objects[2], r).latex, '\\vec{v} = \\left(3,\\ 4,\\ 0\\right)');
  assert.equal(describe3(s.objects[2], r).measures[0].value, 5);
  assert.equal(describe3(s.objects[3], r).latex, 'z = x^{2} - y^{2}');
  assert.match(describe3(s.objects[4], r).latex, /h\(t\) = .*\\cos.*t \\in \[0, 6\]/);
  assert.deepEqual(removeObject3(s, 'A').objects.map((o) => o.id), ['B', 's', 'h'], 'A and the vector built on it go');
  assert.deepEqual(parseScene3(JSON.parse(serializeScene3(s))).scene, s, 'written and read back the same');
});

test('math 3D projection: front, top and a turned view put points where they belong, never mirrored', () => {
  const s = scene([], { x: [-1, 1], y: [-1, 1], z: [-1, 1] });
  const f = (turn: number, tilt: number) => ({ ...frame3({ ...s, view: { ...s.view, camera: { turn, tilt, zoom: 1 } } }, 400, 400) });
  const front = f(0, 0);
  assert.ok(project({ x: 1, y: 0, z: 0 }, front).sx > project({ x: 0, y: 0, z: 0 }, front).sx, 'x to the right');
  assert.ok(project({ x: 0, y: 0, z: 1 }, front).sy < project({ x: 0, y: 0, z: 0 }, front).sy, 'z up');
  assert.ok(project({ x: 0, y: -1, z: 0 }, front).depth < project({ x: 0, y: 1, z: 0 }, front).depth, 'the viewer is in front, toward -y');
  const top = f(0, 90);
  assert.ok(project({ x: 0, y: 1, z: 0 }, top).sy < project({ x: 0, y: 0, z: 0 }, top).sy, 'seen from above: y up, as on paper');
  assert.ok(project({ x: 0, y: 0, z: 1 }, top).depth < project({ x: 0, y: 0, z: 0 }, top).depth, 'higher is nearer from above');
});

test('math 3D render: surface cells, plane cut by the box, holes where the function does not exist, escaped text', () => {
  const s = scene([
    { id: 'A', type: 'point3', x: 0, y: 0, z: 0, label: '<b>' }, { id: 's', type: 'surface', expr: 'sqrt(x)' },
    { id: 'p', type: 'plane', expr: 'z = 0.5' }, { id: 'B', type: 'point3', x: 1, y: 1, z: 1 }, { id: 'v', type: 'vector3', from: 'A', to: 'B' },
  ], { x: [-2, 2], y: [-2, 2], z: [-2, 2], formulas: true });
  const svg = renderSvg3(s, { width: 500, height: 400 });
  const cells = (svg.match(/data-id="s"/g) ?? []).length;
  assert.ok(cells > 0 && cells <= 32 * 16 + 32, `only x >= 0 has cells (${cells})`);
  assert.match(svg, /data-id="p" d="M[^"]+Z" fill/, 'the plane is a closed polygon');
  assert.doesNotMatch(svg, /<b>/);
  assert.match(svg, /&lt;b&gt;/);
  const html = formulasHtml3(s, (l) => `[${l}]`);
  assert.match(html, /\[z = \\sqrt\{x\}\]/);
  assert.match(html, /linear-gradient/);
  const f = frame3(s, 500, 400);
  const at = project({ x: 1, y: 1, z: 1 }, f);
  assert.equal(hitPoint3(s, f, at.sx + 3, at.sy - 2), 'B');
});

test('math 3D editor input: points, surfaces, vectors, planes and curves by name', () => {
  let s = scene([]);
  const run = (line: string) => { const r = applyCommand3(s, line); assert.ok('scene' in r, line); s = r.scene; return r; };
  run('A = (1, 2, 3)'); run('B = (0; 0; 1)'); run('C = (1, 0, 0)');
  assert.equal(run('z = x^2 - y^2').scene.objects.at(-1)?.type, 'surface');
  assert.equal(run('g(x, y) = sen(x) * cos(y)').id, 'g');
  assert.deepEqual(run('vetor(A, B)').scene.objects.at(-1), { id: 'h', type: 'vector3', from: 'A', to: 'B' });
  assert.deepEqual(run('p: plano: 2x + y - z = 4').scene.objects.at(-1), { id: 'p', type: 'plane', a: 2, b: 1, c: -1, d: 4 });
  assert.deepEqual(run('plano(A, B, C)').scene.objects.at(-1)?.type, 'plane');
  assert.deepEqual(run('hel: curva(cos(t), sin(t), t/4)').scene.objects.at(-1), { id: 'hel', type: 'curve3', x: 'cos(t)', y: 'sin(t)', z: 't/4', t: [0, 2 * Math.PI] });
  assert.equal(run('A = (0, 0, 0)').replaced, true);
  assert.deepEqual(applyCommand3(s, 'A = (1, 2)'), { error: 'coords' });
  assert.deepEqual(applyCommand3(s, 'reta(A, Z)'), { error: 'points' });
  assert.deepEqual(applyCommand3(s, 'z = alert(1)'), { error: 'expr' });
});

test('math reader: 2D and 3D blocks told apart, the same SVG for the document and the PDF', () => {
  const two = readMath('{"view":{},"objects":[{"id":"f","type":"function","expr":"x"}]}');
  assert.equal(two.graph?.kind, '2d');
  const three = readMath('{"view":{"3d":true},"objects":[{"id":"s","type":"surface","expr":"x*y"}]}');
  assert.equal(three.graph?.kind, '3d');
  assert.match(mathSvg(three.graph!, { width: 300, height: 200 }), /aria-label="3D math graph"/);
  assert.equal(readMath('nope').graph, null);
});
