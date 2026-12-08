// Mermaid, Excalidraw and math blocks inside rendered Markdown. The HTML from the main
// process only carries the escaped source; drawing happens here. A drawing opens
// the Excalidraw canvas, a diagram opens its source beside a live picture, a math
// graph opens the plane editor, and any viewer can be dragged taller or shorter.
// The fence keeps that height.
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { t } from '../i18n';
import { mountDiagramJobs, type DiagramJob, type MermaidDrawer } from '../diagram-mount';
import { cachedMermaid, diagramCache, diagramKey } from '../diagram-cache';
import { isDiagramLang, readFenceHeight, type DiagramLang } from '../diagram-source';
import { mermaidTheme } from '../diagram-theme';
import { useModalLayer } from '../modal-layer';
import { IconCheck } from './Icons';
import { mathFormulas, mathHeight, mathSvg, readMath, showsFormulas } from '../../../scripts/lib/math/math.ts';

// Excalidraw is heavy: its chunk loads on the first drawing, not with the app. A
// failed load is not kept, so the next drawing tries again.
let ex: Promise<typeof import('./DrawingEditor')> | undefined;
const loadEditor = () => (ex ??= import('./DrawingEditor').catch((error) => { ex = undefined; throw error; }));
let mx: Promise<typeof import('./MathEditor')> | undefined;
const loadMathEditor = () => (mx ??= import('./MathEditor').catch((error) => { mx = undefined; throw error; }));

// Mermaid is imported on the first drawing that is not in the cache. The theme (diagram-theme.ts) is the colors
// where the diagram is drawn - a document has its own light or dark palette, apart from the app's - read once per
// mount, so every diagram of that mount uses the same one.
function mermaidDrawer(scope: Element): MermaidDrawer {
  const style = getComputedStyle(scope);
  const { key, config } = mermaidTheme((name) => style.getPropertyValue(name), document.documentElement.dataset.theme !== 'light', style.fontFamily);
  return cachedMermaid({
    render: async (id, source) => {
      const mermaid = (await import('mermaid')).default;
      mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', htmlLabels: false, ...config });
      return (await mermaid.render(id, source)).svg;
    },
  }, key);
}

const show = (host: HTMLElement, svg: string) => {
  host.innerHTML = svg;
  host.querySelectorAll('script').forEach((node) => node.remove());
};

export async function paintDiagram(host: HTMLElement, lang: DiagramLang, source: string) {
  if (lang === 'math') {
    await drawMath(host, source);
    return;
  }
  if (lang === 'excalidraw') {
    await drawExcalidraw(host, source);
    return;
  }
  show(host, await mermaidDrawer(host).render(`moki${Math.random().toString(36).slice(2, 10)}`, source));
}

// A math graph takes the whole width of its card and a height in proportion (mathHeight), drawn by the same code as
// the PDF (scripts/lib/math), and is drawn again when the card's width changes. Its lines use currentColor, so it
// follows the document's light or dark palette. Nothing to cache. A block that shows its formulas loads KaTeX (as
// MathML) and adds their height under the picture.
const mathWatch = new WeakMap<HTMLElement, { observer: ResizeObserver; source: string; width: number }>();
async function drawMath(host: HTMLElement, source: string) {
  const { graph } = readMath(source);
  if (!graph) throw new Error('invalid math block');
  const width = Math.round(host.clientWidth) || 640;
  const height = mathHeight(graph, width);
  let legend = '';
  if (showsFormulas(graph)) {
    const katex = (await import('katex')).default;
    legend = mathFormulas(graph, (latex) => katex.renderToString(latex, { throwOnError: false, output: 'mathml' }));
  }
  host.innerHTML = legend;
  const room = legend ? (host.firstElementChild as HTMLElement).offsetHeight : 0;
  host.style.height = `${height + room}px`;
  host.innerHTML = mathSvg(graph, { width, height }) + legend;
  const watch = mathWatch.get(host);
  if (watch) { watch.source = source; watch.width = width; return; }
  const next = { source, width, observer: new ResizeObserver(() => {
    const now = Math.round(host.clientWidth);
    if (!host.isConnected) { next.observer.disconnect(); mathWatch.delete(host); return; }
    if (now && Math.abs(now - next.width) > 1) void drawMath(host, next.source).catch(() => undefined);
  }) };
  mathWatch.set(host, next);
  next.observer.observe(host);
}

// The drawing does not depend on the app theme, so its key has none. The key is the
// whole source: an edited drawing is another key and is drawn again.
async function drawExcalidraw(host: HTMLElement, source: string) {
  const key = diagramKey('excalidraw', '', source);
  const hit = diagramCache.get(key);
  if (hit) {
    host.innerHTML = hit.svg;
    return;
  }
  await (await loadEditor()).exportDrawing(host, source);
  const svg = host.querySelector('svg');
  if (svg) diagramCache.set(key, { svg: svg.outerHTML });
}

// A Mermaid picture is smaller than the card and ships with its own max-width, so the
// card's max-width zoom never moves it. Size it from its own view box instead. A drawing
// is larger than the card, and the card's max-width already zooms that one.
function scaleMermaid(host: HTMLElement, zoom: number) {
  const card = host.dataset.diagram ? host : host.closest<HTMLElement>('[data-diagram]');
  if (!card || card.dataset.diagram !== 'mermaid') return;
  const picture = host.classList.contains('diagram-picture') ? host : card.querySelector('.diagram-picture');
  const svg = picture?.querySelector('svg');
  if (!(svg instanceof SVGSVGElement)) return;
  const box = svg.viewBox.baseVal;
  if (!box.width || !box.height) return;
  svg.style.maxWidth = 'none';
  svg.style.flexShrink = '0';
  svg.style.width = `${box.width * zoom}px`;
  svg.style.height = `${box.height * zoom}px`;
}

// The zoom range of a diagram card, for the +/- buttons and Ctrl + scroll alike.
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 3;
const clampZoom = (value: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 100) / 100));

// Ctrl + scroll over the card: one step in or out, through read and write. A passive
// listener cannot cancel the browser's own zoom, so this one is not passive.
function wheelZoom(host: HTMLElement, read: () => number, write: (zoom: number) => void): () => void {
  const onWheel = (event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const next = clampZoom(read() + (event.deltaY > 0 ? -0.15 : 0.15));
    if (next !== read()) write(next);
  };
  host.addEventListener('wheel', onWheel, { passive: false });
  return () => host.removeEventListener('wheel', onWheel);
}

// The formatted editor's card: Ctrl + scroll only (its bar has no zoom buttons).
export function bindDiagramZoom(host: HTMLElement): () => void {
  let zoom = 1;
  const apply = () => {
    host.style.setProperty('--diagram-zoom', String(zoom));
    scaleMermaid(host, zoom);
  };
  apply();
  const unbind = wheelZoom(host, () => zoom, (next) => { zoom = next; apply(); });
  const picture = host.querySelector('.diagram-picture') ?? host;
  const seen = new MutationObserver(() => apply());
  seen.observe(picture, { childList: true, subtree: true });
  return () => { seen.disconnect(); unbind(); };
}

export async function openDrawing(source: string, onSave: (body: string) => void) {
  const { DrawingEditor } = await loadEditor();
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const close = () => { root.unmount(); host.remove(); };
  root.render(<DrawingEditor source={source} onSave={(body) => { onSave(body); close(); }} onClose={close} />);
}

const clampHeight = (value: number) => Math.min(1200, Math.max(120, Math.round(value)));

function DiagramEditor({ source, onSave, onClose }: { source: string; onSave: (body: string) => void; onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  useModalLayer(host, onClose);
  const [text, setText] = useState(source);
  useEffect(() => {
    const box = preview.current;
    if (!box) return;
    let gone = false;
    const timer = window.setTimeout(() => {
      void paintDiagram(box, 'mermaid', text).catch(() => { if (!gone) failed(box); });
    }, 220);
    return () => { gone = true; window.clearTimeout(timer); };
  }, [text]);
  return (
    <div ref={host} className="drawing-editor" role="dialog" aria-modal="true" aria-label={t('Diagram')} tabIndex={-1}>
      <div className="drawing-editor-bar">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>{t('Cancel')}</button>
        <button type="button" className="btn btn-icon" onClick={() => onSave(text.replace(/\s+$/, ''))} title={t('Save diagram')} aria-label={t('Save diagram')}><IconCheck size={16} /></button>
      </div>
      <div className="diagram-editor-body">
        <textarea className="diagram-editor-source" aria-label={t('Diagram source')} value={text} spellCheck={false} data-dialog-focus onChange={(event) => setText(event.target.value)} />
        <div className="diagram-editor-preview" ref={preview} />
      </div>
    </div>
  );
}

export async function openMath(source: string, onSave: (body: string) => void) {
  const { MathEditor } = await loadMathEditor();
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const close = () => { root.unmount(); host.remove(); };
  root.render(<MathEditor source={source} onSave={(body) => { onSave(body); close(); }} onClose={close} />);
}

// What each kind of block is called on its card, and the editor its pencil opens.
export const DIAGRAM_KINDS: Record<DiagramLang, { kind: () => string; edit: () => string; open: (source: string, onSave: (body: string) => void) => Promise<void> }> = {
  mermaid: { kind: () => t('Diagram'), edit: () => t('Edit diagram'), open: (source, onSave) => openDiagram(source, onSave) },
  excalidraw: { kind: () => t('Drawing'), edit: () => t('Edit drawing'), open: (source, onSave) => openDrawing(source, onSave) },
  math: { kind: () => t('Graph'), edit: () => t('Edit graph'), open: (source, onSave) => openMath(source, onSave) },
};

export async function openDiagram(source: string, onSave: (body: string) => void) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const close = () => { root.unmount(); host.remove(); };
  root.render(<DiagramEditor source={source} onSave={(body) => { onSave(body); close(); }} onClose={close} />);
}

// The bottom edge of a card. The new height is reported when the drag ends.
function resizeHandle(picture: HTMLElement, current: number, onCommit?: (height: number) => void) {
  const handle = document.createElement('div');
  handle.className = 'diagram-resize';
  handle.setAttribute('role', 'separator');
  handle.setAttribute('aria-orientation', 'horizontal');
  handle.tabIndex = 0;
  handle.title = t('Drag to change the height');
  handle.setAttribute('aria-label', t('Drag to change the height'));
  let height = current;
  const apply = (next: number) => {
    height = clampHeight(next);
    picture.style.setProperty('--diagram-h', `${height}px`);
    handle.setAttribute('aria-valuenow', String(height));
  };
  apply(current);
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const startY = event.clientY;
    const start = height;
    const move = (pointer: PointerEvent) => apply(start + pointer.clientY - startY);
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      onCommit?.(height);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
  });
  handle.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    event.stopPropagation();
    apply(height + (event.key === 'ArrowDown' ? 24 : -24));
    onCommit?.(height);
  });
  return handle;
}

// The same zoom as a PDF: the picture starts fitted to the card, then grows or shrinks inside it, with the
// buttons or Ctrl + scroll over the picture (as in the formatted editor).
function zoomControl(picture: HTMLElement) {
  let zoom = 1;
  const bar = document.createElement('div');
  bar.className = 'pdf-zoom';
  const out = document.createElement('button');
  const label = document.createElement('span');
  const inn = document.createElement('button');
  out.type = 'button';
  inn.type = 'button';
  out.className = 'icon-btn';
  inn.className = 'icon-btn';
  out.textContent = '−';
  inn.textContent = '+';
  label.className = 'small';
  out.title = t('Zoom out');
  inn.title = t('Zoom in');
  out.setAttribute('aria-label', t('Zoom out'));
  inn.setAttribute('aria-label', t('Zoom in'));
  const apply = () => {
    picture.style.setProperty('--diagram-zoom', String(zoom));
    scaleMermaid(picture, zoom);
    label.textContent = `${Math.round(zoom * 100)}%`;
    out.disabled = zoom <= ZOOM_MIN;
    inn.disabled = zoom >= ZOOM_MAX;
  };
  const step = (by: number) => (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    zoom = clampZoom(zoom + by);
    apply();
  };
  wheelZoom(picture, () => zoom, (next) => { zoom = next; apply(); });
  picture.title = t('Hold Ctrl and scroll to zoom');
  out.addEventListener('click', step(-0.25));
  inn.addEventListener('click', step(0.25));
  bar.append(out, label, inn);
  apply();
  return bar;
}

export function failed(host: HTMLElement) {
  const note = document.createElement('p');
  note.className = 'muted small';
  note.textContent = t('This diagram could not be drawn.');
  host.replaceChildren(note);
}

// Turns each diagram block into a picture. `onSave` writes an edited drawing back.
// The order lives in mountDiagramJobs: the card replaces the source before Mermaid loads.
export async function mountDiagrams(root: HTMLElement, onSave?: (index: number, lang: DiagramLang, body: string, height?: number) => void) {
  const blocks = [...root.querySelectorAll<HTMLElement>('pre.diagram, div.diagram')];
  const jobs: (DiagramJob & { block: HTMLElement })[] = [];
  blocks.forEach((block, index) => {
    const lang = block.dataset.diagram;
    if (!isDiagramLang(lang)) return;
    jobs.push({ index, lang, source: block.dataset.source ?? block.querySelector('code')?.textContent ?? '', block });
  });
  if (!jobs.length) return;
  await mountDiagramJobs(jobs, {
    card: (job) => {
      const frame = document.createElement('div');
      frame.className = 'diagram';
      frame.dataset.diagram = job.lang;
      frame.dataset.source = job.source;
      frame.contentEditable = 'false';
      const picture = document.createElement('div');
      picture.className = 'diagram-picture';
      const bar = document.createElement('div');
      bar.className = 'diagram-bar';
      bar.addEventListener('mousedown', (event) => event.stopPropagation());
      const kind = document.createElement('span');
      kind.className = 'diagram-kind';
      kind.textContent = DIAGRAM_KINDS[job.lang].kind();
      const actions = document.createElement('span');
      actions.className = 'diagram-actions';
      actions.append(zoomControl(picture));
      bar.append(kind, actions);
      frame.append(bar, picture);
      // A math graph has no height of its own: it follows the width (drawMath).
      const stored = job.lang === 'math' ? null : readFenceHeight(`height=${job.block.dataset.height ?? ''}`);
      if (stored) frame.dataset.height = String(stored);
      if (job.lang !== 'math') frame.append(resizeHandle(picture, stored ?? 240, onSave ? (height) => {
        frame.dataset.height = String(height);
        onSave(job.index, job.lang, frame.dataset.source ?? job.source, height);
      } : undefined));
      if (onSave) {
        const { edit, open } = DIAGRAM_KINDS[job.lang];
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'icon-btn diagram-edit';
        button.title = edit();
        button.setAttribute('aria-label', edit());
        button.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/></svg>';
        button.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          void open(frame.dataset.source ?? '', (body) => {
            frame.dataset.source = body;
            onSave(job.index, job.lang, body);
            void paintDiagram(picture, job.lang, body).catch(() => failed(picture));
          }).catch(() => failed(picture));
        });
        actions.append(button);
      }
      job.block.replaceWith(frame);
      return picture;
    },
    draw: (picture, source, lang) => paintDiagram(picture, lang, source),
    loadMermaid: async () => mermaidDrawer(root),
    show,
    fail: failed,
  });
}
