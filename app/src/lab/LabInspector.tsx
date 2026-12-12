// The inspector of a lab: what the selection means.
//   a node     its results against every object of the matrix (allowed, blocked, not allowed…), grouped, each one
//              opening its "why"; then its direct relations.
//   a cell     the result per metric and every path that grants it, drawn as a vertical trail (node, relation in its
//              colour, node…); hovering a path lights it in the graph, the bin on a relation shows what removing it
//              changes; a row of buttons adds a direct relation.
//   a relation what it links.
// litOf says what the graph lights for the same selection.
import { Fragment, useEffect, useMemo, useState } from 'react';
import type { CellResult, MatrixResult } from '../../../scripts/lib/lab/engine.ts';
import type { LabModel, MatrixView, Relation } from '../../../scripts/lib/lab/model.ts';
import { t } from '../i18n';
import { IconArrowLeft, IconGraph, IconPlus, IconTrash } from '../components/Icons';
import { dashOf, relColor, typeColor } from './LabGraph';
import { cellTone, kindOf, type CellPick, type Only } from './LabMatrix';
import { computeMatrix } from './use-matrix';
import { applyPatch, type LabOp } from '../../../scripts/lib/lab/patch.ts';
import { errorsOf } from '../../../scripts/lib/lab/model.ts';
import { validateLab } from '../../../scripts/lib/lab/engine.ts';

export const relText = (model: LabModel, r: Relation) => {
  const name = (id: string) => model.entities.find((e) => e.id === id)?.label ?? id;
  const rt = model.relationTypes.find((x) => x.id === r.type);
  return `${r.sourceRelation ? t('members of {name}', { name: name(r.source) }) : name(r.source)} → ${rt?.label ?? r.type}${typeof r.props?.event === 'string' ? ` ${r.props.event}` : ''} → ${name(r.target)}`;
};

// The results of an entity against the other side of the matrix (a row against its columns, a column against its rows).
function resultsOf(view: MatrixView | undefined, result: MatrixResult | null, id: string) {
  if (!view || !result) return null;
  if (result.rows.some((r) => r.id === id)) return result.columns.map((c) => ({ other: c, pick: { row: id, column: c.id }, cell: result.cells[id]?.[c.id] }));
  if (result.columns.some((c) => c.id === id)) return result.rows.map((r) => ({ other: r, pick: { row: r.id, column: id }, cell: result.cells[r.id]?.[id] }));
  return null;
}

// The accesses that go through an entity that is neither a row nor a column (a group, a folder): every cell with a
// path through one of its relations, grouped by column, keeping only those paths.
function throughOf(model: LabModel, result: MatrixResult | null, id: string) {
  if (!result) return null;
  const mine = new Set(model.relations.filter((r) => r.source === id || r.target === id).map((r) => r.id));
  const out: { column: string; items: { row: string; cell: CellResult; paths: string[][] }[] }[] = [];
  for (const c of result.columns) {
    const items = result.rows.flatMap((r) => {
      const cell = result.cells[r.id]?.[c.id];
      const paths = cell?.value === 'allowed' ? cell.paths.filter((p) => p.some((x) => mine.has(x))) : [];
      return paths.length ? [{ row: r.id, cell: cell!, paths }] : [];
    });
    if (items.length) out.push({ column: c.id, items });
  }
  return out;
}

export function litOf(model: LabModel, view: MatrixView | undefined, result: MatrixResult | null, pick: CellPick | null, selected: string | null, hover: string[] | null): string[][] {
  if (hover) return [hover];
  if (pick && result) return result.cells[pick.row]?.[pick.column]?.paths ?? [];
  if (!selected) return [];
  if (model.relations.some((r) => r.id === selected)) return [[selected]];
  const direct = model.relations.filter((r) => r.source === selected || r.target === selected).map((r) => [r.id]);
  const own = resultsOf(view, result, selected);
  const reach = own ? own.filter((x) => x.cell?.value === 'allowed').flatMap((x) => x.cell!.paths)
    : (throughOf(model, result, selected) ?? []).flatMap((g) => g.items.flatMap((i) => i.paths));
  return [...direct, ...reach];
}

const GROUPS: { tone: (v: MatrixView, c: CellResult) => boolean; label: () => string; cls: string }[] = [
  { cls: 'allowed', label: () => t('Allowed'), tone: (_, c) => c.value === 'allowed' },
  { cls: 'blocked', label: () => t('Blocked'), tone: (_, c) => c.value === 'denied' && Boolean(c.blockedBy) },
  { cls: 'denied', label: () => t('Not allowed'), tone: (_, c) => c.value === 'denied' && !c.blockedBy },
  { cls: 'unknown', label: () => t('Unknown'), tone: (_, c) => c.value === 'unknown' || c.value === 'not-evaluated' },
  { cls: 'error', label: () => t('Error'), tone: (_, c) => c.value === 'error' },
];

function Chip({ model, id }: { model: LabModel; id: string }) {
  const e = model.entities.find((x) => x.id === id);
  return <span className="lab-step" style={{ ['--c' as string]: typeColor(model, e?.type ?? '') }} title={model.entityTypes.find((x) => x.id === e?.type)?.label}><i />{e?.label ?? id}</span>;
}

const relLabel = (model: LabModel, r: Relation) => model.relationTypes.find((x) => x.id === r.type)?.label ?? r.type;

// One path, top to bottom: ● Helena (Usuário) │ integra │ ● Auditoria (Equipe) ┆ visualiza, por grupo ┆ ● Atlas …
function Trail({ model, path, n, onHover, onRemove, removing, blocked }: {
  model: LabModel; path: string[]; n?: number; onHover?: (p: string[] | null) => void; onRemove?: (rel: string) => void; removing?: string | null; blocked?: boolean;
}) {
  const rels = path.map((id) => model.relations.find((r) => r.id === id)).filter((r): r is Relation => Boolean(r));
  if (!rels.length) return null;
  const node = (id: string) => {
    const e = model.entities.find((x) => x.id === id);
    return <div className="lab-trail-node"><i style={{ background: typeColor(model, e?.type ?? '') }} /><span>{e?.label ?? id}</span><small>{model.entityTypes.find((x) => x.id === e?.type)?.label}</small></div>;
  };
  return (
    <div className={`lab-trail${blocked ? ' blocked' : ''}`} onMouseEnter={() => onHover?.(path)} onMouseLeave={() => onHover?.(null)}>
      {n !== undefined && <p className="lab-trail-head">{t('Path {n}', { n: String(n) })}</p>}
      {node(rels[0].source)}
      {rels.map((r) => (
        <Fragment key={r.id}>
          <div className={`lab-trail-link${dashOf(model, r) ? ' dashed' : ''}${removing === r.id ? ' removing' : ''}`} style={{ ['--line' as string]: relColor(model, r.type) }}>
            <span>{relLabel(model, r)}{r.sourceRelation ? <em> · {t('through a group')}</em> : null}</span>
            {onRemove && <button type="button" className="icon-btn lab-trail-rm" title={t('Remove this relation')} aria-label={t('Remove {what}', { what: relText(model, r) })}
              onClick={() => onRemove(r.id)} onMouseEnter={() => onHover?.([r.id])}><IconTrash size={13} /></button>}
          </div>
          {node(r.target)}
        </Fragment>
      ))}
    </div>
  );
}

// A relation seen from one of its ends: "integra → Auditoria" or "Diana → integra".
function Link({ model, r, from }: { model: LabModel; r: Relation; from: string }) {
  const name = (id: string) => model.entities.find((e) => e.id === id)?.label ?? id;
  const rel = <span className={`lab-rel${dashOf(model, r) ? ' dashed' : ''}`} style={{ ['--line' as string]: relColor(model, r.type) }}>{relLabel(model, r)}</span>;
  return r.source === from ? <span className="lab-link">{rel}<span className="muted">→</span>{name(r.target)}</span>
    : <span className="lab-link">{name(r.source)}{r.sourceRelation ? <em className="muted small"> ({t('members')})</em> : null}<span className="muted">→</span>{rel}</span>;
}

export function Inspector({ model, view, result, pick, selected, compact, onPick, onBack, onHover, onShowPaths, onRemove, onRename, onApply, summary, only, setOnly }: {
  model: LabModel; view?: MatrixView; result: MatrixResult | null; pick: CellPick | null; selected: string | null; compact?: boolean;
  onPick: (p: CellPick) => void; onBack?: () => void; onHover: (p: string[] | null) => void;
  onShowPaths?: () => void; onRemove?: (r: Relation) => void; onRename?: (id: string, label: string) => void;
  onApply?: (ops: LabOp[], note: string) => Promise<boolean>; summary?: boolean; only?: Only | null; setOnly?: (o: Only | null) => void;
}) {
  const name = (id: string) => model.entities.find((e) => e.id === id)?.label ?? id;
  const cls = `lab-inspector${compact ? ' compact' : ''}`;
  const remove = (r: Relation) => onRemove && <button type="button" className="icon-btn" title={t('Remove this relation')} aria-label={t('Remove this relation')} onClick={() => onRemove(r)}><IconTrash size={13} /></button>;

  if (pick && view && result) {
    const cell = result.cells[pick.row]?.[pick.column];
    if (!cell) return null;
    return <CellView key={`${pick.row}|${pick.column}`} model={model} view={view} result={result} pick={pick} cell={cell} compact={compact}
      backTo={onBack ? name(selected ?? '') : undefined} onBack={onBack} onHover={onHover} onShowPaths={onShowPaths} onApply={onApply} />;
  }
  if (summary && view && result && !selected) return <MatrixSummary model={model} view={view} result={result} only={only ?? null} setOnly={setOnly} compact={compact} />;

  const relation = selected ? model.relations.find((r) => r.id === selected) : undefined;
  if (relation) return (
    <div className={cls}>
      <Trail model={model} path={[relation.id]} />
      <div className="lab-form-actions">{remove(relation)}</div>
      {relation.props && <p className="small muted">{Object.entries(relation.props).map(([k, v]) => `${k}: ${v}`).join(' · ')}</p>}
    </div>
  );

  const entity = selected ? model.entities.find((e) => e.id === selected) : undefined;
  if (!entity) return <p className={`${cls} small muted`}>{t('Select a cell or a node to see why.')}</p>;
  const results = resultsOf(view, result, entity.id);
  const through = results ? null : throughOf(model, result, entity.id);
  const links = model.relations.filter((r) => r.source === entity.id || r.target === entity.id);
  return (
    <div className={cls}>
      <div className="lab-inspector-head">
        <span className="lab-dot" style={{ background: typeColor(model, entity.type) }} />
        {onRename ? <input key={entity.id} className="lab-rename" defaultValue={entity.label} aria-label={t('Name')}
          onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== entity.label) onRename(entity.id, v); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
          : <strong>{entity.label}</strong>}
        <span className="small muted">{model.entityTypes.find((x) => x.id === entity.type)?.label ?? entity.type}</span>
      </div>
      {results && view && <>
        <div className="lab-summary">{GROUPS.map((g) => {
          const n = results.filter((x) => x.cell && g.tone(view, x.cell)).length;
          return n ? <span key={g.cls} className={`lab-count ${g.cls}`}><b>{n}</b> {g.label()}</span> : null;
        })}</div>
        {GROUPS.map((g) => {
          const items = results.filter((x) => x.cell && g.tone(view, x.cell));
          return items.length ? (
            <section key={g.cls} className="lab-results">
              <p className="lab-label">{g.label()}</p>
              <ul>{items.map((x) => (
                <li key={x.other.id}>
                  <button type="button" className="lab-result" onClick={() => onPick(x.pick)}
                    onMouseEnter={() => onHover(x.cell!.paths.length ? x.cell!.paths.flat() : x.cell!.blockedBy?.flat() ?? null)} onMouseLeave={() => onHover(null)}>
                    <Chip model={model} id={x.other.id} />
                    <span className={`lab-badge tone-${cellTone(view, x.cell!)}`}>{x.cell!.label}</span>
                    {x.cell!.paths.length > 1 && <span className="small muted">{t('{n} paths', { n: String(x.cell!.paths.length) })}</span>}
                  </button>
                </li>
              ))}</ul>
            </section>
          ) : null;
        })}
      </>}
      {!results && through && view && (through.length ? <>
        <p className="lab-label">{t('Accesses through {name}', { name: entity.label })}</p>
        <div className="lab-summary">
          <span className="lab-count allowed"><b>{new Set(through.flatMap((g) => g.items.map((i) => i.row))).size}</b> {model.entityTypes.find((x) => x.id === view.rows)?.label ?? view.rows}</span>
          <span className="lab-count allowed"><b>{through.length}</b> {model.entityTypes.find((x) => x.id === view.columns)?.label ?? view.columns}</span>
        </div>
        <ul className="lab-through">{through.map((g) => (
          <li key={g.column} onMouseEnter={() => onHover(g.items.flatMap((i) => i.paths).flat())} onMouseLeave={() => onHover(null)}>
            <Chip model={model} id={g.column} />
            <span className="lab-who">{g.items.map((i) => (
              <button key={i.row} type="button" className="lab-who-item" title={t('Why {a} reaches {b}', { a: name(i.row), b: name(g.column) })}
                onClick={() => onPick({ row: i.row, column: g.column })} onMouseEnter={(e) => { e.stopPropagation(); onHover(i.paths.flat()); }}>
                {name(i.row)} <span className={`lab-badge tone-${cellTone(view, i.cell)}`}>{i.cell.label}</span>
              </button>
            ))}</span>
          </li>
        ))}</ul>
      </> : <p className="small muted">{t('No access goes through {name}.', { name: entity.label })}</p>)}
      {links.length > 0 && <section className="lab-results">
        <p className="lab-label">{t('Direct relations')}</p>
        <ul className="lab-links">{links.map((r) => <li key={r.id} onMouseEnter={() => onHover([r.id])} onMouseLeave={() => onHover(null)}><Link model={model} r={r} from={entity.id} />{remove(r)}</li>)}</ul>
      </section>}
    </div>
  );
}

export const freeId = (model: LabModel, base: string) => {
  const clean = base.normalize('NFD').replace(/[^\w.:-]+/g, '_').replace(/^_+/, '').slice(0, 70) || 'x';
  const taken = new Set([...model.entities, ...model.relations].map((x) => x.id));
  let id = clean, n = 2;
  while (taken.has(id)) id = `${clean}_${n++}`;
  return id;
};

// A cell: its result, why (its paths as trails), and how to change it (spec CA03): a result is computed, so a change
// goes to what it comes from: add a direct relation between the row and the column, or remove a relation on a path
// (the bin on the trail). Every choice shows what else changes in the matrix before it is applied.
type Choice = { key: string; label: string; what: string; ops: LabOp[]; kind: 'add' | 'remove'; rel?: string };
function CellView({ model, view, result, pick, cell, compact, backTo, onBack, onHover, onShowPaths, onApply }: {
  model: LabModel; view: MatrixView; result: MatrixResult; pick: CellPick; cell: CellResult; compact?: boolean; backTo?: string; onBack?: () => void;
  onHover: (p: string[] | null) => void; onShowPaths?: () => void; onApply?: (ops: LabOp[], note: string) => Promise<boolean>;
}) {
  const name = (id: string) => model.entities.find((e) => e.id === id)?.label ?? id;
  const typeOf = (id: string) => model.entities.find((e) => e.id === id)?.type ?? '';
  const [choice, setChoice] = useState<Choice | null>(null);
  const [more, setMore] = useState(false);
  const adds = useMemo(() => model.relationTypes.filter((rt) => rt.source.includes(typeOf(pick.row)) && rt.target.includes(typeOf(pick.column))
    && !model.relations.some((r) => r.type === rt.id && r.source === pick.row && r.target === pick.column && !r.sourceRelation))
    .map((rt): Choice => ({ key: `add-${rt.id}`, kind: 'add', what: `${name(pick.row)} → ${rt.label ?? rt.id} → ${name(pick.column)}`, label: t('Added {what}', { what: `${name(pick.row)} → ${rt.label ?? rt.id} → ${name(pick.column)}` }), rel: rt.id,
      ops: [{ op: 'add', kind: 'relation', value: { id: freeId(model, `${pick.row}-${rt.id}-${pick.column}`), type: rt.id, source: pick.row, target: pick.column } }] })),
  [model, pick]); // eslint-disable-line react-hooks/exhaustive-deps
  const remove = onApply ? (id: string) => {
    const r = model.relations.find((x) => x.id === id);
    if (r) setChoice(choice?.rel === id ? null : { key: `rm-${id}`, kind: 'remove', rel: id, what: relText(model, r), label: t('Removed {what}', { what: relText(model, r) }), ops: [{ op: 'remove', kind: 'relation', id }] });
  } : undefined;
  const shown = more ? cell.paths : cell.paths.slice(0, 2);
  return (
    <div className={`lab-inspector${compact ? ' compact' : ''}`} aria-live="polite">
      <div className="lab-inspector-head">
        {onBack && <button type="button" className="icon-btn" onClick={onBack} title={t('Back to {name}', { name: backTo ?? '' })} aria-label={t('Back to {name}', { name: backTo ?? '' })}><IconArrowLeft size={14} /></button>}
        <strong className="lab-cell-title">{name(pick.row)} <span className="muted">→</span> {name(pick.column)}</strong>
        <span className="lab-spacer" />
        {onShowPaths && cell.paths.length > 0 && <button type="button" className="icon-btn" onClick={onShowPaths} title={t('See the path in the graph')} aria-label={t('See the path in the graph')}><IconGraph size={15} /></button>}
      </div>
      <div className="lab-metrics small">
        <span className={`lab-badge tone-${cellTone(view, cell)}`}>{cell.label}</span>
        {view.metric.length > 1 && view.metric.map((m) => {
          const v = cell.detail?.[m] ?? cell.value;
          return <span key={m} className={`lab-metric ${v}`}>{v === 'allowed' ? '✓' : v === 'denied' ? '✕' : '?'} {view.labels?.[m] ?? m}</span>;
        })}
      </div>
      {cell.paths.length > 0 && <>
        <p className="lab-label">{cell.paths.length > 1 ? t('{n} paths grant it', { n: String(cell.paths.length) }) : t('The path that grants it')}</p>
        <div className="lab-trails">{shown.map((p, i) => <Trail key={i} model={model} path={p} n={cell.paths.length > 1 ? i + 1 : undefined} onHover={onHover} onRemove={remove} removing={choice?.rel} />)}</div>
        {cell.paths.length > 2 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMore(!more)}>{more ? t('Show fewer') : t('Show {n} more paths', { n: String(cell.paths.length - 2) })}</button>}
      </>}
      {cell.blockedBy && <><p className="lab-label">{t('Excluded by')}</p><div className="lab-trails">{cell.blockedBy.map((p, i) => <Trail key={i} model={model} path={p} blocked onHover={onHover} onRemove={remove} removing={choice?.rel} />)}</div></>}
      {cell.reason && cell.reason !== 'excluded' && <p className={`small ${cell.value === 'error' ? 'warn-text' : 'muted'}`}>{cell.reason}</p>}
      {!cell.paths.length && !cell.blockedBy && cell.value === 'denied' && <p className="small muted">{t('No relation leads here.')}</p>}
      {onApply && adds.length > 0 && <>
        <p className="lab-label">{t('Add directly')}</p>
        <div className="lab-adds">{adds.map((c) => {
          const rt = model.relationTypes.find((x) => x.id === c.rel)!;
          return <button key={c.key} type="button" className={`lab-add${choice?.key === c.key ? ' on' : ''}`} aria-pressed={choice?.key === c.key} style={{ ['--line' as string]: relColor(model, rt.id) }}
            onClick={() => setChoice(choice?.key === c.key ? null : c)}><IconPlus size={12} />{rt.label ?? rt.id}</button>;
        })}</div>
      </>}
      {onApply && cell.paths.length > 0 && !choice && <p className="small muted">{t('To take it away, remove a relation on a path (the bin).')}</p>}
      {onApply && choice && <Impact model={model} view={view} result={result} pick={pick} choice={choice} onCancel={() => setChoice(null)}
        onApply={() => void onApply(choice.ops, choice.label).then((ok) => { if (ok) setChoice(null); })} />}
    </div>
  );
}

// What a change does to the whole matrix, computed by the engine before anything is saved.
function Impact({ model, view, result, pick, choice, onCancel, onApply }: { model: LabModel; view: MatrixView; result: MatrixResult; pick: CellPick; choice: Choice; onCancel: () => void; onApply: () => void }) {
  const name = (id: string) => model.entities.find((e) => e.id === id)?.label ?? id;
  const [impact, setImpact] = useState<{ row: string; column: string; from: string; to: string }[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setImpact(null); setError('');
    let gone = false, next: LabModel;
    try { next = applyPatch(model, choice.ops); } catch (e) { setError((e as Error).message); return; }
    const bad = errorsOf(validateLab(next).issues);
    if (bad.length) { setError(bad[0].message); return; }
    void computeMatrix(next, view.id).then((r) => {
      if (gone) return;
      const changes: { row: string; column: string; from: string; to: string }[] = [];
      for (const row of result.rows) for (const col of result.columns) {
        const a = result.cells[row.id]?.[col.id]?.label, b = r.cells[row.id]?.[col.id]?.label;
        if (a !== b) changes.push({ row: row.id, column: col.id, from: a ?? '·', to: b ?? '·' });
      }
      setImpact(changes);
    });
    return () => { gone = true; };
  }, [choice]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="lab-impact" role="status" ref={(el) => el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })}>
      <p className="small"><b>{choice.kind === 'remove' ? t('Remove this relation?') : t('Add this relation?')}</b> <span className="muted">{choice.what}</span></p>
      {error ? <p className="small warn-text">{error}</p>
        : !impact ? <p className="small muted">{t('Computing…')}</p>
        : <>
          <p className="small">{impact.length ? t('{n} results change:', { n: String(impact.length) }) : t('No result changes.')}</p>
          {impact.length > 0 && <ul className="lab-diff small">{impact.slice(0, 12).map((d) => (
            <li key={`${d.row}|${d.column}`} className={d.row === pick.row && d.column === pick.column ? 'here' : ''}><span>{name(d.row)} · {name(d.column)}</span> <s>{d.from}</s> → <b>{d.to}</b></li>
          ))}{impact.length > 12 && <li className="muted">{t('and {n} more', { n: String(impact.length - 12) })}</li>}</ul>}
          <div className="lab-form-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t('Cancel')}</button>
            <button type="button" className="btn btn-sm" onClick={onApply}>{t('Apply')}</button>
          </div>
        </>}
    </div>
  );
}

// The matrix at a glance, when nothing is selected: how many results of each kind, each one a filter.
function MatrixSummary({ model, view, result, only, setOnly, compact }: { model: LabModel; view: MatrixView; result: MatrixResult; only: Only | null; setOnly?: (o: Only | null) => void; compact?: boolean }) {
  const counts: Record<Only, number> = { allowed: 0, blocked: 0, none: 0, unknown: 0 };
  const levels = new Map<string, number>();
  for (const r of result.rows) for (const c of result.columns) {
    const cell = result.cells[r.id]?.[c.id];
    if (!cell) continue;
    counts[kindOf(cell)]++;
    if (cell.value === 'allowed') levels.set(cell.label, (levels.get(cell.label) ?? 0) + 1);
  }
  const KINDS: { k: Only; label: string }[] = [{ k: 'allowed', label: t('Allowed') }, { k: 'blocked', label: t('Blocked') }, { k: 'none', label: t('Not allowed') }, { k: 'unknown', label: t('Unknown') }];
  const typeName = (id: string) => model.entityTypes.find((x) => x.id === id)?.label ?? id;
  return (
    <div className={`lab-inspector${compact ? ' compact' : ''}`}>
      <div className="lab-inspector-head"><strong>{view.label ?? t('Matrix')}</strong><span className="small muted">{typeName(view.rows)} × {typeName(view.columns)}</span></div>
      <p className="lab-label">{t('Results')}</p>
      <div className="lab-kinds">{KINDS.filter((x) => counts[x.k]).map((x) => (
        <button key={x.k} type="button" className={`lab-count ${x.k}${only === x.k ? ' on' : ''}`} aria-pressed={only === x.k} disabled={!setOnly}
          title={t('Highlight only these cells')} onClick={() => setOnly?.(only === x.k ? null : x.k)}><b>{counts[x.k]}</b> {x.label}</button>
      ))}</div>
      {levels.size > 0 && <><p className="lab-label">{t('Levels')}</p>
        <ul className="lab-levels small">{[...levels].map(([label, n]) => <li key={label}><span className={`lab-badge tone-${cellTone(view, Object.values(result.cells).flatMap((row) => Object.values(row)).find((c) => c.label === label)!)}`}>{label}</span> <span className="muted">{n}</span></li>)}</ul></>}
      <p className="small muted">{t('Select a cell to see why and to change it.')}</p>
    </div>
  );
}
