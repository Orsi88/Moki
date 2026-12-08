import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MarkdownManager } from '@tiptap/markdown';
import { StarterKit } from '@tiptap/starter-kit';
import { markdownToHtml } from '../scripts/lib/markdown.mjs';
import { checkMarkdown } from '../scripts/doc-check.mjs';
import { MathBlock, MathInline } from '../app/src/md-math.ts';
import { RawMarkdown } from '../app/src/md-raw.ts';

// The TeX source KaTeX keeps in each formula's MathML: what was drawn, in order.
const drawn = (html: string) => [...html.matchAll(/<annotation encoding="application\/x-tex">([\s\S]*?)<\/annotation>/g)].map((m) => m[1].replace(/&amp;/g, '&'));

test('formulas: $…$ in a line and $$…$$ on their lines are drawn as MathML, on screen and in the PDF', () => {
  const html = markdownToHtml('A área é $\\pi r^2$.\n\n$$\n\\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}\n$$\n\n$$ \\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix} $$\ndepois');
  assert.deepEqual(drawn(html), ['\\pi r^2', '\\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}', '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}']);
  assert.match(html, /<span class="math-inline">/);
  assert.equal(html.match(/<div class="math-block">/g)?.length, 2);
  assert.match(html, /<p>depois<\/p>/);
});

test('formulas: money, an escaped \\$ and code stay text', () => {
  for (const text of ['Custa $5 e $10 hoje.', 'Total de $5.', 'Preço \\$3 e \\$4.', 'Use `$x$` no código.', 'Entre $ x $ não.']) {
    assert.deepEqual(drawn(markdownToHtml(text)), [], text);
  }
  assert.match(markdownToHtml('Use `$x$` no código.'), /<code>\$x\$<\/code>/);
});

test('formulas: no link or HTML gets out of a formula, and an error shows its source', () => {
  const html = markdownToHtml('$\\href{javascript:alert(1)}{x}$ e $\\htmlClass{a}{b}$ e $<img src=x onerror=1>$');
  assert.doesNotMatch(html.replace(/<annotation[\s\S]*?<\/annotation>/g, ''), /href=|<img|class="a"/);
  assert.match(markdownToHtml('Erro $\\frac{1$.'), /katex-error[^>]*>\\frac\{1</);
});

test('formulas: the formatted editor reads them as formulas and writes the same LaTeX back', () => {
  const manager = new MarkdownManager({ extensions: [StarterKit.configure({ codeBlock: false }), MathBlock, MathInline, ...RawMarkdown] });
  const source = 'A área é $\\pi r^2$ e custa $5 ou $10.\n\n$$\n\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}\n$$\n\nFim.';
  const doc = manager.parse(source);
  const types: string[] = [];
  const walk = (node: { type: string; content?: unknown[] }) => { types.push(node.type); for (const child of node.content ?? []) walk(child as typeof node); };
  walk(doc as { type: string; content?: unknown[] });
  assert.equal(types.filter((type) => type === 'mathInline').length, 1);
  assert.equal(types.filter((type) => type === 'mathBlock').length, 1);
  assert.equal(manager.serialize(doc), source);
});

test('formulas: doc-check points to a formula KaTeX cannot read', () => {
  const problems = checkMarkdown('# T\n\nBoa $x^2$ e ruim $\\frac{1$.\n\n$$\n\\sqrt{\n$$\n');
  assert.deepEqual(problems.filter((p) => p.rule === 'formula').map((p) => p.line), [3, 5]);
});

test('formulas: the installer carries KaTeX for the PDF export, which runs outside the app bundle', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const katex = pkg.build.extraResources.find((r: { from: string }) => r.from === 'node_modules/katex');
  assert.equal(katex?.to, 'framework/node_modules/katex');
  assert.ok(katex.filter.includes('dist/katex.mjs') && katex.filter.includes('package.json'));
});
