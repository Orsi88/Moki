// The graph view of a lab: entities as small nodes in layers (one per entity type, ELK layered layout), relations as
// curved edges. Selecting a matrix cell lights its paths. Dragging a node moves it (remembered per presentation);
// connecting two nodes proposes a relation. Hiding a relation type hides edges only: the evaluation never changes.
// Ctrl + scroll zooms around the cursor; a plain scroll scrolls the page.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Background, BackgroundVariant, Handle, MarkerType, Position, ReactFlow, ReactFlowProvider, useReactFlow,
  type Connection, type Edge, type Node, type NodeProps, type Viewport } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import ELK from 'elkjs/lib/elk.bundled.js';
import type { GraphView, LabModel } from '../../../scripts/lib/lab/model.ts';
import { t } from '../i18n';
import { useKeepCtrlWheel, ZOOM } from './zoom';

export const PALETTE = ['#628CC5', '#9876BD', '#C8A259', '#51936E', '#9299A3', '#C56B6B'];
export const typeColor = (model: LabModel, type: string) => model.entityTypes.find((x) => x.id === type)?.color ?? PALETTE[Math.max(0, model.entityTypes.findIndex((x) => x.id === type)) % PALETTE.length];
export const relColor = (model: LabModel, type: string) => model.relationTypes.find((r) => r.id === type)?.color ?? PALETTE[(model.relationTypes.findIndex((r) => r.id === type) + 1) % PALETTE.length];
// Solid: a direct relation. Dashed: the relation type says so, or the relation comes from a set (a group's members).
export const dashOf = (model: LabModel, r: { type: string; sourceRelation?: string }) => model.relationTypes.find((x) => x.id === r.type)?.style === 'dashed' || r.sourceRelation ? '6 4' : undefined;
const W = 132, H = 34;
const elk = new ELK();

export interface GraphPrefs { hidden: string[]; labels: boolean; dots: boolean }
export interface GraphState { positions?: Record<string, { x: number; y: number }>; viewport?: Viewport }
type LabNodeData = { label: string; type: string; color: string; dim: boolean; lit: boolean; direction: 'down' | 'right' };

const LabNode = memo(({ data, selected }: NodeProps<Node<LabNodeData>>) => {
  const side = data.direction === 'right' ? [Position.Left, Position.Right] : [Position.Top, Position.Bottom];
  return (
    <div className={`lab-node${selected ? ' on' : ''}${data.dim ? ' dim' : ''}${data.lit ? ' lit' : ''}`} style={{ ['--c' as string]: data.color }} title={`${data.type}: ${data.label}`}>
      <Handle type="target" position={side[0]} className="lab-handle" />
      <span className="lab-node-dot" aria-hidden="true" />
      <span className="lab-node-label">{data.label}</span>
      <Handle type="source" position={side[1]} className="lab-handle" />
    </div>
  );
});
const NODE_TYPES = { lab: LabNode };

async function layout(model: LabModel, view: GraphView, ids: string[]): Promise<Record<string, { x: number; y: number }>> {
  const layers = view.layers ?? model.entityTypes.map((e) => e.id);
  const type = new Map(model.entities.map((e) => [e.id, e.type]));
  const shown = new Set(ids);
  const graph = await elk.layout({
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered', 'elk.direction': view.direction === 'right' ? 'RIGHT' : 'DOWN',
      'elk.partitioning.activate': 'true', 'elk.layered.spacing.nodeNodeBetweenLayers': '70', 'elk.spacing.nodeNode': '22',
      'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF', 'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
    },
    children: ids.map((id) => ({ id, width: W, height: H, layoutOptions: { 'elk.partitioning.partition': String(Math.max(0, layers.indexOf(type.get(id) ?? ''))) } })),
    edges: model.relations.filter((r) => shown.has(r.source) && shown.has(r.target) && r.source !== r.target).map((r) => ({ id: r.id, sources: [r.source], targets: [r.target] })),
  });
  return Object.fromEntries((graph.children ?? []).map((c) => [c.id, { x: c.x ?? 0, y: c.y ?? 0 }]));
}

function Graph({ model, view, prefs, lit, selected, onSelect, state, onState, onConnect, height, reveal = 0 }: GraphProps) {
  const box = useRef<HTMLDivElement>(null);
  useKeepCtrlWheel(box);
  const flow = useReactFlow();
  const layers = view.layers ?? model.entityTypes.map((e) => e.id);
  const ids = useMemo(() => model.entities.filter((e) => layers.includes(e.type)).map((e) => e.id), [model.entities, layers]);
  const structure = `${view.direction}|${layers.join(',')}|${ids.join(',')}|${model.relations.map((r) => `${r.source}>${r.target}`).join(',')}`;
  const [auto, setAuto] = useState<Record<string, { x: number; y: number }> | null>(null);
  const [moved, setMoved] = useState<Record<string, { x: number; y: number }>>(state.positions ?? {});
  useEffect(() => { let gone = false; void layout(model, view, ids).then((p) => { if (!gone) setAuto(p); }); return () => { gone = true; }; }, [structure]); // eslint-disable-line react-hooks/exhaustive-deps
  const fitted = useRef(Boolean(state.viewport));
  useEffect(() => { if (auto && !fitted.current) { fitted.current = true; requestAnimationFrame(() => void flow.fitView({ padding: 0.12, maxZoom: 1.2 })); } }, [auto, flow]);

  const litRel = useMemo(() => new Set(lit.flat()), [lit]);
  const litNode = useMemo(() => new Set(model.relations.filter((r) => litRel.has(r.id)).flatMap((r) => [r.source, r.target])), [model.relations, litRel]);
  const focus = litRel.size > 0 || Boolean(selected && model.entities.some((e) => e.id === selected));
  // A choice made outside the graph (explorer, inspector): bring the lit part into view.
  useEffect(() => {
    if (!reveal || !auto) return;
    const ids = [...litNode, ...(selected && model.entities.some((e) => e.id === selected) ? [selected] : [])];
    if (ids.length) void flow.fitView({ nodes: ids.map((id) => ({ id })), padding: 0.35, maxZoom: 1.3, duration: 450 });
  }, [reveal]); // eslint-disable-line react-hooks/exhaustive-deps
  const direction = view.direction === 'right' ? 'right' : 'down';
  const nodes: Node<LabNodeData>[] = useMemo(() => !auto ? [] : model.entities.filter((e) => ids.includes(e.id)).map((e) => ({
    id: e.id, type: 'lab', position: moved[e.id] ?? auto[e.id] ?? { x: 0, y: 0 }, selected: selected === e.id,
    data: { label: e.label, type: model.entityTypes.find((x) => x.id === e.type)?.label ?? e.type, color: typeColor(model, e.type), dim: focus && !litNode.has(e.id) && e.id !== selected, lit: litNode.has(e.id) && e.id !== selected, direction },
  })), [auto, moved, model, ids, selected, focus, litNode, direction]);
  const edges: Edge[] = useMemo(() => {
    const shown = new Set(ids);
    return model.relations.filter((r) => shown.has(r.source) && shown.has(r.target) && !prefs.hidden.includes(r.type)).map((r) => {
      const rt = model.relationTypes.find((x) => x.id === r.type);
      const on = litRel.has(r.id), color = relColor(model, r.type);
      return {
        id: r.id, source: r.source, target: r.target, selected: selected === r.id,
        label: prefs.labels ? `${rt?.label ?? r.type}${r.sourceRelation ? ` (${r.sourceRelation})` : ''}${typeof r.props?.event === 'string' ? `: ${r.props.event}` : ''}` : undefined,
        style: { stroke: color, strokeWidth: on ? 2.2 : 1.4, opacity: focus && !on ? 0.1 : on ? 1 : 0.85, strokeDasharray: dashOf(model, r) },
        markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color },
        labelStyle: { fontSize: 10, fill: on ? color : '#8a8b85', fontWeight: on ? 600 : 400 }, labelBgStyle: { fill: 'var(--lab-canvas)' }, className: on ? 'lit' : undefined, zIndex: on ? 10 : 0,
        ...(on && !prefs.labels ? { label: rt?.label ?? r.type } : {}),
      };
    });
  }, [model, ids, prefs, litRel, focus, selected]);

  return (
    <div ref={box} className="lab-graph" style={{ height }}>
      <ReactFlow nodes={nodes} edges={edges} nodeTypes={NODE_TYPES} minZoom={ZOOM.min} maxZoom={ZOOM.max} defaultViewport={state.viewport}
        zoomOnScroll={false} zoomOnPinch panOnScroll={false} preventScrolling={false} zoomOnDoubleClick={false} proOptions={{ hideAttribution: true }}
        nodesConnectable={Boolean(onConnect)} elementsSelectable
        onNodeClick={(_, n) => onSelect(n.id)} onEdgeClick={(_, e) => onSelect(e.id)} onPaneClick={() => onSelect(null)}
        onNodeDragStop={(_, n) => { const next = { ...moved, [n.id]: n.position }; setMoved(next); onState({ ...state, positions: next }); }}
        onNodesChange={(changes) => { for (const c of changes) if (c.type === 'position' && c.position) setMoved((m) => ({ ...m, [c.id]: c.position! })); }}
        onMoveEnd={(_, viewport) => onState({ ...state, positions: moved, viewport })}
        onConnect={(c: Connection) => onConnect?.(c.source, c.target)}
        aria-label={view.label ?? t('Graph')}>
        {prefs.dots && <Background variant={BackgroundVariant.Dots} gap={16} size={1} color="#d6d6d0" />}
      </ReactFlow>
      {Object.keys(moved).length > 0 && <button type="button" className="btn btn-ghost btn-sm lab-relayout" onClick={() => { setMoved({}); onState({ ...state, positions: {} }); }}>{t('Arrange again')}</button>}
    </div>
  );
}

export interface GraphProps {
  model: LabModel; view: GraphView; prefs: GraphPrefs; lit: string[][]; selected: string | null; onSelect: (id: string | null) => void;
  state: GraphState; onState: (s: GraphState) => void; onConnect?: (source: string, target: string) => void; height?: number; reveal?: number;
}
export const LabGraph = (props: GraphProps) => <ReactFlowProvider><Graph {...props} /></ReactFlowProvider>;
