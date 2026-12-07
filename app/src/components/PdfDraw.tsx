// "Draw" on a PDF: a layer over the pages to scribble with a pen, a free marker, lines, arrows, rectangles, ellipses
// and texts, in the PDF's colours. What is drawn stays here (Ctrl+Z takes the last one back) until Save draws it into
// the PDF as standard annotations (desktop/pdf-local.ts), which every viewer shows. The eraser takes a drawing back
// out: one not saved yet at once, a saved one through the same delete as a comment.
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import type { PdfComment, PdfDrawKind, PdfShape } from '../api';
import { t } from '../i18n';
import { confirmDialog } from '../dialogs';
import { COLORS, SWATCH as PALETTE } from '../md-comments';

const SWATCH: Record<string, string> = PALETTE;
import { colorName } from './CommentColors';
import { IconTrash, IconX } from './Icons';

type Tool = PdfDrawKind | 'eraser';
const DRAWING_TYPES = new Set(['Ink', 'Line', 'Square', 'Circle', 'FreeText']); // what a saved drawing is (desktop/pdfcraft.ts)
const STROKE = { 1: 1.5, 2: 3, 3: 6 } as const; // as desktop/pdf-local.ts writes them, in points
const TEXT_SIZE = { 1: 12, 2: 16, 3: 22 } as const;

const glyph = (d: ReactNode) => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const TOOLS: { id: Tool; label: () => string; icon: ReactNode }[] = [
  { id: 'pen', label: () => t('Pen'), icon: glyph(<path d="M4 20l4-1 11-11-3-3L5 16z" />) },
  { id: 'marker', label: () => t('Highlighter'), icon: glyph(<><path d="M9 15l-4 5h6l2-2" /><path d="M9 15l8-11 4 3-8 11z" /></>) },
  { id: 'line', label: () => t('Line'), icon: glyph(<path d="M4 20L20 4" />) },
  { id: 'arrow', label: () => t('Arrow'), icon: glyph(<><path d="M4 20L20 4" /><path d="M11 4h9v9" /></>) },
  { id: 'rect', label: () => t('Rectangle'), icon: glyph(<rect x="4" y="6" width="16" height="12" rx="1" />) },
  { id: 'ellipse', label: () => t('Ellipse'), icon: glyph(<ellipse cx="12" cy="12" rx="9" ry="6" />) },
  { id: 'text', label: () => t('Text'), icon: glyph(<path d="M5 6h14M12 6v13" />) },
  { id: 'eraser', label: () => t('Eraser: click a drawing to remove it'), icon: glyph(<><path d="M8 20h12" /><path d="M5 15l9-9 5 5-8 8H8z" /></>) },
];

interface Props {
  stage: HTMLDivElement | null;
  px: number; // screen pixels per PDF point
  comments: PdfComment[];
  busy: boolean;
  onSave: (shapes: PdfShape[]) => Promise<boolean>;
  onErase: (id: string) => void;
  onClose: () => void;
}

interface Typing { page: number; x: number; y: number; text: string }

export function PdfDraw({ stage, px, comments, busy, onSave, onErase, onClose }: Props) {
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState('red');
  const [width, setWidth] = useState<1 | 2 | 3>(2);
  const [shapes, setShapes] = useState<PdfShape[]>([]);
  const [current, setCurrent] = useState<PdfShape | null>(null);
  const [typing, setTyping] = useState<Typing | null>(null);
  const layer = useRef<HTMLDivElement>(null);

  // The page under a point of the screen, and the point on it in PDF points from its top-left.
  const at = (cx: number, cy: number): { page: number; x: number; y: number } | null => {
    for (const el of stage?.querySelectorAll<HTMLElement>('.pdf-page') ?? []) {
      const r = el.getBoundingClientRect();
      if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) {
        return { page: Number(el.dataset.page), x: Math.round(((cx - r.left) / px) * 100) / 100, y: Math.round(((cy - r.top) / px) * 100) / 100 };
      }
    }
    return null;
  };
  // Where a page's point is drawn on this layer.
  const screen = (page: number): ((p: number[]) => [number, number]) | null => {
    const el = stage?.querySelector<HTMLElement>(`.pdf-page[data-page="${page}"]`);
    const box = layer.current?.getBoundingClientRect();
    if (!el || !box) return null;
    const r = el.getBoundingClientRect();
    return (p) => [r.left - box.left + p[0] * px, r.top - box.top + p[1] * px];
  };

  const commitText = (done: Typing | null) => {
    setTyping(null);
    if (done && done.text.trim()) setShapes((all) => [...all, { kind: 'text', page: done.page, points: [[done.x, done.y]], color, width, text: done.text.slice(0, 2000) }]);
  };

  // The eraser: a drawing not saved yet first (the last one under the point), then the smallest saved one.
  const erase = (spot: { page: number; x: number; y: number }) => {
    const near = 6 / px; // six screen pixels around it
    const hit = [...shapes].reverse().find((s) => {
      if (s.page !== spot.page) return false;
      const xs = s.points.map((p) => p[0]), ys = s.points.map((p) => p[1]);
      const high = s.kind === 'text' ? (TEXT_SIZE[s.width] * 1.2) * ((s.text ?? '').split('\n').length) : 0;
      return spot.x >= Math.min(...xs) - near && spot.x <= Math.max(...xs) + near + (s.kind === 'text' ? 200 : 0) && spot.y >= Math.min(...ys) - near && spot.y <= Math.max(...ys) + near + high;
    });
    if (hit) { setShapes((all) => all.filter((s) => s !== hit)); return; }
    const saved = comments.filter((c) => c.page === spot.page && DRAWING_TYPES.has(c.type) && c.rect
      && spot.x >= c.rect[0] - 2 && spot.x <= c.rect[2] + 2 && spot.y >= c.rect[1] - 2 && spot.y <= c.rect[3] + 2)
      .sort((a, b) => ((a.rect![2] - a.rect![0]) * (a.rect![3] - a.rect![1])) - ((b.rect![2] - b.rect![0]) * (b.rect![3] - b.rect![1])));
    if (saved[0]) onErase(saved[0].id);
  };

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || busy) return;
    const spot = at(e.clientX, e.clientY);
    if (!spot) return;
    e.preventDefault();
    if (typing) { commitText(typing); return; }
    if (tool === 'eraser') { erase(spot); return; }
    if (tool === 'text') { setTyping({ page: spot.page, x: spot.x, y: spot.y, text: '' }); return; }
    e.currentTarget.setPointerCapture(e.pointerId);
    setCurrent({ kind: tool, page: spot.page, points: [[spot.x, spot.y], [spot.x, spot.y]], color, width });
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!current) return;
    const spot = at(e.clientX, e.clientY);
    if (!spot || spot.page !== current.page) return;
    const p = [spot.x, spot.y];
    if (current.kind === 'pen' || current.kind === 'marker') {
      const last = current.points.at(-1)!;
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 1.5 || current.points.length >= 5000) return;
      setCurrent({ ...current, points: [...current.points, p] });
    } else setCurrent({ ...current, points: [current.points[0], p] });
  };
  const up = () => {
    const done = current;
    setCurrent(null);
    if (!done) return;
    const [a, b] = [done.points[0], done.points.at(-1)!];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 2) return; // a click, not a stroke
    setShapes((all) => [...all, done]);
  };

  const close = async () => {
    if (shapes.length && !await confirmDialog(t('Discard what you drew and not save it?'), { danger: true })) return;
    onClose();
  };
  const save = () => { void onSave(shapes).then((ok) => { if (ok) setShapes([]); }); };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (typing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); setShapes((all) => all.slice(0, -1)); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [typing]);

  // The SVG of one shape on this layer: the same geometry the PDF gets.
  const draw = (s: PdfShape, key: string | number) => {
    const to = screen(s.page);
    if (!to) return null;
    const hex = SWATCH[s.color] ?? s.color;
    const w = STROKE[s.width] * px * (s.kind === 'marker' ? 4 : 1);
    const pts = s.points.map(to);
    const common = { key, stroke: hex, strokeWidth: w, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
    if (s.kind === 'pen' || s.kind === 'marker') return <polyline {...common} points={pts.map((p) => p.join(',')).join(' ')} opacity={s.kind === 'marker' ? 0.4 : 1} />;
    if (s.kind === 'text') {
      const size = TEXT_SIZE[s.width] * px;
      return <text key={key} x={pts[0][0]} y={pts[0][1]} fill={hex} fontSize={size} fontFamily="Helvetica, Arial, sans-serif">
        {(s.text ?? '').split('\n').map((line, i) => <tspan key={i} x={pts[0][0]} dy={i ? size * 1.2 : size * 0.98}>{line}</tspan>)}
      </text>;
    }
    const [[x1, y1], [x2, y2]] = pts;
    if (s.kind === 'rect') return <rect {...common} x={Math.min(x1, x2)} y={Math.min(y1, y2)} width={Math.abs(x2 - x1)} height={Math.abs(y2 - y1)} />;
    if (s.kind === 'ellipse') return <ellipse {...common} cx={(x1 + x2) / 2} cy={(y1 + y2) / 2} rx={Math.abs(x2 - x1) / 2} ry={Math.abs(y2 - y1) / 2} />;
    const head = s.kind === 'arrow' ? (() => {
      const len = (STROKE[s.width] * 3 + 8) * px, angle = Math.atan2(y2 - y1, x2 - x1);
      const wing = (d: number) => `${x2 - len * Math.cos(angle + d)},${y2 - len * Math.sin(angle + d)}`;
      return ` M${wing(0.44)} L${x2},${y2} L${wing(-0.44)}`;
    })() : '';
    return <path {...common} d={`M${x1},${y1} L${x2},${y2}${head}`} />;
  };

  const typingAt = typing ? screen(typing.page)?.([typing.x, typing.y]) : null;
  return (
    <div ref={layer} className={`pdf-draw tool-${tool}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setCurrent(null)}>
      <div className="pdf-draw-bar" role="toolbar" aria-label={t('Draw')} onPointerDown={(e) => e.stopPropagation()}>
        {TOOLS.map((x) => (
          <button key={x.id} type="button" className={`icon-btn${tool === x.id ? ' on' : ''}`} aria-pressed={tool === x.id} title={x.label()} aria-label={x.label()}
            onClick={() => { commitText(typing); setTool(x.id); }}>{x.icon}</button>
        ))}
        <span className="pdf-draw-sep" />
        <div className="pdf-colors" role="radiogroup" aria-label={t('Color')}>
          {COLORS.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={colorName(c)} title={colorName(c)}
              className={`pdf-color${color === c ? ' on' : ''}`} onClick={() => setColor(c)}><span style={{ background: SWATCH[c] }} /></button>
          ))}
        </div>
        <span className="pdf-draw-sep" />
        {([1, 2, 3] as const).map((w) => (
          <button key={w} type="button" className={`icon-btn${width === w ? ' on' : ''}`} aria-pressed={width === w}
            title={[t('Thin'), t('Medium'), t('Thick')][w - 1]} aria-label={[t('Thin'), t('Medium'), t('Thick')][w - 1]} onClick={() => setWidth(w)}>
            <span className="pdf-draw-width" style={{ height: STROKE[w] + 1 }} />
          </button>
        ))}
        <span className="pdf-draw-sep" />
        <button type="button" className="icon-btn" disabled={!shapes.length} title={t('Undo (Ctrl+Z)')} aria-label={t('Undo (Ctrl+Z)')} onClick={() => setShapes((all) => all.slice(0, -1))}>↶</button>
        <button type="button" className="icon-btn" disabled={!shapes.length} title={t('Clear what is not saved')} aria-label={t('Clear what is not saved')} onClick={() => setShapes([])}><IconTrash size={15} /></button>
        <button type="button" className="btn btn-sm" disabled={!shapes.length || busy} onClick={save}>{busy ? t('Saving…') : t('Save drawing')}</button>
        <button type="button" className="icon-btn" title={t('Close drawing')} aria-label={t('Close drawing')} onClick={() => { void close(); }}><IconX size={16} /></button>
      </div>
      <svg className="pdf-draw-svg" aria-hidden="true">
        {shapes.map((s, i) => draw(s, i))}
        {current && draw(current, 'now')}
      </svg>
      {typing && typingAt && (
        <textarea className="pdf-draw-text" autoFocus rows={2} value={typing.text} maxLength={2000} aria-label={t('Text')}
          style={{ left: typingAt[0], top: typingAt[1], color: SWATCH[color], fontSize: TEXT_SIZE[width] * px }}
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => setTyping({ ...typing, text: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { e.stopPropagation(); setTyping(null); }
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitText(typing); }
          }}
          onBlur={() => commitText(typing)} />
      )}
    </div>
  );
}
