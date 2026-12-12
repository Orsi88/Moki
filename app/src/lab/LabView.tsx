// An Interactive Lab on screen, in two presentations of the same artifact (spec 6.1, 6.2):
//   LabCard    inline, under the chat answer that made it: title, Grafo/Matriz, quick filters, settings, compact
//              inspector, adjustable height, expand.
//   LabEditor  expanded, over the whole window: explorer, canvas, inspector, validation and history, editing.
// Both read the same model (use-lab) and keep their own viewport and zoom; the engine computes every result.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { GraphView, Issue, LabModel, MatrixView } from '../../../scripts/lib/lab/model.ts';
import type { LabOp } from '../../../scripts/lib/lab/patch.ts';
import { t } from '../i18n';
import { IconExpand, IconHistory, IconPlus, IconSearch, IconSettings, IconTrash, IconX } from '../components/Icons';
import { LabGraph, relColor, typeColor, type GraphPrefs, type GraphState } from './LabGraph';
import { LabMatrix, type CellPick, type Only } from './LabMatrix';
import { Inspector, freeId, litOf, relText } from './LabInspector';
import { useLab, type Lab } from './use-lab';
import { useMatrix } from './use-matrix';
import './lab.css';

type Tab = 'graph' | 'matrix';
type Place = 'inline' | 'expanded';
interface PlaceState { tab?: Tab; graph?: GraphState; zoom?: number; height?: number; hidden?: string[]; display?: 'first' | 'all'; rowsAs?: string }
const DEFAULT_PREFS: GraphPrefs = { hidden: [], labels: false, dots: true };

const graphView = (m: LabModel): GraphView => m.views.find((v): v is GraphView => v.kind === 'graph') ?? { id: 'graph', kind: 'graph' };
const matrixView = (m: LabModel): MatrixView | undefined => m.views.find((v): v is MatrixView => v.kind === 'matrix');

// Who the rows can be: the matrix's own rows, or the members of each set a relation grants to ("group#member").
function rowChoices(model: LabModel, view: MatrixView): { key: string; label: string }[] {
  const typeName = (id: string) => model.entityTypes.find((x) => x.id === id)?.label ?? id;
  const own = { key: view.rowsRelation ? `${view.rows}#${view.rowsRelation}` : view.rows, label: typeName(view.rows) + (view.rowsRelation ? ` (${t('members')})` : '') };
  const sets = new Set(model.relationTypes.flatMap((r) => r.sourceRelation ?? []));
  const out = [own];
  for (const rel of sets) for (const type of model.relationTypes.find((r) => r.id === rel)?.target ?? []) {
    const key = `${type}#${rel}`;
    if (!out.some((x) => x.key === key)) out.push({ key, label: `${typeName(type)} (${t('members')})` });
  }
  return out;
}

// The matrix view as shown: the display (first level or all) and who the rows are, chosen on screen, without touching
// the saved model.
function useShownMatrix(model: LabModel, display?: 'first' | 'all', rowsAs?: string) {
  return useMemo(() => {
    const mv = matrixView(model);
    if (!mv) return { shown: model, mv };
    let view: MatrixView = mv;
    if (display && display !== mv.display) view = { ...view, display };
    if (rowsAs && rowChoices(model, mv).some((c) => c.key === rowsAs)) {
      const [rows, rel] = rowsAs.split('#');
      view = { ...view, rows, rowsRelation: rel || undefined };
    }
    if (view === mv) return { shown: model, mv };
    return { shown: { ...model, views: model.views.map((v) => (v.id === mv.id ? view : v)) }, mv: view };
  }, [model, display, rowsAs]);
}

function RowsPicker({ model, view, value, onChange }: { model: LabModel; view: MatrixView; value?: string; onChange: (v: string) => void }) {
  const base = matrixView(model)!;
  const choices = rowChoices(model, base);
  if (choices.length < 2) return null;
  const current = value ?? (view.rowsRelation ? `${view.rows}#${view.rowsRelation}` : view.rows);
  return (
    <label className="lab-rows small">{t('Rows')}
      <select value={current} onChange={(e) => onChange(e.target.value)} aria-label={t('Rows')}>{choices.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
    </label>
  );
}

// What is selected and what the graph lights: a node (its relations and all it reaches), a cell (its paths), a path
// under the mouse. reveal: a token that moves the graph to the lit part (a choice made outside the graph).
function useFocus(model: LabModel, view: MatrixView | undefined, result: ReturnType<typeof useMatrix>) {
  const [pick, setPick] = useState<CellPick | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<string[] | null>(null);
  const [reveal, setReveal] = useState(0);
  const lit = litOf(model, view, result, pick, selected, hover);
  return {
    pick, selected, lit, reveal, setHover,
    fromGraph: (id: string | null) => { setSelected(id); setPick(null); },
    fromOutside: (id: string) => { setSelected(id); setPick(null); setReveal((n) => n + 1); },
    fromMatrix: (p: CellPick) => { setPick(p); setSelected(null); },
    fromInspector: (p: CellPick) => { setPick(p); setHover(null); setReveal((n) => n + 1); },
    back: () => setPick(null),
  };
}

// What a place remembers (tab, viewport, zoom), and the visual preferences both share.
function usePlace(lab: Lab, place: Place) {
  const st = (lab.data?.state[place] ?? {}) as PlaceState;
  const prefs = { ...DEFAULT_PREFS, ...(lab.data?.state.prefs as Partial<GraphPrefs> | undefined) };
  const set = (patch: Partial<PlaceState>) => lab.saveState({ [place]: { ...((lab.data?.state[place] ?? {}) as PlaceState), ...patch } });
  return { st, prefs, set, setPrefs: (p: Partial<GraphPrefs>) => lab.saveState({ prefs: { ...prefs, ...p } }) };
}

// ------------------------------------------------------------------------------------------------ inline card

export function LabCard({ project, id }: { project: string; id: string }) {
  const lab = useLab(project, id);
  const [expanded, setExpanded] = useState(false);
  if (lab.error && !lab.data) return <p className="warn-text small" role="status">{t('This lab could not be opened: {reason}', { reason: lab.error })}</p>;
  if (!lab.data) return <div className="lab-card lab-loading muted small">{t('Opening the lab…')}</div>;
  return (
    <>
      <LabInline lab={lab} onExpand={() => setExpanded(true)} />
      {expanded && createPortal(<LabEditor lab={lab} onClose={() => setExpanded(false)} />, document.body)}
    </>
  );
}

function LabInline({ lab, onExpand }: { lab: Lab; onExpand: () => void }) {
  const model = lab.data!.model;
  const { st, prefs, set, setPrefs } = usePlace(lab, 'inline');
  const { shown, mv } = useShownMatrix(model, st.display, st.rowsAs);
  const [only, setOnly] = useState<Only | null>(null);
  const [tab, setTab] = useState<Tab>(st.tab ?? 'graph');
  const [zoom, setZoom] = useState(st.zoom ?? 1);
  const [filter, setFilter] = useState('');
  const [settings, setSettings] = useState(false);
  const result = useMatrix(shown, mv?.id);
  const f = useFocus(model, mv, result);
  const height = st.height ?? 380;
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { set({ zoom }); }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps
  // The height the person dragged (CSS resize), remembered.
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    let last = el.offsetHeight;
    const watch = new ResizeObserver(() => { if (Math.abs(el.offsetHeight - last) > 4) { last = el.offsetHeight; set({ height: last }); } });
    watch.observe(el);
    return () => watch.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (next: Tab) => { setTab(next); set({ tab: next }); };

  return (
    <section className="lab-card" aria-label={t('Lab: {title}', { title: model.title })}>
      <header className="lab-card-head">
        <div className="lab-card-title">
          <strong>{model.title}</strong>
          {model.description && <span className="small muted">{model.description}</span>}
        </div>
        <button type="button" className={`icon-btn${settings ? ' on' : ''}`} aria-pressed={settings} title={t('Settings')} aria-label={t('Settings')} onClick={() => setSettings(!settings)}><IconSettings size={16} /></button>
        <button type="button" className="icon-btn" title={t('Expand')} aria-label={t('Expand')} onClick={onExpand}><IconExpand size={16} /></button>
      </header>
      <div className="lab-card-bar">
        <Tabs tab={tab} onTab={choose} hasMatrix={Boolean(mv)} />
        {tab === 'matrix' && mv && <RowsPicker model={model} view={mv} value={st.rowsAs} onChange={(rowsAs) => { f.back(); set({ rowsAs }); }} />}
        {tab === 'matrix' && <label className="lab-filter"><IconSearch size={13} /><input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t('Filter rows')} aria-label={t('Filter rows')} /></label>}
        {tab === 'graph' && <RelationFilters model={model} prefs={prefs} setPrefs={setPrefs} />}
        <span className="lab-zoom small muted" title={t('Ctrl + scroll zooms')}>{tab === 'matrix' ? `${Math.round(zoom * 100)}%` : ''} {t('Ctrl + scroll')}</span>
      </div>
      {settings && <Settings prefs={prefs} setPrefs={setPrefs} onReset={() => { setZoom(1); set({ graph: {}, zoom: 1 }); }} />}
      <div ref={body} className="lab-card-body" style={{ height }}>
        {tab === 'graph' || !mv
          ? <LabGraph model={model} view={graphView(model)} prefs={prefs} lit={f.lit} selected={f.selected} onSelect={f.fromGraph} reveal={f.reveal}
            state={st.graph ?? {}} onState={(g) => set({ graph: g })} />
          : <LabMatrix model={model} view={mv} result={result} zoom={zoom} setZoom={setZoom} filter={filter} selected={f.pick} onSelect={f.fromMatrix} only={only} />}
      </div>
      <Inspector model={model} view={mv} result={result} pick={f.pick} selected={f.selected} compact summary={tab === 'matrix'} only={only} setOnly={setOnly}
        onApply={(ops, note) => lab.apply(ops, note).then((found) => !found.length)}
        onPick={f.fromInspector} onBack={f.pick && f.selected ? f.back : undefined} onHover={f.setHover}
        onShowPaths={f.pick && tab !== 'graph' ? () => choose('graph') : undefined}
        onRemove={(rel) => { void lab.apply([{ op: 'remove', kind: 'relation', id: rel.id }], t('Removed {what}', { what: relText(model, rel) })); }} />
      {lab.error && <p className="warn-text small lab-pad" role="alert">{lab.error}</p>}
    </section>
  );
}

// ------------------------------------------------------------------------------------------------ expanded editor

export function LabEditor({ lab, onClose }: { lab: Lab; onClose: () => void }) {
  const model = lab.data!.model;
  const { st, prefs, set, setPrefs } = usePlace(lab, 'expanded');
  const { shown, mv } = useShownMatrix(model, st.display, st.rowsAs);
  const [only, setOnly] = useState<Only | null>(null);
  const [tab, setTab] = useState<Tab>(st.tab ?? 'graph');
  const [zoom, setZoom] = useState(st.zoom ?? 1);
  const [search, setSearch] = useState('');
  const [left, setLeft] = useState(true), [right, setRight] = useState(true), [bottom, setBottom] = useState<'issues' | 'history' | null>(null);
  const [form, setForm] = useState<null | 'entity' | { source?: string; target?: string }>(null);
  const [issues, setIssues] = useState<Issue[]>([]);
  const result = useMatrix(shown, mv?.id);
  const f = useFocus(model, mv, result), selected = f.selected;
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => { host.current?.focus(); }, []);
  useEffect(() => { set({ zoom }); }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (next: Tab) => { setTab(next); set({ tab: next }); };
  const apply = async (ops: LabOp[], note: string) => { const found = await lab.apply(ops, note); setIssues(found); if (found.length) setBottom('issues'); return !found.length; };
  const removeSelected = () => {
    if (!selected) return;
    const isEntity = model.entities.some((e) => e.id === selected);
    const deps = isEntity ? model.relations.filter((r) => r.source === selected || r.target === selected).length : 0;
    if (deps && !window.confirm(t('{n} relations use this entity and will be removed with it. Continue?', { n: String(deps) }))) return;
    void apply([{ op: 'remove', kind: isEntity ? 'entity' : 'relation', id: selected, cascade: true }], t('Removed {what}', { what: selected })).then((ok) => { if (ok) f.fromGraph(null); });
  };
  const connect = (source: string, target: string) => {
    const s = model.entities.find((e) => e.id === source), g = model.entities.find((e) => e.id === target);
    const fits = model.relationTypes.filter((r) => s && g && r.source.includes(s.type) && r.target.includes(g.type));
    if (fits.length === 1) void apply([{ op: 'add', kind: 'relation', value: { id: freeId(model, `${source}-${fits[0].id}-${target}`), type: fits[0].id, source, target } }], t('Connected {a} to {b}', { a: s!.label, b: g!.label }));
    else setForm({ source, target });
  };
  const onKey = (e: KeyboardEvent) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName);
    if (e.key === 'Escape') { e.stopPropagation(); if (form) setForm(null); else onClose(); return; }
    if (typing) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) lab.redo(); else lab.undo(); }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); lab.redo(); }
    else if (e.key === 'Delete' && selected) { e.preventDefault(); removeSelected(); }
  };
  // The keys work while the editor is open, even when the focused element went away (a button that closed).
  const keys = useRef(onKey);
  keys.current = onKey;
  useEffect(() => {
    const listen = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', listen, true);
    return () => window.removeEventListener('keydown', listen, true);
  }, []);
  const errors = lab.data!.issues.filter((i) => i.level === 'error').length + issues.length, warnings = lab.data!.issues.filter((i) => i.level === 'warning').length;

  return (
    <div ref={host} className="lab-editor" role="dialog" aria-modal="true" aria-label={model.title} tabIndex={-1}>
      <header className="lab-editor-top">
        <strong className="lab-editor-title">{model.title}</strong>
        <span className="small muted">{t('version {n}', { n: String(lab.data!.manifest.version) })}{lab.busy ? ` · ${t('saving…')}` : ''}</span>
        <span className="lab-spacer" />
        <button type="button" className="icon-btn" onClick={lab.undo} disabled={!lab.canUndo || lab.busy} title={t('Undo (Ctrl+Z)')} aria-label={t('Undo (Ctrl+Z)')}>↶</button>
        <button type="button" className="icon-btn" onClick={lab.redo} disabled={!lab.canRedo || lab.busy} title={t('Redo (Ctrl+Y)')} aria-label={t('Redo (Ctrl+Y)')}>↷</button>
        <button type="button" className="icon-btn" onClick={onClose} title={t('Close (Esc)')} aria-label={t('Close (Esc)')}><IconX size={16} /></button>
      </header>
      <div className="lab-editor-bar" role="toolbar" aria-label={t('Tools')}>
        <button type="button" className="icon-btn" onClick={() => setLeft(!left)} aria-pressed={left} title={t('Explorer')} aria-label={t('Explorer')}>☰</button>
        <Tabs tab={tab} onTab={choose} hasMatrix={Boolean(mv)} />
        <span className="lab-sep" />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm('entity')}><IconPlus size={14} /> {t('Entity')}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm({})}><IconPlus size={14} /> {t('Relation')}</button>
        <button type="button" className="icon-btn" onClick={removeSelected} disabled={!selected} title={t('Delete the selection (Del)')} aria-label={t('Delete the selection (Del)')}><IconTrash size={16} /></button>
        <span className="lab-sep" />
        {tab === 'graph' ? <RelationFilters model={model} prefs={prefs} setPrefs={setPrefs} /> : <span className="small muted">{Math.round(zoom * 100)}%</span>}
        <span className="lab-spacer" />
        <span className="small muted">{t('Ctrl + scroll zooms')}</span>
        <button type="button" className={`btn btn-ghost btn-sm${bottom === 'issues' ? ' on' : ''}`} onClick={() => setBottom(bottom === 'issues' ? null : 'issues')}>
          {errors ? `⚠ ${errors}` : '✓'} {t('Validation')}{warnings ? ` · ${warnings}` : ''}
        </button>
        <button type="button" className={`icon-btn${bottom === 'history' ? ' on' : ''}`} onClick={() => setBottom(bottom === 'history' ? null : 'history')} title={t('History')} aria-label={t('History')}><IconHistory size={16} /></button>
        <button type="button" className="icon-btn" onClick={() => setRight(!right)} aria-pressed={right} title={t('Inspector')} aria-label={t('Inspector')}>◨</button>
      </div>
      <div className="lab-editor-main">
        {left && (tab === 'matrix' && mv
          ? <MatrixPanel model={model} view={mv} result={result} search={search} setSearch={setSearch} hidden={st.hidden ?? []} setHidden={(hidden) => set({ hidden })}
            display={mv.display ?? 'first'} setDisplay={(display) => set({ display })}
            rowsAs={st.rowsAs} setRowsAs={(rowsAs) => { f.back(); set({ rowsAs, hidden: [] }); }} />
          : <Explorer model={model} search={search} setSearch={setSearch} selected={selected} onSelect={f.fromOutside} prefs={prefs} setPrefs={setPrefs} />)}
        <div className="lab-editor-canvas">
          {tab === 'graph' || !mv
            ? <LabGraph model={model} view={graphView(model)} prefs={prefs} lit={f.lit} selected={selected} onSelect={f.fromGraph} reveal={f.reveal}
              state={st.graph ?? {}} onState={(g) => set({ graph: g })} onConnect={connect} />
            : <LabMatrix model={model} view={mv} result={result} zoom={zoom} setZoom={setZoom} filter={search} selected={f.pick} onSelect={f.fromMatrix} hidden={st.hidden ?? []} only={only} />}
          {form && <div className="lab-form-layer">{form === 'entity'
            ? <EntityForm model={model} onCancel={() => setForm(null)} onSave={(ops, note) => apply(ops, note).then((ok) => { if (ok) setForm(null); })} />
            : <RelationForm model={model} initial={form} onCancel={() => setForm(null)} onSave={(ops, note) => apply(ops, note).then((ok) => { if (ok) setForm(null); })} />}</div>}
        </div>
        {right && <aside className="lab-editor-side" aria-label={t('Inspector')}>
          <Inspector model={model} view={mv} result={result} pick={f.pick} selected={selected} onPick={f.fromInspector} onApply={apply} summary={tab === 'matrix'} only={only} setOnly={setOnly} onBack={f.pick && selected ? f.back : undefined} onHover={f.setHover}
            onShowPaths={f.pick && tab !== 'graph' ? () => choose('graph') : undefined}
            onRemove={(rel) => { void apply([{ op: 'remove', kind: 'relation', id: rel.id }], t('Removed {what}', { what: relText(model, rel) })); }}
            onRename={(id, label) => { void apply([{ op: 'update', kind: 'entity', id, value: { label } }], t('Renamed {what}', { what: label })); }} />
        </aside>}
      </div>
      {bottom && <section className="lab-editor-bottom" aria-label={bottom === 'issues' ? t('Validation') : t('History')}>
        {bottom === 'issues'
          ? <IssueList issues={[...issues, ...lab.data!.issues]} />
          : <ul className="lab-history">{lab.data!.versions.map((v) => (
            <li key={v.version}><span className="small">v{v.version}</span> <span className="small muted">{new Date(v.at).toLocaleString()}</span> <span className="small">{v.note}</span>
              {v.version !== lab.data!.manifest.version && <button type="button" className="btn btn-ghost btn-sm" onClick={() => lab.restore(v.version)}>{t('Restore')}</button>}</li>
          ))}</ul>}
        {lab.error && <p className="warn-text small" role="alert">{lab.error}</p>}
      </section>}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ shared pieces

function Tabs({ tab, onTab, hasMatrix }: { tab: Tab; onTab: (t: Tab) => void; hasMatrix: boolean }) {
  return (
    <div className="lab-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={tab === 'graph'} className={tab === 'graph' ? 'on' : ''} onClick={() => onTab('graph')}>{t('Graph')}</button>
      {hasMatrix && <button type="button" role="tab" aria-selected={tab === 'matrix'} className={tab === 'matrix' ? 'on' : ''} onClick={() => onTab('matrix')}>{t('Matrix')}</button>}
    </div>
  );
}

// Quick filters: show or hide each relation type in the graph (only the drawing; the evaluation stays).
function RelationFilters({ model, prefs, setPrefs }: { model: LabModel; prefs: GraphPrefs; setPrefs: (p: Partial<GraphPrefs>) => void }) {
  return (
    <div className="lab-chips" role="group" aria-label={t('Relations shown')}>
      {model.relationTypes.map((r) => {
        const on = !prefs.hidden.includes(r.id);
        return <button key={r.id} type="button" className={`lab-chip${on ? ' on' : ''}`} aria-pressed={on} title={on ? t('Hide in the graph (the result does not change)') : t('Show in the graph')}
          onClick={() => setPrefs({ hidden: on ? [...prefs.hidden, r.id] : prefs.hidden.filter((x) => x !== r.id) })}>
          <span className={`lab-chip-line${r.style === 'dashed' ? ' dashed' : ''}`} style={{ ['--line' as string]: relColor(model, r.id) }} />{r.label ?? r.id}</button>;
      })}
      {model.relations.some((x) => x.sourceRelation) && <span className="lab-chip-hint small muted"><span className="lab-chip-line dashed" style={{ ['--line' as string]: 'currentColor' }} />{t('through a group')}</span>}
    </div>
  );
}

function Settings({ prefs, setPrefs, onReset }: { prefs: GraphPrefs; setPrefs: (p: Partial<GraphPrefs>) => void; onReset: () => void }) {
  return (
    <div className="lab-settings small">
      <label><input type="checkbox" checked={prefs.dots} onChange={(e) => setPrefs({ dots: e.target.checked })} /> {t('Dotted background')}</label>
      <label><input type="checkbox" checked={prefs.labels} onChange={(e) => setPrefs({ labels: e.target.checked })} /> {t('Relation names on the edges')}</label>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onReset}>{t('Restore layout and zoom')}</button>
    </div>
  );
}

// The left panel of the matrix: which rows and columns show, and how a cell is labelled.
function MatrixPanel({ model, view, result, search, setSearch, hidden, setHidden, display, setDisplay, rowsAs, setRowsAs }: {
  model: LabModel; view: MatrixView; result: ReturnType<typeof useMatrix>; search: string; setSearch: (s: string) => void;
  hidden: string[]; setHidden: (h: string[]) => void; display: 'first' | 'all'; setDisplay: (d: 'first' | 'all') => void;
  rowsAs?: string; setRowsAs: (r: string) => void;
}) {
  const toggle = (id: string, on: boolean) => setHidden(on ? hidden.filter((x) => x !== id) : [...hidden, id]);
  const typeName = (id: string) => model.entityTypes.find((x) => x.id === id)?.label ?? id;
  const rows = result?.rows ?? [], columns = result?.columns ?? [];
  const groupOf = (c: string) => {
    const r = view.groupBy ? model.relations.find((x) => x.type === view.groupBy && (x.target === c || x.source === c)) : undefined;
    return r ? model.entities.find((e) => e.id === (r.target === c ? r.source : r.target))?.label ?? '' : '';
  };
  const groups = [...new Set(columns.map((c) => groupOf(c.id)))];
  const all = (ids: string[], on: boolean) => setHidden(on ? hidden.filter((x) => !ids.includes(x)) : [...new Set([...hidden, ...ids])]);
  return (
    <aside className="lab-editor-side lab-explorer lab-matrix-panel" aria-label={t('Matrix')}>
      <label className="lab-filter wide"><IconSearch size={13} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('Filter rows')} aria-label={t('Filter rows')} /></label>
      <RowsPicker model={model} view={view} value={rowsAs} onChange={setRowsAs} />
      <h4>{t('Cell shows')}</h4>
      <label><input type="radio" name="lab-display" checked={display === 'first'} onChange={() => setDisplay('first')} /> {t('The highest level')}</label>
      <label><input type="radio" name="lab-display" checked={display === 'all'} onChange={() => setDisplay('all')} /> {t('Every level')}</label>
      <details open>
        <summary>{t('Rows')}: {typeName(view.rows)}{view.rowsRelation ? ` (${t('members')})` : ''} <span className="muted small">{rows.filter((r) => !hidden.includes(r.id)).length}/{rows.length}</span></summary>
        <label className="muted"><input type="checkbox" checked={rows.every((r) => !hidden.includes(r.id))} onChange={(e) => all(rows.map((r) => r.id), e.target.checked)} /> {t('All')}</label>
        {rows.map((r) => <label key={r.id}><input type="checkbox" checked={!hidden.includes(r.id)} onChange={(e) => toggle(r.id, e.target.checked)} /> {r.label}</label>)}
      </details>
      <details open>
        <summary>{t('Columns')}: {typeName(view.columns)} <span className="muted small">{columns.filter((c) => !hidden.includes(c.id)).length}/{columns.length}</span></summary>
        {groups.map((g) => {
          const ids = columns.filter((c) => groupOf(c.id) === g).map((c) => c.id);
          return (
            <div key={g}>
              {g && <label className="lab-group-name"><input type="checkbox" checked={ids.every((id) => !hidden.includes(id))} onChange={(e) => all(ids, e.target.checked)} /> {g}</label>}
              {columns.filter((c) => groupOf(c.id) === g).map((c) => <label key={c.id} style={g ? { paddingLeft: 16 } : undefined}><input type="checkbox" checked={!hidden.includes(c.id)} onChange={(e) => toggle(c.id, e.target.checked)} /> {c.label}</label>)}
            </div>
          );
        })}
      </details>
    </aside>
  );
}

function Explorer({ model, search, setSearch, selected, onSelect, prefs, setPrefs }: {
  model: LabModel; search: string; setSearch: (s: string) => void; selected: string | null; onSelect: (id: string) => void; prefs: GraphPrefs; setPrefs: (p: Partial<GraphPrefs>) => void;
}) {
  const q = search.trim().toLowerCase();
  return (
    <aside className="lab-editor-side lab-explorer" aria-label={t('Explorer')}>
      <label className="lab-filter wide"><IconSearch size={13} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('Search')} aria-label={t('Search')} /></label>
      {model.entityTypes.map((type) => {
        const items = model.entities.filter((e) => e.type === type.id && (!q || e.label.toLowerCase().includes(q) || e.id.toLowerCase().includes(q)));
        return items.length ? (
          <details key={type.id} open>
            <summary><span className="lab-dot" style={{ background: typeColor(model, type.id) }} /> {type.label ?? type.id} <span className="muted small">{items.length}</span></summary>
            <ul>{items.map((e) => <li key={e.id}><button type="button" className={selected === e.id ? 'on' : ''} onClick={() => onSelect(e.id)}>{e.label}</button></li>)}</ul>
          </details>
        ) : null;
      })}
      <details open>
        <summary>{t('Relations')}</summary>
        <ul>{model.relationTypes.map((r) => (
          <li key={r.id}><label className="small"><input type="checkbox" checked={!prefs.hidden.includes(r.id)}
            onChange={(e) => setPrefs({ hidden: e.target.checked ? prefs.hidden.filter((x) => x !== r.id) : [...prefs.hidden, r.id] })} /> {r.label ?? r.id} <span className="muted">{model.relations.filter((x) => x.type === r.id).length}</span></label></li>
        ))}</ul>
      </details>
    </aside>
  );
}

function IssueList({ issues }: { issues: Issue[] }) {
  if (!issues.length) return <p className="small muted">{t('The model is valid.')}</p>;
  return <ul className="lab-issues small">{issues.map((i, n) => <li key={n} className={i.level}><b>{i.level === 'error' ? t('Error') : t('Warning')}</b> {i.path && <code>{i.path}</code>} {i.message}</li>)}</ul>;
}


function EntityForm({ model, onSave, onCancel }: { model: LabModel; onSave: (ops: LabOp[], note: string) => void; onCancel: () => void }) {
  const [type, setType] = useState(model.entityTypes[0]?.id ?? '');
  const [label, setLabel] = useState('');
  return (
    <form className="lab-form" onSubmit={(e) => { e.preventDefault(); if (label.trim()) onSave([{ op: 'add', kind: 'entity', value: { id: freeId(model, label.trim().toLowerCase()), type, label: label.trim() } }], t('Added {what}', { what: label.trim() })); }}>
      <strong>{t('New entity')}</strong>
      <label className="small">{t('Type')} <select value={type} onChange={(e) => setType(e.target.value)}>{model.entityTypes.map((x) => <option key={x.id} value={x.id}>{x.label ?? x.id}</option>)}</select></label>
      <label className="small">{t('Name')} <input autoFocus value={label} onChange={(e) => setLabel(e.target.value)} /></label>
      <div className="lab-form-actions"><button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t('Cancel')}</button><button type="submit" className="btn btn-sm" disabled={!label.trim()}>{t('Add')}</button></div>
    </form>
  );
}

function RelationForm({ model, initial, onSave, onCancel }: { model: LabModel; initial: { source?: string; target?: string }; onSave: (ops: LabOp[], note: string) => void; onCancel: () => void }) {
  const typeOf = (id?: string) => model.entities.find((e) => e.id === id)?.type;
  const fits = model.relationTypes.filter((r) => (!initial.source || r.source.includes(typeOf(initial.source) ?? '')) && (!initial.target || r.target.includes(typeOf(initial.target) ?? '')));
  const [type, setType] = useState(fits[0]?.id ?? '');
  const rt = model.relationTypes.find((r) => r.id === type);
  const [source, setSource] = useState(initial.source ?? '');
  const [target, setTarget] = useState(initial.target ?? '');
  const [set, setSet] = useState('');
  const sources = model.entities.filter((e) => rt?.source.includes(e.type)), targets = model.entities.filter((e) => rt?.target.includes(e.type));
  const ok = rt && sources.some((e) => e.id === source) && targets.some((e) => e.id === target);
  return (
    <form className="lab-form" onSubmit={(e) => {
      e.preventDefault();
      if (!ok) return;
      const value = { id: freeId(model, `${source}${set ? `.${set}` : ''}-${type}-${target}`), type, source, target, ...(set ? { sourceRelation: set } : {}) };
      onSave([{ op: 'add', kind: 'relation', value }], t('Connected {a} to {b}', { a: source, b: target }));
    }}>
      <strong>{t('New relation')}</strong>
      {!fits.length && <p className="small warn-text">{t('No relation type connects these two entities.')}</p>}
      <label className="small">{t('Type')} <select value={type} onChange={(e) => setType(e.target.value)}>{(fits.length ? fits : model.relationTypes).map((x) => <option key={x.id} value={x.id}>{x.label ?? x.id}</option>)}</select></label>
      <label className="small">{t('From')} <select value={source} onChange={(e) => setSource(e.target.value)}><option value="" />{sources.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
      {rt?.sourceRelation?.length ? <label className="small">{t('As a set')} <select value={set} onChange={(e) => setSet(e.target.value)}><option value="">{t('(the entity itself)')}</option>{rt.sourceRelation.map((x) => <option key={x} value={x}>{x}</option>)}</select></label> : null}
      <label className="small">{t('To')} <select value={target} onChange={(e) => setTarget(e.target.value)}><option value="" />{targets.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
      <div className="lab-form-actions"><button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t('Cancel')}</button><button type="submit" className="btn btn-sm" disabled={!ok}>{t('Add')}</button></div>
    </form>
  );
}
