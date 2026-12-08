// A ```math block, 2D or 3D ("view": {"3d": true}): the one place that tells them apart, for everything that reads
// a block (the document, the chat, the PDF, doc-check). The editors work on each kind's own scene.

import { parseScene, type Scene, type SceneProblem } from './scene.ts';
import { formulasHtml, renderSvg } from './render.ts';
import { is3d, parseScene3, type Scene3 } from './scene3d.ts';
import { formulasHtml3, renderSvg3 } from './render3d.ts';

export type MathGraph = { kind: '2d'; scene: Scene } | { kind: '3d'; scene: Scene3 };

export function readMath(source: string): { graph: MathGraph | null; problems: SceneProblem[] } {
  let data: unknown;
  try { data = JSON.parse(source); } catch { return { graph: null, problems: [{ message: 'The math block is not valid JSON.' }] }; }
  if (is3d(data)) {
    const { scene, problems } = parseScene3(data as Record<string, unknown>);
    return { graph: { kind: '3d', scene }, problems };
  }
  const { scene, problems } = parseScene(source);
  return { graph: scene ? { kind: '2d', scene } : null, problems };
}

// Height over width of a graph's picture: the card and the PDF page give it their whole width and this height, so
// the graph grows with the room it has. 2D: the view's own shape (y span over x span), kept between 0.45 and 0.9;
// 3D: 0.75. MATH_MIN_HEIGHT keeps it readable in a narrow panel.
export const MATH_MIN_HEIGHT = 240;
export function mathRatio(g: MathGraph): number {
  if (g.kind === '3d') return 0.75;
  const { x, y } = g.scene.view;
  const ratio = (y[1] - y[0]) / (x[1] - x[0]);
  return Number.isFinite(ratio) ? Math.min(0.9, Math.max(0.45, ratio)) : 0.6;
}
export const mathHeight = (g: MathGraph, width: number): number => Math.max(MATH_MIN_HEIGHT, Math.round(width * mathRatio(g)));

export const mathSvg =(g: MathGraph, size: { width: number; height: number }): string =>
  g.kind === '3d' ? renderSvg3(g.scene, size) : renderSvg(g.scene, size);

export const mathFormulas = (g: MathGraph, tex: (latex: string) => string): string =>
  g.kind === '3d' ? formulasHtml3(g.scene, tex) : formulasHtml(g.scene, tex);

export const showsFormulas = (g: MathGraph): boolean => Boolean(g.scene.view.formulas);
