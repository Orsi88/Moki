import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mountDiagramJobs } from '../app/src/diagram-mount.ts';
import { replaceDiagram } from '../app/src/diagram-source.ts';
import { mermaidTheme } from '../app/src/diagram-theme.ts';
import { applyDiagramImages, diagramSources, inlineMathGraphs } from '../scripts/lib/diagram-images.mjs';
import { markdownToHtml } from '../scripts/lib/markdown.mjs';

test('replacing one drawing leaves the other diagram alone', () => {
  const md = '```excalidraw\n{"type":"excalidraw","elements":[]}\n```\n\n```mermaid\nA-->B\n```';
  const next = replaceDiagram(md, 0, 'excalidraw', '{"type":"excalidraw","elements":[{"id":"a"}]}');
  assert.match(next, /"id":"a"/);
  assert.match(next, /```mermaid\nA-->B\n```/);
  assert.equal(replaceDiagram(md, 1, 'mermaid', 'C-->D').includes('C-->D'), true);
});

const both = [
  { index: 0, lang: 'excalidraw' as const, source: '{"type":"excalidraw","elements":[]}' },
  { index: 1, lang: 'mermaid' as const, source: 'A-->B' },
];

test('a drawing is drawn while the diagram under it is still loading', async () => {
  const events: string[] = [];
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const done = mountDiagramJobs(both, {
    card: (job) => { events.push(`card:${job.lang}`); return job.lang; },
    draw: async () => { events.push('draw'); },
    loadMermaid: async () => {
      events.push('load');
      await gate;
      return { render: async () => '<svg></svg>' };
    },
    show: () => { events.push('show'); },
    fail: () => { events.push('fail'); },
  });
  assert.deepEqual(events, ['card:excalidraw', 'card:mermaid', 'draw', 'load']);
  release();
  await done;
  assert.deepEqual(events, ['card:excalidraw', 'card:mermaid', 'draw', 'load', 'show']);
});

test('a diagram that fails to load does not hide the drawing', async () => {
  const failed: string[] = [];
  let drew = false;
  await mountDiagramJobs(both, {
    card: (job) => job.lang,
    draw: async () => { drew = true; },
    loadMermaid: async () => { throw new Error('missing'); },
    show: () => { throw new Error('the diagram was shown'); },
    fail: (card) => { failed.push(card); },
  });
  assert.equal(drew, true);
  assert.deepEqual(failed, ['mermaid']);
});

test('one diagram that cannot be drawn leaves the drawing', async () => {
  const failed: string[] = [];
  let drew = false;
  await mountDiagramJobs(both, {
    card: (job) => job.lang,
    draw: async () => { drew = true; },
    loadMermaid: async () => ({ render: async () => { throw new Error('bad'); } }),
    show: () => { throw new Error('the diagram was shown'); },
    fail: (card) => { failed.push(card); },
  });
  assert.equal(drew, true);
  assert.deepEqual(failed, ['mermaid']);
});

test('a drawing that cannot be drawn does not stop the diagram', async () => {
  const shown: string[] = [];
  const failed: string[] = [];
  await mountDiagramJobs(both, {
    card: (job) => job.lang,
    draw: async () => { throw new Error('invalid'); },
    loadMermaid: async () => ({ render: async () => '<svg></svg>' }),
    show: (card, svg) => { shown.push(`${card}:${svg}`); },
    fail: (card) => { failed.push(card); },
  });
  assert.deepEqual(failed, ['excalidraw']);
  assert.deepEqual(shown, ['mermaid:<svg></svg>']);
});

test('a note with only a drawing never loads Mermaid', async () => {
  let loaded = false;
  await mountDiagramJobs([{ index: 0, lang: 'excalidraw', source: '{}' }], {
    card: () => 0,
    draw: async () => {},
    loadMermaid: async () => { loaded = true; return { render: async () => '' }; },
    show: () => {},
    fail: () => { throw new Error('the drawing failed'); },
  });
  assert.equal(loaded, false);
});

test('a diagram picture replaces only the block that was drawn', () => {
  const html = markdownToHtml('```mermaid\nA-->B\n```');
  assert.equal(diagramSources(html)[0].source, 'A-->B');
  assert.match(applyDiagramImages(html, ['data:image/png;base64,QQ==']), /<img class="diagram" alt="Diagram" src="data:image\/png;base64,QQ==">/);
  assert.equal(applyDiagramImages(html, [null]), html);
});

test('Mermaid diagrams take the app theme colors, and keep the built-in theme when a color is not hex', () => {
  const dark: Record<string, string> = { '--bg': '#1c1b19', '--bg-2': '#232220', '--bg-3': '#2d2b28', '--text': '#f2ede3', '--muted': '#a8a196', '--border': '#353230', '--accent': '#f1d27c' };
  const app = mermaidTheme((name) => ` ${dark[name] ?? ''} `, false, 'Inter, sans-serif');
  assert.equal(app.config.theme, 'base');
  assert.equal(app.config.themeVariables?.primaryColor, '#2d2b28');
  assert.equal(app.config.themeVariables?.primaryBorderColor, '#f1d27c');
  assert.equal(app.config.themeVariables?.darkMode, true); // from the background, not the data-theme guess
  assert.equal(app.config.themeVariables?.fontFamily, 'Inter, sans-serif');
  const light = mermaidTheme((name) => ({ ...dark, '--bg': '#fbf8f1' })[name] ?? '', true);
  assert.equal(light.config.themeVariables?.darkMode, false);
  assert.notEqual(light.key, app.key); // another palette is another cached drawing
  const custom = mermaidTheme((name) => ({ ...dark, '--accent': 'rgb(1 2 3)' })[name] ?? '', true);
  assert.deepEqual(custom, { key: 'dark', config: { theme: 'dark' } });
  assert.deepEqual(mermaidTheme(() => '', false), { key: 'neutral', config: { theme: 'neutral' } });
});

test('a math graph is drawn without waiting for Mermaid, and the PDF gets it as a vector picture', async () => {
  const events: string[] = [];
  await mountDiagramJobs([{ index: 0, lang: 'math' as const, source: '{}' }, { index: 1, lang: 'mermaid' as const, source: 'flowchart LR' }], {
    card: (job) => job.lang,
    draw: async (_card, _source, lang) => { events.push(`draw:${lang}`); },
    loadMermaid: async () => { events.push('load'); return { render: async () => '<svg></svg>' }; },
    show: () => { events.push('show'); },
    fail: () => { events.push('fail'); },
  });
  assert.deepEqual(events, ['draw:math', 'load', 'show']);
  const html = markdownToHtml('```math height=300\n{"objects":[{"id":"f","type":"function","expr":"x^2"}]}\n```\n\n```math\nnot json\n```');
  assert.match(html, /<pre class="diagram" data-diagram="math" data-height="300">/);
  const pdf = inlineMathGraphs(html);
  assert.match(pdf, /<img class="diagram" alt="Graph" src="data:image\/svg\+xml;base64,/);
  assert.match(pdf, /<pre class="diagram" data-diagram="math"><code>not json/);
  assert.equal(diagramSources(pdf).length, 0);
  assert.equal(replaceDiagram('```math\n{}\n```\n', 0, 'math', '{"objects":[]}'), '```math\n{"objects":[]}\n```\n');
});

test('math graphs take the width they have and a height in proportion, on screen and in the PDF', async () => {
  const { readMath, mathRatio, mathHeight } = await import('../scripts/lib/math/math.ts');
  const graph = (source: string) => readMath(source).graph!;
  assert.equal(mathRatio(graph('{"view":{"x":[-10,10],"y":[-6,6]},"objects":[]}')), 0.6);
  assert.equal(mathRatio(graph('{"view":{"x":[-10,10],"y":[-1,1]},"objects":[]}')), 0.45); // never a strip
  assert.equal(mathRatio(graph('{"view":{"x":[-1,1],"y":[-10,10]},"objects":[]}')), 0.9); // never a tower
  const space = graph('{"view":{"3d":true,"x":[-3,3],"y":[-3,3],"z":[-3,3]},"objects":[]}');
  assert.equal(mathRatio(space), 0.75);
  assert.equal(mathHeight(space, 1200), 900); // a wide document gets a large graph
  assert.equal(mathHeight(space, 200), 240); // a narrow panel keeps it readable
  // The PDF draws it 640 wide and in proportion; a height= on the fence no longer decides.
  const pdf = inlineMathGraphs(markdownToHtml('```math height=150\n{"view":{"x":[-10,10],"y":[-6,6]},"objects":[]}\n```'));
  const svg = Buffer.from(/base64,([^"]+)"/.exec(pdf)![1], 'base64').toString('utf8');
  assert.match(svg, /viewBox="0 0 640 384"/);
});
