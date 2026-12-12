// The matrix view of a lab: rows × columns of a matrix view, each cell computed by the engine. Sticky header and first
// column; rows virtualized; Ctrl + scroll scales sizes and fonts for real (not a transform), keeping the point under
// the cursor. A cell shows its text, never only a colour.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { CellResult, MatrixResult } from '../../../scripts/lib/lab/engine.ts';
import type { LabModel, MatrixView } from '../../../scripts/lib/lab/model.ts';
import { t } from '../i18n';
import { useCtrlWheelZoom } from './zoom';

export interface CellPick { row: string; column: string }
const TONES = ['purple', 'green', 'blue', 'ochre'];
// ponytail: rows are virtualized, columns are not; virtualize columns too if a lab needs hundreds of them.

export function cellTone(view: MatrixView, cell: CellResult): string {
  if (cell.value === 'error') return 'error';
  if (cell.value === 'unknown') return 'unknown';
  if (cell.value !== 'allowed') return cell.blockedBy ? 'blocked' : 'none';
  const first = view.metric.findIndex((m) => cell.detail?.[m] === 'allowed');
  return TONES[Math.max(0, first) % TONES.length];
}

// The kinds of result a person can single out (the others fade).
export type Only = 'allowed' | 'blocked' | 'none' | 'unknown';
export const kindOf = (cell: CellResult): Only => cell.value === 'allowed' ? 'allowed' : cell.value === 'denied' ? (cell.blockedBy ? 'blocked' : 'none') : 'unknown';

export function LabMatrix({ model, view, result, zoom, setZoom, filter, selected, onSelect, height, hidden = [], only = null }: {
  model: LabModel; view: MatrixView; result: MatrixResult | null; zoom: number; setZoom: (z: number) => void;
  filter: string; selected: CellPick | null; onSelect: (pick: CellPick) => void; height?: number; hidden?: string[]; only?: Only | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  useCtrlWheelZoom(box, zoom, setZoom);
  // The space the matrix has: cells grow to fill it (up to a limit) and scroll only when they no longer fit.
  const [space, setSpace] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = box.current; if (!el) return;
    const watch = new ResizeObserver(() => setSpace({ w: el.clientWidth, h: el.clientHeight }));
    watch.observe(el); return () => watch.disconnect();
  }, []);
  const q = filter.trim().toLowerCase();
  const rows = useMemo(() => (result?.rows ?? []).filter((r) => !hidden.includes(r.id) && (!q || r.label.toLowerCase().includes(q) || r.id.toLowerCase().includes(q))), [result, q, hidden]);
  const columns = useMemo(() => (result?.columns ?? []).filter((c) => !hidden.includes(c.id)), [result, hidden]);
  // Column groups: the entity each column is linked to through the groupBy relation (a folder for a document).
  const groups = useMemo(() => {
    if (!view.groupBy) return null;
    const label = new Map(model.entities.map((e) => [e.id, e.label]));
    const of = (c: string) => model.relations.find((r) => r.type === view.groupBy && (r.target === c || r.source === c));
    const out: { label: string; span: number }[] = [];
    for (const c of columns) {
      const r = of(c.id), name = r ? label.get(r.target === c.id ? r.source : r.target) ?? '' : '';
      if (out.length && out[out.length - 1].label === name) out[out.length - 1].span++; else out.push({ label: name, span: 1 });
    }
    return out;
  }, [view.groupBy, model, columns]);
  const fit = (free: number, n: number, min: number, max: number) => Math.max(min, Math.min(max, n ? free / n : min)) * zoom;
  const firstW = fit(space.w * 0.22, 1, 150, 240);
  const colW = fit(space.w - firstW - 16, columns.length, 108, 220);
  const rowH = fit(space.h - 16, rows.length + (groups ? 2 : 1), 34, 52);
  const font = 13 * zoom;
  const virtual = useVirtualizer({ count: rows.length, getScrollElement: () => box.current, estimateSize: () => rowH, overscan: 12 });
  // Sizes change with the zoom: measure again.
  useEffect(() => { virtual.measure(); }, [rowH, virtual]);
  const items = virtual.getVirtualItems();
  const before = items[0]?.start ?? 0, after = virtual.getTotalSize() - (items.at(-1)?.end ?? 0);
  const name = (m: string) => view.labels?.[m] ?? m;

  if (!result) return <div className="lab-matrix lab-empty muted small" style={{ height }}>{t('Computing…')}</div>;
  return (
    <div ref={box} className="lab-matrix" style={{ height, fontSize: font, ['--lab-row' as string]: `${rowH}px` }} role="region" aria-label={view.label ?? t('Matrix')} tabIndex={0}>
      {result.error && <p className="lab-matrix-error" role="alert">{t('The engine could not evaluate this lab: {reason}', { reason: result.error })}</p>}
      <table className="lab-table" style={{ width: firstW + colW * columns.length }}>
        <colgroup><col style={{ width: firstW }} />{columns.map((c) => <col key={c.id} style={{ width: colW }} />)}</colgroup>
        <thead>
          {groups && <tr style={{ height: rowH }}><th className="lab-corner" />{groups.map((g, i) => <th key={i} colSpan={g.span} className="lab-group">{g.label}</th>)}</tr>}
          <tr style={{ height: rowH }}>
            <th className="lab-corner" style={{ top: groups ? rowH : 0 }}>{model.entityTypes.find((x) => x.id === view.rows)?.label ?? view.rows}{view.rowsRelation ? ` (${t('members')})` : ''}</th>
            {columns.map((c) => <th key={c.id} scope="col" style={{ top: groups ? rowH : 0 }} title={c.label}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {before > 0 && <tr style={{ height: before }} aria-hidden="true" />}
          {items.map((item) => {
            const r = rows[item.index];
            return (
              <tr key={r.id} style={{ height: rowH }}>
                <th scope="row" className="lab-rowhead" title={r.id}>{r.label}</th>
                {columns.map((c) => {
                  const cell = result.cells[r.id]?.[c.id] ?? { value: 'not-evaluated', label: '·', paths: [] } as CellResult;
                  const on = selected?.row === r.id && selected.column === c.id;
                  const detail = view.metric.map((m) => `${name(m)}: ${cell.detail?.[m] ?? cell.value}`).join(', ');
                  return (
                    <td key={c.id}>
                      <button type="button" className={`lab-cell tone-${cellTone(view, cell)}${on ? ' on' : ''}${only && kindOf(cell) !== only ? ' faded' : ''}`} aria-pressed={on}
                        aria-label={`${r.label}, ${c.label}: ${cell.label}`} title={detail} onClick={() => onSelect({ row: r.id, column: c.id })}>
                        {cell.label}
                      </button>
                    </td>
                  );
                })}
              </tr>
            );
          })}
          {after > 0 && <tr style={{ height: after }} aria-hidden="true" />}
        </tbody>
      </table>
      {!rows.length && <p className="muted small lab-pad">{q ? t('No row matches the filter.') : t('This view has no rows.')}</p>}
    </div>
  );
}
