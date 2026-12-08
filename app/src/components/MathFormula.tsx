// Formulas in the formatted editor: $…$ inside a line (mathInline) and $$…$$ on a line of its own (mathBlock).
// The file keeps the LaTeX; the editor draws it with KaTeX as MathML, as the reading view, the chat and the PDF do
// (scripts/lib/markdown.mjs). The nodes are in md-math.ts; a click opens a box with the source, a live preview and
// buttons for the usual shapes.

import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { MathBlock, MathInline } from '../md-math';
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import katex from 'katex';
import { t } from '../i18n';

const draw = (tex: string, display: boolean) =>
  katex.renderToString(tex, { displayMode: display, throwOnError: false, output: 'mathml', strict: 'ignore', maxSize: 50, maxExpand: 500 });

// # marks where the cursor goes after the shape is inserted.
const SHAPES: { glyph: string; tip: string; tex: string }[] = [
  { glyph: 'a⁄b', tip: 'Fraction', tex: '\\frac{#}{}' },
  { glyph: 'xⁿ', tip: 'Power', tex: '^{#}' },
  { glyph: 'xₙ', tip: 'Subscript', tex: '_{#}' },
  { glyph: '√', tip: 'Square root', tex: '\\sqrt{#}' },
  { glyph: 'ⁿ√', tip: 'Nth root', tex: '\\sqrt[#]{}' },
  { glyph: 'Σ', tip: 'Sum', tex: '\\sum_{i=1}^{n} #' },
  { glyph: 'Π', tip: 'Product', tex: '\\prod_{i=1}^{n} #' },
  { glyph: '∫', tip: 'Integral', tex: '\\int_{a}^{b} # \\, dx' },
  { glyph: 'lim', tip: 'Limit', tex: '\\lim_{x \\to #} ' },
  { glyph: 'd⁄dx', tip: 'Derivative', tex: '\\frac{d#}{dx}' },
  { glyph: '∂', tip: 'Partial derivative', tex: '\\frac{\\partial #}{\\partial x}' },
  { glyph: '[ ]', tip: 'Matrix', tex: '\\begin{pmatrix} # & b \\\\ c & d \\end{pmatrix}' },
  { glyph: '{', tip: 'System of equations', tex: '\\begin{cases} # \\\\  \\end{cases}' },
  { glyph: 'v⃗', tip: 'Vector', tex: '\\vec{#}' },
  { glyph: '|x|', tip: 'Absolute value', tex: '\\left| # \\right|' },
  { glyph: 'x̄', tip: 'Bar', tex: '\\overline{#}' },
];

const SYMBOLS: [string, string][] = [
  ['α', '\\alpha'], ['β', '\\beta'], ['γ', '\\gamma'], ['δ', '\\delta'], ['Δ', '\\Delta'], ['θ', '\\theta'], ['λ', '\\lambda'],
  ['μ', '\\mu'], ['π', '\\pi'], ['σ', '\\sigma'], ['φ', '\\varphi'], ['ω', '\\omega'], ['Ω', '\\Omega'],
  ['≤', '\\le'], ['≥', '\\ge'], ['≠', '\\ne'], ['≈', '\\approx'], ['±', '\\pm'], ['×', '\\times'], ['÷', '\\div'], ['·', '\\cdot'],
  ['∞', '\\infty'], ['→', '\\to'], ['⇒', '\\Rightarrow'], ['⇔', '\\Leftrightarrow'], ['∈', '\\in'], ['∉', '\\notin'],
  ['⊂', '\\subset'], ['∪', '\\cup'], ['∩', '\\cap'], ['∀', '\\forall'], ['∃', '\\exists'], ['∅', '\\emptyset'], ['°', '^\\circ'],
];

function FormulaView({ node, updateAttributes, deleteNode, selected, editor }: ReactNodeViewProps) {
  const display = node.type.name === 'mathBlock';
  const tex = String(node.attrs.tex ?? '');
  // A new formula (empty) opens for editing.
  const [draft, setDraft] = useState<string | null>(tex ? null : '');
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (draft !== null) area.current?.focus(); }, [draft !== null]);

  const close = (keep: boolean) => {
    const next = keep ? (draft ?? '').trim() : tex;
    setDraft(null);
    if (!next) { deleteNode(); return; }
    if (next !== tex) updateAttributes({ tex: next });
    editor.commands.focus();
  };
  const put = (shape: string) => {
    const box = area.current;
    if (!box || draft === null) return;
    const at = shape.indexOf('#');
    const text = shape.replace('#', '');
    const { selectionStart: from, selectionEnd: to } = box;
    setDraft(draft.slice(0, from) + text + draft.slice(to));
    const caret = from + (at < 0 ? text.length : at);
    requestAnimationFrame(() => { box.focus(); box.setSelectionRange(caret, caret); });
  };
  const keys = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape') { event.preventDefault(); close(false); }
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); close(true); }
  };

  const Tag = display ? 'div' : 'span';
  return (
    <NodeViewWrapper as={Tag} className={`math-node ${display ? 'math-block' : 'math-inline'}${selected ? ' on' : ''}`}>
      <Tag className="math-node-shown" title={draft === null ? t('Click to edit the formula') : undefined}
        onClick={() => { if (draft === null) setDraft(tex); }}
        dangerouslySetInnerHTML={{ __html: tex ? draw(tex, display) : `<span class="muted">${t('Formula')}</span>` }} />
      {draft !== null && (
        <span className="math-edit" contentEditable={false} onMouseDown={(event) => event.stopPropagation()}
          onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as globalThis.Node | null)) close(true); }}>
          <span className="math-edit-tools">
            {SHAPES.map((shape) => (
              <button key={shape.tip} type="button" className="math-edit-tool" title={t(shape.tip)} aria-label={t(shape.tip)}
                onClick={() => put(shape.tex)}>{shape.glyph}</button>
            ))}
          </span>
          <span className="math-edit-tools math-edit-symbols">
            {SYMBOLS.map(([glyph, command]) => (
              <button key={command} type="button" className="math-edit-tool" title={command} aria-label={command}
                onClick={() => put(command + ' ')}>{glyph}</button>
            ))}
          </span>
          <textarea ref={area} className="math-edit-source" spellCheck={false} rows={display ? 3 : 1} value={draft}
            placeholder={t('LaTeX, for example \\frac{a}{b}')} aria-label={t('Formula in LaTeX')}
            onChange={(event) => setDraft(event.target.value)} onKeyDown={keys} />
          <span className="math-edit-preview" aria-live="polite"
            dangerouslySetInnerHTML={{ __html: draft.trim() ? draw(draft, true) : '' }} />
          <span className="math-edit-hint muted small">{t('Enter saves, Shift+Enter breaks the line, Esc cancels')}</span>
        </span>
      )}
    </NodeViewWrapper>
  );
}

const view = (as: 'div' | 'span') => ReactNodeViewRenderer(FormulaView, {
  as,
  ignoreMutation: () => true,
  stopEvent: ({ event }) => event.target instanceof Element && Boolean(event.target.closest('.math-edit')),
});

export const MathFormulas = [MathBlock.extend({ addNodeView: () => view('div') }), MathInline.extend({ addNodeView: () => view('span') })];
