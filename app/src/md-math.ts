// Formulas in Markdown for the formatted editor: $…$ inside a line (mathInline) and $$…$$ on a line of its own
// (mathBlock), read and written back as the same LaTeX. Pure: the box that draws and edits them is added by
// components/MathFormula.tsx.

import { Node, nodeInputRule, type MarkdownToken } from '@tiptap/core';

// $…$ hugging the formula, the closing $ not followed by a digit ("$5 and $10" stays text), as markdown.mjs reads it.
const INLINE = /^\$(?=[^\s$])((?:\\.|[^$\\\n])+?)(?<=[^\s\\])\$(?!\d)/;
// $$ … $$ alone on its lines (or on one line).
const BLOCK = /^ {0,3}\$\$([\s\S]*?)\$\$[ \t]*(?:\n|$)/;

export const MathInline = Node.create({
  name: 'mathInline',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({ tex: { default: '' } }),
  parseHTML: () => [{ tag: 'span[data-math-inline]', getAttrs: (el) => ({ tex: el.getAttribute('data-math-inline') ?? '' }) }],
  renderHTML: ({ node }) => ['span', { 'data-math-inline': node.attrs.tex }, `$${node.attrs.tex}$`],
  // Typing $x^2$ turns it into a formula.
  addInputRules() {
    return [nodeInputRule({ find: /(?:^|\s)(\$(?=[^\s$])([^$\n]*[^\s$\\])\$)$/, type: this.type, getAttributes: (m) => ({ tex: m[2] }) })];
  },
  markdownTokenName: 'mathInline',
  markdownTokenizer: {
    name: 'mathInline',
    level: 'inline',
    start: (src) => src.indexOf('$'),
    tokenize: (src) => {
      const found = INLINE.exec(src);
      return found ? ({ type: 'mathInline', raw: found[0], text: found[1] } as MarkdownToken) : undefined;
    },
  },
  parseMarkdown: (token) => ({ type: 'mathInline', attrs: { tex: String(token.text ?? '') } }),
  renderMarkdown: (node) => `$${String(node.attrs?.tex ?? '')}$`,
});

export const MathBlock = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,
  addAttributes: () => ({ tex: { default: '' } }),
  parseHTML: () => [{ tag: 'div[data-math-block]', getAttrs: (el) => ({ tex: el.getAttribute('data-math-block') ?? '' }) }],
  renderHTML: ({ node }) => ['div', { 'data-math-block': node.attrs.tex }, `$$${node.attrs.tex}$$`],
  // $$ and a space at the start of a line opens a new formula block.
  addInputRules() {
    return [nodeInputRule({ find: /^\$\$\s$/, type: this.type, getAttributes: () => ({ tex: '' }) })];
  },
  markdownTokenName: 'mathBlock',
  markdownTokenizer: {
    name: 'mathBlock',
    level: 'block',
    start: (src) => src.search(/^ {0,3}\$\$/m),
    tokenize: (src) => {
      const found = BLOCK.exec(src);
      return found && found[1].trim() ? ({ type: 'mathBlock', raw: found[0], text: found[1].trim() } as MarkdownToken) : undefined;
    },
  },
  parseMarkdown: (token) => ({ type: 'mathBlock', attrs: { tex: String(token.text ?? '') } }),
  renderMarkdown: (node) => `$$\n${String(node.attrs?.tex ?? '')}\n$$`,
});


