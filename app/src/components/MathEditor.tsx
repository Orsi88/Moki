// The editor of a ```math block: a Cartesian plane to draw on (points, segments, lines, circles, polygons, texts),
// a line to type objects in (A = (1, 2), f(x) = x^2) and a panel with the mathematics of each object, in KaTeX.
// The scene, its mathematics and its picture come from scripts/lib/math (the same code draws the block in the
// document and in the PDF); this file only turns pointer and keyboard into scene changes. Loaded on first use.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import './math-editor.css';
import { t } from '../i18n';
import { useModalLayer } from '../modal-layer';
import { IconCheck, IconEye, IconEyeOff, IconFitScreen, IconGrid, IconSelect, IconTrash } from './Icons';
import { fmt } from '../../../scripts/lib/math/expr.ts';
import {
  applyCommand, describe, fitView, nextId, parseScene, removeObject, resolve, serializeScene,
  type CommandError, type MathObj, type MeasureName, type Scene,
} from '../../../scripts/lib/math/scene.ts';
import { colorOf, frame, gridStep, hitTest, renderSvg } from '../../../scripts/lib/math/render.ts';
import { is3d } from '../../../scripts/lib/math/scene3d.ts';
import { MathEditor3D } from './MathEditor3D';

type Tool = 'move' | 'point' | 'segment' | 'line' | 'circle' | 'polygon' | 'text' | 'delete';
type Drag = { kind: 'point'; id: string; start: Scene; moved: boolean } | { kind: 'pan'; x: number; y: number; start: Scene };
const HISTORY = 100;

const glyph = (d: ReactNode) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const TOOLS: { id: Tool; label: () => string; icon: ReactNode }[] = [
  { id: 'move', label: () => t('Move and select'), icon: <IconSelect size={18} /> },
  { id: 'point', label: () => t('Point'), icon: glyph(<circle cx="12" cy="12" r="3" fill="currentColor" />) },
  { id: 'segment', label: () => t('Segment between two points'), icon: glyph(<><path d="M6 18L18 6" /><circle cx="6" cy="18" r="2" fill="currentColor" /><circle cx="18" cy="6" r="2" fill="currentColor" /></>) },
  { id: 'line', label: () => t('Line through two points'), icon: glyph(<><path d="M2 22L22 2" /><circle cx="8" cy="16" r="2" fill="currentColor" /><circle cx="16" cy="8" r="2" fill="currentColor" /></>) },
  { id: 'circle', label: () => t('Circle: center, then a point on it'), icon: glyph(<><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="1.5" fill="currentColor" /></>) },
  { id: 'polygon', label: () => t('Polygon: click the points, then the first again'), icon: glyph(<path d="M5 19l2-12 11 -2 2 10z" />) },
  { id: 'text', label: () => t('Text'), icon: glyph(<path d="M5 6h14M12 6v13" />) },
  { id: 'delete', label: () => t('Delete what you click'), icon: <IconTrash size={18} /> },
];
const HINT: Partial<Record<Tool, () => string>> = {
  point: () => t('Click the plane to place a point.'),
  segment: () => t('Click two points (or empty spots, which become points).'),
  line: () => t('Click two points (or empty spots, which become points).'),
  circle: () => t('Click the center, then a point the circle passes through.'),
  polygon: () => t('Click each corner; to close, click the first one again, double-click or press Enter.'),
  text: () => t('Click where the text goes, then write it in the panel.'),
  delete: () => t('Click an object to delete it with everything built on it.'),
};
const MEASURE: Record<MeasureName, () => string> = {
  slope: () => t('slope'), intercept: () => t('y-intercept'), length: () => t('length'), radius: () => t('radius'),
  area: () => t('area'), perimeter: () => t('perimeter'), circumference: () => t('circumference'),
};
const COMMAND_ERROR: Record<CommandError, () => string> = {
  syntax: () => t('Write A = (1, 2), f(x) = x^2, y = 2x + 1 or reta(A, B).'),
  points: () => t('Name points that exist: segmento(A, B), reta(A, B), círculo(A, 2), círculo(A, B), polígono(A, B, C).'),
  taken: () => t('That name is already used by another kind of object.'),
  coords: () => t('A point needs two numbers: A = (1, 2).'),
  expr: () => t('This expression could not be read. Use x, numbers, + - * / ^, sen(x), cos(x), raiz(x), abs(x), ln(x), pi...'),
};

const tex = (latex: string) => katex.renderToString(latex, { throwOnError: false, output: 'html' });

// A 3D block ("view": {"3d": true}) opens its own editor (MathEditor3D): the same frame, rotation instead of a plane.
export function MathEditor(props: { source: string; onSave: (body: string) => void; onClose: () => void }) {
  const [three] = useState(() => { try { return is3d(JSON.parse(props.source)); } catch { return false; } });
  return three ? <MathEditor3D {...props} /> : <MathEditor2D {...props} />;
}

function MathEditor2D({ source, onSave, onClose }: { source: string; onSave: (body: string) => void; onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  // Esc first drops a construction in progress (the second point of a line...), then closes.
  useModalLayer(host, () => escape());
  const [initial] = useState(() => parseScene(source));
  const [scene, setScene] = useState<Scene>(() => initial.scene ?? { view: fitView({ view: { x: [-10, 10], y: [-6, 6], grid: true, axes: true }, objects: [] }), objects: [] });
  const [past, setPast] = useState<Scene[]>([]);
  const [future, setFuture] = useState<Scene[]>([]);
  const [tool, setTool] = useState<Tool>('move');
  const [pending, setPending] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [snap, setSnap] = useState(true);
  const [input, setInput] = useState('');
  const [inputError, setInputError] = useState('');
  const [inputNote, setInputNote] = useState('');
  const [size, setSize] = useState({ width: 800, height: 500 });
  const plane = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const drag = useRef<Drag | null>(null);
  const latest = useRef(scene);
  latest.current = scene;

  useEffect(() => {
    const box = plane.current;
    if (!box) return;
    const watch = new ResizeObserver(() => setSize({ width: Math.max(200, Math.round(box.clientWidth)), height: Math.max(160, Math.round(box.clientHeight)) }));
    watch.observe(box);
    return () => watch.disconnect();
  }, []);

  const f = useMemo(() => frame(scene.view, size.width, size.height), [scene.view, size]);
  const svg = useMemo(() => renderSvg(scene, { ...size, selected: selected ?? pending[pending.length - 1], draft: tool === 'polygon' ? pending : undefined }), [scene, size, selected, pending, tool]);
  const resolved = useMemo(() => resolve(scene), [scene]);

  const commit = (next: Scene, from: Scene = scene) => {
    setPast((p) => [...p.slice(-HISTORY + 1), from]);
    setFuture([]);
    setScene(next);
  };
  const undo = () => {
    const prev = past[past.length - 1];
    if (!prev) return;
    setPast(past.slice(0, -1));
    setFuture([scene, ...future]);
    setScene(prev);
    setPending([]);
  };
  const redo = () => {
    const next = future[0];
    if (!next) return;
    setFuture(future.slice(1));
    setPast([...past, scene]);
    setScene(next);
  };
  const update = (id: string, patch: Partial<MathObj>) => commit({ ...scene, objects: scene.objects.map((o) => (o.id === id ? { ...o, ...patch } as MathObj : o)) });
  const remove = (id: string) => { commit(removeObject(scene, id)); if (selected === id) setSelected(null); setPending([]); };
  const pickTool = (next: Tool) => { setTool(next); setPending([]); };

  // Where the pointer is, in plane coordinates; on the grid when the magnet is on.
  const spot = (event: { clientX: number; clientY: number }) => {
    const rect = plane.current?.getBoundingClientRect();
    const px = event.clientX - (rect?.left ?? 0);
    const py = event.clientY - (rect?.top ?? 0);
    const step = gridStep(f);
    const round = (v: number) => (snap ? Math.round(v / step) * step : Number(v.toFixed(4)));
    return { px, py, x: Number(fmt(round(f.wx(px)))), y: Number(fmt(round(f.wy(py)))) };
  };
  // The point under the pointer, or a new one there (part of the same change).
  const pointAt = (base: Scene, at: ReturnType<typeof spot>): { scene: Scene; id: string } => {
    const hit = hitTest(base, f, at.px, at.py);
    if (hit && base.objects.find((o) => o.id === hit)?.type === 'point') return { scene: base, id: hit };
    const id = nextId(base, 'point');
    return { scene: { ...base, objects: [...base.objects, { id, type: 'point', x: at.x, y: at.y }] }, id };
  };

  const typing = (target: EventTarget | null) => target instanceof HTMLElement && !!target.closest('input, textarea, select');
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    // Out of a field, so Enter (close the polygon) and Ctrl+Z reach the editor again.
    if (typing(document.activeElement)) host.current?.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    const at = spot(event);
    const hit = hitTest(scene, f, at.px, at.py);
    const hitObj = scene.objects.find((o) => o.id === hit);
    if (tool === 'move') {
      setSelected(hit);
      drag.current = hitObj?.type === 'point' ? { kind: 'point', id: hitObj.id, start: scene, moved: false } : { kind: 'pan', x: event.clientX, y: event.clientY, start: scene };
      return;
    }
    if (tool === 'delete') { if (hit) remove(hit); return; }
    if (tool === 'text') {
      const id = nextId(scene, 'other');
      commit({ ...scene, objects: [...scene.objects, { id, type: 'text', x: at.x, y: at.y, text: t('Text') }] });
      setSelected(id);
      return;
    }
    if (tool === 'point') {
      if (hitObj?.type === 'point') { setSelected(hitObj.id); return; }
      const made = pointAt(scene, at);
      commit(made.scene);
      setSelected(made.id);
      return;
    }
    const made = pointAt(scene, at);
    const picked = [...pending, made.id];
    let next = made.scene;
    if (tool === 'polygon') {
      if (picked.length > 3 && made.id === picked[0]) {
        const id = nextId(next, 'other');
        next = { ...next, objects: [...next.objects, { id, type: 'polygon', points: picked.slice(0, -1) }] };
        setPending([]);
        setSelected(id);
      } else setPending(picked.length > 1 && made.id === picked[picked.length - 2] ? pending : picked);
    } else if (picked.length === 2) {
      if (picked[0] === picked[1]) { setPending(pending); return; }
      const id = nextId(next, 'other');
      const [a, b] = picked;
      const obj: MathObj = tool === 'segment' ? { id, type: 'segment', from: a, to: b }
        : tool === 'line' ? { id, type: 'line', through: [a, b] } : { id, type: 'circle', center: a, through: b };
      next = { ...next, objects: [...next.objects, obj] };
      setPending([]);
      setSelected(id);
    } else setPending(picked);
    if (next !== scene) commit(next);
  };
  const closePolygon = () => {
    if (tool !== 'polygon' || pending.length < 3) return;
    const id = nextId(scene, 'other');
    commit({ ...scene, objects: [...scene.objects, { id, type: 'polygon', points: pending }] });
    setPending([]);
    setSelected(id);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'point') {
      const at = spot(event);
      d.moved = true;
      setScene((s) => ({ ...s, objects: s.objects.map((o) => (o.id === d.id && o.type === 'point' ? { ...o, x: at.x, y: at.y } : o)) }));
    } else {
      const dx = (event.clientX - d.x) / f.scale;
      const dy = (event.clientY - d.y) / f.scale;
      const v = d.start.view;
      setScene((s) => ({ ...s, view: { ...s.view, x: [v.x[0] - dx, v.x[1] - dx], y: [v.y[0] + dy, v.y[1] + dy] } }));
    }
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.kind === 'point' && d.moved) commit(latest.current, d.start);
  };

  // Scroll zooms around the pointer. Not passive, so the page does not scroll too.
  useEffect(() => {
    const box = plane.current;
    if (!box) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const s = latest.current;
      const rect = box.getBoundingClientRect();
      const fr = frame(s.view, rect.width, rect.height);
      const wx = fr.wx(event.clientX - rect.left);
      const wy = fr.wy(event.clientY - rect.top);
      const k = event.deltaY > 0 ? 1.15 : 1 / 1.15;
      const span = (fr.x1 - fr.x0) * k;
      if (span < 1e-3 || span > 1e5) return;
      setScene({ ...s, view: { ...s.view, x: [wx - (wx - fr.x0) * k, wx + (fr.x1 - wx) * k], y: [wy - (wy - fr.y0) * k, wy + (fr.y1 - wy) * k] } });
    };
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => box.removeEventListener('wheel', onWheel);
  }, []);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (typing(event.target)) return;
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); return; }
    if (mod && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); return; }
    if ((event.key === 'Delete' || event.key === 'Backspace') && selected) { event.preventDefault(); remove(selected); return; }
    if (event.key === 'Enter') closePolygon();
  };
  const escape = () => { if (pending.length) setPending([]); else onClose(); };

  const submitInput = () => {
    const result = applyCommand(scene, input);
    if ('error' in result) { setInputError(COMMAND_ERROR[result.error]()); return; }
    commit(result.scene);
    setSelected(result.id);
    setInput('');
    setInputError('');
    setInputNote(result.replaced ? t('{name} already existed and was updated (Ctrl+Z undoes it).', { name: result.id }) : '');
  };
  const startFunction = () => { setInput(`${nextId(scene, 'other')}(x) = `); setInputError(''); inputRef.current?.focus(); };

  const hint = pending.length && tool === 'polygon' ? t('{n} corners: click the first one again, double-click or press Enter to close.', { n: String(pending.length) })
    : pending.length ? t('Now the second point.') : HINT[tool]?.() ?? t('Drag points to move them; drag the plane to look around; scroll to zoom.');

  return (
    <div ref={host} className="drawing-editor math-editor" role="dialog" aria-modal="true" aria-label={t('Math graph')} tabIndex={-1} onKeyDown={onKeyDown}>
      <div className="drawing-editor-bar">
        <span className="math-editor-title">{t('Math graph')}</span>
        <button type="button" className="icon-btn" onClick={undo} disabled={!past.length} title={t('Undo (Ctrl+Z)')} aria-label={t('Undo (Ctrl+Z)')}>↶</button>
        <button type="button" className="icon-btn" onClick={redo} disabled={!future.length} title={t('Redo (Ctrl+Y)')} aria-label={t('Redo (Ctrl+Y)')}>↷</button>
        <label className="math-editor-check small" title={t('Show the formula of each object under the graph, in the document and in the PDF')}>
          <input type="checkbox" checked={!!scene.view.formulas}
            onChange={(event) => commit({ ...scene, view: { ...scene.view, formulas: event.target.checked || undefined } })} /> {t('Formulas in the document')}
        </label>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>{t('Cancel')}</button>
        <button type="button" className="btn btn-icon" onClick={() => onSave(serializeScene(scene))} disabled={!initial.scene && !past.length}
          title={t('Save graph')} aria-label={t('Save graph')}><IconCheck size={16} /></button>
      </div>
      {!initial.scene && <p className="math-editor-notice" role="alert">{t('This block could not be read as a math graph. Saving replaces it with what you draw here.')}</p>}
      <div className="math-editor-body">
        <div className="math-editor-tools" role="toolbar" aria-label={t('Tools')} aria-orientation="vertical">
          {TOOLS.map((item) => (
            <button key={item.id} type="button" className={`icon-btn${tool === item.id ? ' on' : ''}`} aria-pressed={tool === item.id}
              title={item.label()} aria-label={item.label()} onClick={() => pickTool(item.id)}>{item.icon}</button>
          ))}
          <button type="button" className="icon-btn" title={t('Function y = f(x)')} aria-label={t('Function y = f(x)')} onClick={startFunction}>
            <span className="math-editor-fx" aria-hidden="true">f(x)</span>
          </button>
          <span className="math-editor-sep" />
          <button type="button" className={`icon-btn${snap ? ' on' : ''}`} aria-pressed={snap} title={t('Snap to the grid')} aria-label={t('Snap to the grid')} onClick={() => setSnap(!snap)}><IconGrid size={18} /></button>
          <button type="button" className="icon-btn" title={t('Fit everything in view')} aria-label={t('Fit everything in view')} onClick={() => commit({ ...scene, view: fitView(scene) })}><IconFitScreen size={18} /></button>
        </div>
        <div className="math-editor-main">
          <div ref={plane} className={`math-editor-plane tool-${tool}`} role="application" aria-label={t('Cartesian plane')}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onDoubleClick={closePolygon}
            dangerouslySetInnerHTML={{ __html: svg }} />
          <div className="math-editor-hint small muted" aria-live="polite">
            <span>{hint}</span>
            {tool === 'polygon' && pending.length >= 3 && <button type="button" className="btn btn-sm" onClick={closePolygon}>{t('Finish polygon')}</button>}
          </div>
          <form className="math-editor-input" onSubmit={(event) => { event.preventDefault(); submitInput(); }}>
            <input ref={inputRef} value={input} spellCheck={false} placeholder={t('Type: A = (1, 2)   f(x) = x^2 - 3   y = 2x + 1   reta(A, B)   círculo(A, 2)   polígono(A, B, C)')} aria-label={t('Type an object')}
              aria-invalid={!!inputError} onChange={(event) => { setInput(event.target.value); setInputError(''); setInputNote(''); }} />
            <button type="submit" className="btn btn-sm" disabled={!input.trim()}>{t('Add')}</button>
          </form>
          {inputError && <p className="math-editor-error small" role="alert">{inputError}</p>}
          {inputNote && <p className="math-editor-note small muted" role="status">{inputNote}</p>}
        </div>
        <aside className="math-editor-panel" aria-label={t('Objects')}>
          {!scene.objects.length && <p className="small muted">{t('Nothing yet: draw on the plane or type an object below it.')}</p>}
          {scene.objects.map((o) => (
            <ObjectRow key={o.id} obj={o} scene={scene} latex={describe(o, resolved)} selected={o.id === selected}
              onSelect={() => setSelected(o.id)} onChange={(patch) => update(o.id, patch)} onRemove={() => remove(o.id)} />
          ))}
        </aside>
      </div>
    </div>
  );
}

function ObjectRow({ obj, scene, latex, selected, onSelect, onChange, onRemove }: {
  obj: MathObj; scene: Scene; latex: ReturnType<typeof describe>; selected: boolean;
  onSelect: () => void; onChange: (patch: Partial<MathObj>) => void; onRemove: () => void;
}) {
  const color = colorOf(obj, scene);
  const formula = useMemo(() => tex(latex.latex), [latex.latex]);
  return (
    <div className={`math-object${selected ? ' on' : ''}${obj.hidden ? ' is-hidden' : ''}`} onClick={onSelect}>
      <div className="math-object-head">
        {obj.type !== 'text' && <input type="color" className="math-object-color" value={color.startsWith('#') ? color : '#000000'}
          title={t('Colour')} aria-label={t('Colour of {name}', { name: obj.id })} onChange={(event) => onChange({ color: event.target.value })} />}
        <span className="math-object-formula" dangerouslySetInnerHTML={{ __html: formula }} />
        <button type="button" className="icon-btn" title={obj.hidden ? t('Show') : t('Hide')} aria-label={obj.hidden ? t('Show') : t('Hide')}
          onClick={(event) => { event.stopPropagation(); onChange({ hidden: !obj.hidden }); }}>{obj.hidden ? <IconEyeOff size={15} /> : <IconEye size={15} />}</button>
        <button type="button" className="icon-btn" title={t('Delete')} aria-label={t('Delete {name}', { name: obj.id })}
          onClick={(event) => { event.stopPropagation(); onRemove(); }}><IconTrash size={15} /></button>
      </div>
      {!!latex.measures.length && (
        <p className="math-object-measures small muted">{latex.measures.map((m) => `${MEASURE[m.name]()} ${fmt(m.value)}`).join(' · ')}</p>
      )}
      {selected && <ObjectFields obj={obj} onChange={onChange} />}
    </div>
  );
}

// The numbers and texts of the selected object. A field is applied when it is left or Enter is pressed.
function ObjectFields({ obj, onChange }: { obj: MathObj; onChange: (patch: Partial<MathObj>) => void }) {
  const field = (label: string, value: string, apply: (text: string) => boolean, wide = false) => (
    <Field key={`${obj.id}-${label}`} label={label} value={value} apply={apply} wide={wide} />
  );
  const number = (key: 'x' | 'y' | 'radius') => (text: string) => {
    const v = Number(text.replace(',', '.'));
    if (!Number.isFinite(v) || (key === 'radius' && v <= 0)) return false;
    onChange({ [key]: v } as Partial<MathObj>);
    return true;
  };
  return (
    <div className="math-object-fields" onClick={(event) => event.stopPropagation()}>
      {(obj.type === 'point' || obj.type === 'text') && <>{field('x', fmt(obj.x), number('x'))}{field('y', fmt(obj.y), number('y'))}</>}
      {obj.type === 'circle' && obj.radius !== undefined && field(t('radius'), fmt(obj.radius), number('radius'))}
      {obj.type === 'function' && field(`${obj.id}(x) =`, obj.expr, (text) => {
        const result = applyCommand({ view: { x: [0, 1], y: [0, 1], grid: true, axes: true }, objects: [] }, `${obj.id}(x) = ${text}`);
        if ('error' in result) return false;
        onChange({ expr: text.trim() });
        return true;
      }, true)}
      {obj.type === 'text' && field(t('Text'), obj.text, (text) => { if (!text.trim()) return false; onChange({ text: text.trim().slice(0, 200) }); return true; }, true)}
      {obj.type !== 'text' && field(t('Label'), obj.label ?? '', (text) => { onChange({ label: text.trim().slice(0, 40) || undefined }); return true; }, true)}
      <label className="math-object-check small"><input type="checkbox" checked={!!obj.dash} onChange={(event) => onChange({ dash: event.target.checked || undefined })} /> {t('Dashed')}</label>
    </div>
  );
}

export function Field({ label, value, apply, wide }: { label: string; value: string; apply: (text: string) => boolean; wide: boolean }) {
  const [text, setText] = useState(value);
  const [bad, setBad] = useState(false);
  useEffect(() => { setText(value); setBad(false); }, [value]);
  const done = () => { if (text !== value) setBad(!apply(text)); };
  return (
    <label className={`math-field${wide ? ' wide' : ''}`}>
      <span className="small muted">{label}</span>
      <input value={text} aria-invalid={bad} spellCheck={false} onChange={(event) => setText(event.target.value)} onBlur={done}
        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); done(); } }} />
    </label>
  );
}
