// The editor of a 3D ```math block: the box of space drawn by scripts/lib/math/render3d.ts (the same picture as the
// document and the PDF), turned by dragging and zoomed by scrolling, ready-made views, a line to type objects in
// (A = (1, 2, 3), z = x^2 - y^2, vetor(A, B), plano: 2x + y - z = 4, curva(cos(t), sin(t), t/4)) and a panel with the
// mathematics of each object. Saving keeps the camera, so the document shows the graph as it was left.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import katex from 'katex';
import { t } from '../i18n';
import { useModalLayer } from '../modal-layer';
import { IconCheck, IconEye, IconEyeOff, IconFitScreen, IconTrash } from './Icons';
import { fmt, parseExpr } from '../../../scripts/lib/math/expr.ts';
import {
  applyCommand3, describe3, DEFAULT_CAMERA, parsePlane, parseScene3, removeObject3, resolve3, serializeScene3,
  type Command3Error, type Obj3, type Scene3,
} from '../../../scripts/lib/math/scene3d.ts';
import { colorOf3, renderSvg3 } from '../../../scripts/lib/math/render3d.ts';
import { Field } from './MathEditor';

const HISTORY = 100;
const VIEWS: { id: string; label: () => string; turn: number; tilt: number }[] = [
  { id: 'iso', label: () => t('Perspective view'), turn: DEFAULT_CAMERA.turn, tilt: DEFAULT_CAMERA.tilt },
  { id: 'front', label: () => t('Front'), turn: 0, tilt: 0 },
  { id: 'side', label: () => t('Side'), turn: -90, tilt: 0 },
  { id: 'top', label: () => t('Top'), turn: 0, tilt: 90 },
];
const ERROR: Record<Command3Error, () => string> = {
  syntax: () => t('Write A = (1, 2, 3), z = x^2 - y^2, vetor(A, B), plano: 2x + y - z = 4 or curva(cos(t), sin(t), t/4).'),
  taken: () => t('That name is already used by another kind of object.'),
  coords: () => t('A point in space needs three numbers: A = (1, 2, 3).'),
  expr: () => t('This expression could not be read. A surface uses x and y; a curve uses t.'),
  points: () => t('Name points that exist: vetor(A, B), segmento(A, B), reta(A, B), plano(A, B, C).'),
};
const tex = (latex: string) => katex.renderToString(latex, { throwOnError: false, output: 'html' });
const EMPTY: Scene3 = { view: { '3d': true, x: [-5, 5], y: [-5, 5], z: [-5, 5], camera: DEFAULT_CAMERA, axes: true }, objects: [] };

export function MathEditor3D({ source, onSave, onClose }: { source: string; onSave: (body: string) => void; onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  useModalLayer(host, () => onClose());
  const [initial] = useState(() => { try { return parseScene3(JSON.parse(source) as Record<string, unknown>).scene; } catch { return null; } });
  const [scene, setScene] = useState<Scene3>(initial ?? EMPTY);
  const [past, setPast] = useState<Scene3[]>([]);
  const [future, setFuture] = useState<Scene3[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [inputError, setInputError] = useState('');
  const [inputNote, setInputNote] = useState('');
  const [size, setSize] = useState({ width: 800, height: 500 });
  const plane = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; start: Scene3; moved: boolean } | null>(null);
  const latest = useRef(scene);
  latest.current = scene;

  useEffect(() => {
    const box = plane.current;
    if (!box) return;
    const watch = new ResizeObserver(() => setSize({ width: Math.max(200, Math.round(box.clientWidth)), height: Math.max(160, Math.round(box.clientHeight)) }));
    watch.observe(box);
    return () => watch.disconnect();
  }, []);

  const svg = useMemo(() => renderSvg3(scene, { ...size, selected: selected ?? undefined }), [scene, size, selected]);
  const resolved = useMemo(() => resolve3(scene), [scene]);

  const commit = (next: Scene3, from: Scene3 = scene) => { setPast((p) => [...p.slice(-HISTORY + 1), from]); setFuture([]); setScene(next); };
  const undo = () => { const prev = past.at(-1); if (!prev) return; setPast(past.slice(0, -1)); setFuture([scene, ...future]); setScene(prev); };
  const redo = () => { const next = future[0]; if (!next) return; setFuture(future.slice(1)); setPast([...past, scene]); setScene(next); };
  const update = (id: string, patch: Partial<Obj3>) => commit({ ...scene, objects: scene.objects.map((o) => (o.id === id ? { ...o, ...patch } as Obj3 : o)) });
  const remove = (id: string) => { commit(removeObject3(scene, id)); if (selected === id) setSelected(null); };
  const camera = (patch: Partial<Scene3['view']['camera']>) => commit({ ...scene, view: { ...scene.view, camera: { ...scene.view.camera, ...patch } } });

  // Dragging turns the box (left-right) and tilts it (up-down); a click without moving selects nothing.
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, start: scene, moved: false };
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    d.moved = true;
    const c = d.start.view.camera;
    const turn = ((c.turn + (e.clientX - d.x) * 0.5 + 540) % 360) - 180;
    const tilt = Math.max(-90, Math.min(90, c.tilt + (e.clientY - d.y) * 0.5));
    setScene((s) => ({ ...s, view: { ...s.view, camera: { ...s.view.camera, turn: Math.round(turn), tilt: Math.round(tilt) } } }));
  };
  const up = () => { const d = drag.current; drag.current = null; if (d?.moved) commit(latest.current, d.start); };

  useEffect(() => {
    const box = plane.current;
    if (!box) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const s = latest.current;
      const zoom = Math.max(0.2, Math.min(5, s.view.camera.zoom * (event.deltaY > 0 ? 1 / 1.1 : 1.1)));
      setScene({ ...s, view: { ...s.view, camera: { ...s.view.camera, zoom: Math.round(zoom * 100) / 100 } } });
    };
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => box.removeEventListener('wheel', onWheel);
  }, []);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select')) return;
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); }
    if (mod && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); }
    if ((event.key === 'Delete' || event.key === 'Backspace') && selected) { event.preventDefault(); remove(selected); }
  };

  const submit = () => {
    const r = applyCommand3(scene, input);
    if ('error' in r) { setInputError(ERROR[r.error]()); return; }
    commit(r.scene);
    setSelected(r.id);
    setInput('');
    setInputError('');
    setInputNote(r.replaced ? t('{name} already existed and was updated (Ctrl+Z undoes it).', { name: r.id }) : '');
  };

  // The box's ranges, edited like any field: a range needs its start below its end.
  const rangeField = (axis: 'x' | 'y' | 'z', end: 0 | 1) => (
    <Field key={`${axis}${end}`} label={`${axis} ${end ? t('to') : t('from')}`} value={fmt(scene.view[axis][end])} wide={false} apply={(text) => {
      const v = Number(text.replace(',', '.'));
      const next: [number, number] = [...scene.view[axis]];
      next[end] = v;
      if (!Number.isFinite(v) || next[1] - next[0] <= 1e-9) return false;
      commit({ ...scene, view: { ...scene.view, [axis]: next } });
      return true;
    }} />
  );

  return (
    <div ref={host} className="drawing-editor math-editor" role="dialog" aria-modal="true" aria-label={t('3D math graph')} tabIndex={-1} onKeyDown={onKeyDown}>
      <div className="drawing-editor-bar">
        <span className="math-editor-title">{t('3D math graph')}</span>
        <button type="button" className="icon-btn" onClick={undo} disabled={!past.length} title={t('Undo (Ctrl+Z)')} aria-label={t('Undo (Ctrl+Z)')}>↶</button>
        <button type="button" className="icon-btn" onClick={redo} disabled={!future.length} title={t('Redo (Ctrl+Y)')} aria-label={t('Redo (Ctrl+Y)')}>↷</button>
        <label className="math-editor-check small" title={t('Show the formula of each object under the graph, in the document and in the PDF')}>
          <input type="checkbox" checked={!!scene.view.formulas} onChange={(e) => commit({ ...scene, view: { ...scene.view, formulas: e.target.checked || undefined } })} /> {t('Formulas in the document')}
        </label>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>{t('Cancel')}</button>
        <button type="button" className="btn btn-icon" onClick={() => onSave(serializeScene3(scene))} disabled={!initial && !past.length}
          title={t('Save graph')} aria-label={t('Save graph')}><IconCheck size={16} /></button>
      </div>
      {!initial && <p className="math-editor-notice" role="alert">{t('This block could not be read as a math graph. Saving replaces it with what you draw here.')}</p>}
      <div className="math-editor-body">
        <div className="math-editor-tools" role="toolbar" aria-label={t('Views')} aria-orientation="vertical">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" className={`icon-btn math-editor-view${scene.view.camera.turn === v.turn && scene.view.camera.tilt === v.tilt ? ' on' : ''}`}
              title={v.label()} aria-label={v.label()} onClick={() => camera({ turn: v.turn, tilt: v.tilt })}>{v.label().slice(0, 1).toUpperCase()}</button>
          ))}
          <span className="math-editor-sep" />
          <button type="button" className="icon-btn" title={t('Fit everything in view')} aria-label={t('Fit everything in view')} onClick={() => camera({ zoom: 1 })}><IconFitScreen size={18} /></button>
        </div>
        <div className="math-editor-main">
          <div ref={plane} className="math-editor-plane tool-move" role="application" aria-label={t('Space: drag to turn, scroll to zoom')}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} dangerouslySetInnerHTML={{ __html: svg }} />
          <div className="math-editor-hint small muted" aria-live="polite">
            <span>{t('Drag to turn the graph; scroll to zoom. Turn {turn}°, tilt {tilt}°.', { turn: String(scene.view.camera.turn), tilt: String(scene.view.camera.tilt) })}</span>
          </div>
          <form className="math-editor-input" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <input value={input} spellCheck={false} aria-label={t('Type an object')} aria-invalid={!!inputError}
              placeholder={t('Type: A = (1, 2, 3)   z = x^2 - y^2   vetor(A, B)   plano: 2x + y - z = 4   curva(cos(t), sin(t), t/4)')}
              onChange={(e) => { setInput(e.target.value); setInputError(''); setInputNote(''); }} />
            <button type="submit" className="btn btn-sm" disabled={!input.trim()}>{t('Add')}</button>
          </form>
          {inputError && <p className="math-editor-error small" role="alert">{inputError}</p>}
          {inputNote && <p className="math-editor-note small muted" role="status">{inputNote}</p>}
        </div>
        <aside className="math-editor-panel" aria-label={t('Objects')}>
          <details className="math-object">
            <summary className="small">{t('Box of space')}</summary>
            <div className="math-object-fields">{(['x', 'y', 'z'] as const).flatMap((axis) => [rangeField(axis, 0), rangeField(axis, 1)])}</div>
          </details>
          {!scene.objects.length && <p className="small muted">{t('Nothing yet: type an object below the graph.')}</p>}
          {scene.objects.map((o) => (
            <Row key={o.id} obj={o} scene={scene} latex={describe3(o, resolved)} selected={o.id === selected}
              onSelect={() => setSelected(o.id)} onChange={(patch) => update(o.id, patch)} onRemove={() => remove(o.id)} />
          ))}
        </aside>
      </div>
    </div>
  );
}

function Row({ obj, scene, latex, selected, onSelect, onChange, onRemove }: {
  obj: Obj3; scene: Scene3; latex: ReturnType<typeof describe3>; selected: boolean;
  onSelect: () => void; onChange: (patch: Partial<Obj3>) => void; onRemove: () => void;
}) {
  const color = colorOf3(obj, scene);
  const formula = useMemo(() => tex(latex.latex), [latex.latex]);
  const number = (key: 'x' | 'y' | 'z') => (text: string) => { const v = Number(text.replace(',', '.')); if (!Number.isFinite(v)) return false; onChange({ [key]: v } as Partial<Obj3>); return true; };
  const exprField = (key: 'expr' | 'x' | 'y' | 'z', label: string, vars: ('x' | 'y' | 't')[], value: string) => (
    <Field key={key} label={label} value={value} wide apply={(text) => { if (!parseExpr(text, vars).ok) return false; onChange({ [key]: text.trim() } as Partial<Obj3>); return true; }} />
  );
  return (
    <div className={`math-object${selected ? ' on' : ''}${obj.hidden ? ' is-hidden' : ''}`} onClick={onSelect}>
      <div className="math-object-head">
        <input type="color" className="math-object-color" value={color.startsWith('#') ? color : '#000000'} title={t('Colour')}
          aria-label={t('Colour of {name}', { name: obj.id })} onChange={(e) => onChange({ color: e.target.value })} />
        <span className="math-object-formula" dangerouslySetInnerHTML={{ __html: formula }} />
        <button type="button" className="icon-btn" title={obj.hidden ? t('Show') : t('Hide')} aria-label={obj.hidden ? t('Show') : t('Hide')}
          onClick={(e) => { e.stopPropagation(); onChange({ hidden: !obj.hidden }); }}>{obj.hidden ? <IconEyeOff size={15} /> : <IconEye size={15} />}</button>
        <button type="button" className="icon-btn" title={t('Delete')} aria-label={t('Delete {name}', { name: obj.id })}
          onClick={(e) => { e.stopPropagation(); onRemove(); }}><IconTrash size={15} /></button>
      </div>
      {!!latex.measures.length && <p className="math-object-measures small muted">{latex.measures.map((m) => `${m.name === 'length' ? t('length') : t('normal length')} ${fmt(m.value)}`).join(' · ')}</p>}
      {selected && (
        <div className="math-object-fields" onClick={(e) => e.stopPropagation()}>
          {obj.type === 'point3' && (['x', 'y', 'z'] as const).map((k) => <Field key={k} label={k} value={fmt(obj[k])} wide={false} apply={number(k)} />)}
          {obj.type === 'surface' && exprField('expr', 'z =', ['x', 'y'], obj.expr)}
          {obj.type === 'curve3' && (['x', 'y', 'z'] as const).map((k) => exprField(k, `${k}(t) =`, ['t'], obj[k]))}
          {obj.type === 'plane' && !obj.through && (
            <Field label={t('Equation')} wide value={describe3(obj, resolve3(scene)).latex.replace(/\\/g, '')} apply={(text) => {
              const k = parsePlane(text);
              if (!k) return false;
              onChange(k);
              return true;
            }} />
          )}
          <Field label={t('Label')} value={obj.label ?? ''} wide apply={(text) => { onChange({ label: text.trim().slice(0, 40) || undefined }); return true; }} />
        </div>
      )}
    </div>
  );
}
