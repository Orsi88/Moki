import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { CodeView } from './CodeView';
import { api, type FileContent, type OpenWithApps } from '../api';
import { t } from '../i18n';
import { IconChat, IconCheck, IconChevron, IconCode, IconCopy, IconEdit, IconExternal, IconEye, IconMore, IconRefresh, IconTag } from './Icons';
import { FileIcon } from '../icons';
import { PdfDoc } from './PdfDoc';
import { HtmlPreview } from './HtmlPreview';
const SlidesView = lazy(() => import('./SlidesView').then((mod) => ({ default: mod.SlidesView })));
import { DiagramView } from './DiagramView';
const DrawingFile = lazy(() => import('./DrawingEditor').then((mod) => ({ default: mod.DrawingFile })));
import { OfficeEditor } from './OfficeEditor';
import { LegacyOffice } from './LegacyOffice';
import { MarkdownBody } from './MarkdownBody';
import { MarkdownComments } from './MarkdownComments';
import { readComments } from '../md-comments';
import { recall, remember } from '../prefs';
import { LazyTipTap } from './LazyTipTap';
import { CommentedEditor } from './CommentedEditor';
import { Notice } from './Notice';
import { useAnchorJump, type LinkResolver } from './useInternalLinks';
import { useZoomKeys } from './docZoom';
import type { LinkJump } from '../internal-links';
import '../internal-links.css';

// A .md file: the formatted editor ('edit', comments beside it) is where it is edited and commented, whatever the
// file holds (what it cannot draw is kept as written: md-raw.ts); its Markdown source ('source') is edited as text too;
// the reading view ('preview', comments too) reads it. A file too large for the formatted editor (`large`) opens in
// its source, still editable. Any other file is shown ('preview').
export type DocMode = 'preview' | 'edit' | 'source';

interface Props {
  onConverted?: (path: string, created: boolean) => void;
  content: FileContent;
  project?: string; // lets the preview of unsaved edits show the file's relative images
  mode: DocMode;
  initialScrollTop?: number;
  onScroll?: (scrollTop: number) => void;
  draft: string;
  dirty: boolean;
  saving: boolean;
  onDraft: (text: string) => void;
  onMode: (mode: DocMode) => void;
  large?: boolean; // a .md file too large for the formatted editor: edited in its source
  onQuiet?: () => void; // the note about a large file is closed (`large` notice not shown again in this tab)
  quiet?: boolean;
  autosave?: boolean; // the file saves on its own: the bar shows the state instead of Save
  savedAt?: number;
  conflict?: boolean; // the file changed outside Moki while this tab had edits
  onTakeTheirs?: () => void;
  onKeepMine?: () => void;
  onSave: () => void;
  onOpenExternal: () => void;
  onReload: () => void;
  onLink: (href: string) => void;
  resolveLink?: (from: string, href: string) => ReturnType<LinkResolver>;
  jump?: LinkJump;
  onMissingAnchor?: () => void;
  onPdfSaved?: (path: string) => void; // a PDF change was saved, to this file (the same one, or its -edited copy)
  onCommit?: (text: string) => void; // a .md file's new text, saved at once (its comments: MarkdownComments)
  tags?: ReactNode;
  // "Open with": the programs the system offers, and the one kept in Moki for this type (null = the system's default).
  openWith?: { kept: { id: string; name: string } | null; apps: () => Promise<OpenWithApps | null>; open: (app: OpenWithApps['apps'][number] | null, keep: boolean) => void; reset: () => void };
}

// Excel, Word and PDF files get "Open with" (OPEN_WITH_TYPES in desktop/fs-guard.ts).
const OPEN_WITH = /\.(xlsx|xls|docx|doc|pdf)$/i;

const colName = (i: number): string => (i >= 26 ? colName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

type Sheet = Extract<FileContent, { kind: 'xlsx' }>['sheets'][number];

// Read-only grid of a spreadsheet, sheets as tabs at the bottom like Excel/LibreOffice.
function SheetView({ sheets }: { sheets: Sheet[] }) {
  const [current, setCurrent] = useState(Math.max(0, sheets.findIndex((s) => !s.hidden)));
  const [closed, setClosed] = useState(false);
  const sheet = sheets[current];
  const rows = sheet?.rows ?? [];
  // A merged area is drawn as its first cell spanning the area; the cells it covers are not drawn.
  const spans = new Map<string, { rowSpan: number; colSpan: number }>();
  const covered = new Set<string>();
  for (const [r1, c1, r2, c2] of sheet?.merges ?? []) {
    spans.set(`${r1}:${c1}`, { rowSpan: r2 - r1 + 1, colSpan: c2 - c1 + 1 });
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (r !== r1 || c !== c1) covered.add(`${r}:${c}`);
  }
  const used = Math.max(rows.reduce((n, r) => Math.max(n, r.length), 0), ...(sheet?.merges ?? []).map((m) => m[3] + 1));
  // Hidden rows and columns are shown dimmed, so their content can be checked without mistaking it for what users see.
  const hiddenRows = new Set(sheet?.hiddenRows);
  const hiddenCols = new Set(sheet?.hiddenCols);
  const widths = Array.from({ length: used }, (_, c) => sheet?.widths[c] ?? 64);
  // Like a spreadsheet, empty columns go on to the right (text can spill into them).
  while (used && widths.reduce((a, b) => a + b, 0) < 1200) widths.push(64);
  const cols = widths.length;
  const notes = [
    sheet?.truncated && t('only the first {n} rows and 200 columns are shown', { n: rows.length }),
    sheet?.hidden && t('this sheet is hidden in the spreadsheet program'),
    sheet?.drawing && t('it has images or charts, not shown here'),
  ].filter(Boolean);
  return (
    <div className="sheet">
      {!closed && (
        <Notice title={t('Values preview of a spreadsheet')} onClose={() => setClosed(true)}>
          {notes.length ? `${notes.join('; ').replace(/^./, (c) => c.toUpperCase())}. ` : ''}{t('Formatting is not shown here; open it in your spreadsheet program to edit it.')}
        </Notice>
      )}
      <div className="sheet-grid">
        {cols === 0 ? <p className="muted sheet-empty">{t('This sheet is empty.')}</p> : (
          <table style={{ width: 44 + widths.reduce((a, b) => a + b, 0) }}>
            <colgroup><col style={{ width: 44 }} />{widths.map((w, c) => <col key={c} style={{ width: w }} />)}</colgroup>
            <thead><tr><th />{Array.from({ length: cols }, (_, c) => (
              <th key={c} className={hiddenCols.has(c) ? 'hidden-rc' : undefined} title={hiddenCols.has(c) ? t('Hidden column') : undefined}>{colName(c)}</th>
            ))}</tr></thead>
            <tbody>
              {rows.map((r, n) => (
                <tr key={n}>
                  <th className={hiddenRows.has(n) ? 'hidden-rc' : undefined} title={hiddenRows.has(n) ? t('Hidden row') : undefined}>{n + 1}</th>
                  {Array.from({ length: cols }, (_, c) => {
                    if (covered.has(`${n}:${c}`)) return null;
                    const v = r[c] ?? '';
                    const a = sheet?.align[`${n}:${c}`];
                    const span = spans.get(`${n}:${c}`);
                    // Like Excel, left-aligned text spills over the empty cells on its right instead of being cut.
                    // ponytail: text width estimated at 7px per character; measure with canvas if it misjudges.
                    let spill = 1;
                    if (typeof v === 'string' && v && !span && !a?.wrap && (a?.h ?? 'left') === 'left' && !v.includes('\n')) {
                      for (let w = widths[c]; w < v.length * 7 + 8 && c + spill < cols && !r[c + spill]
                        && !covered.has(`${n}:${c + spill}`) && !spans.has(`${n}:${c + spill}`); spill++) w += widths[c + spill];
                      for (let k = 1; k < spill; k++) covered.add(`${n}:${c + k}`);
                    }
                    const props = {
                      ...span, ...(spill > 1 ? { colSpan: spill } : {}),
                      className: [typeof v === 'object' && 'num', (hiddenRows.has(n) || hiddenCols.has(c)) && 'hidden-rc'].filter(Boolean).join(' ') || undefined,
                      style: a && { textAlign: a.h as CSSProperties['textAlign'], verticalAlign: a.v, whiteSpace: a.wrap ? 'pre-wrap' as const : undefined },
                    };
                    return typeof v === 'object' ? <td key={c} {...props}>{v.n}</td> : <td key={c} title={v || undefined} {...props}>{v}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="sheet-tabs" role="tablist">
        {sheets.map((s, i) => (
          <button type="button" key={s.name} role="tab" aria-selected={i === current} className={`${i === current ? 'active' : ''}${s.hidden ? ' hidden-sheet' : ''}`}
            title={s.hidden ? t('Hidden sheet') : undefined} onClick={() => setCurrent(i)}>{s.name}</button>
        ))}
      </div>
    </div>
  );
}

// Chromium's own PDF viewer (pages, zoom, search, print), in a frame with no access to the app, from the file's URL.
function PdfView({ url, title }: { url: string; title: string }) {
  return <iframe className="pdf-view" src={url} title={title} />;
}

// An image from its moki-file:// URL: the file is read by the page, never copied into it.
function ImageView({ url, alt }: { url: string; alt: string }) {
  return <div className="image-view"><img src={url} alt={alt} /></div>;
}

const formatSize = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);

const clock = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

export function DocView({ content, project, mode, initialScrollTop = 0, onScroll, draft, dirty, saving, onDraft, onMode, large = false, quiet = false, autosave = false, savedAt, conflict = false, onTakeTheirs, onKeepMine, onQuiet, onSave, onOpenExternal, onReload, onLink, resolveLink, jump, onMissingAnchor, onPdfSaved, onCommit, openWith, tags, onConverted }: Props) {
  const resolveCurrent = useCallback((href: string) => resolveLink?.(content.path, href) ?? null, [resolveLink, content.path]);
  const [htmlToolbar, setHtmlToolbar] = useState<HTMLDivElement | null>(null);
  const nativeOffice = Boolean(project && ((content.kind === 'docx' && content.document) || (content.kind === 'xlsx' && content.workbook)));
  const [officeStatus, setOfficeStatus] = useState({ busy: false, dirty: false, comments: 0 });
  const [officeComments, setOfficeComments] = useState(() => recall('qa-office-comments') === 'open');
  const [officeZoom, setOfficeZoom] = useState(100);
  const toggleOfficeComments = (open: boolean) => { setOfficeComments(open); remember('qa-office-comments', open ? 'open' : 'closed'); };
  const editable = (content.kind === 'markdown' || content.kind === 'text') && content.editable;
  const crumbs = content.path.split('/');
  const savedHtml = content.kind === 'markdown' ? content.html : '';
  const [html, setHtml] = useState(savedHtml);
  const [menu, setMenu] = useState<(OpenWithApps & { right: number; top: number }) | null>(null);
  const [keep, setKeep] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  // Zoom of Markdown documents (reading, editor and source), one for all of them, remembered: − % + on the bar,
  // Ctrl + wheel, Ctrl + = / − / 0 over the document.
  const [mdZoom, setMdZoomState] = useState(() => Math.min(2.5, Math.max(0.5, Number(recall('qa-md-zoom')) || 1)));
  const setMdZoom = (z: number) => { const next = Math.round(Math.min(2.5, Math.max(0.5, z)) * 100) / 100; setMdZoomState(next); remember('qa-md-zoom', String(next)); };
  useZoomKeys(body, { zoomIn: () => setMdZoom(mdZoom + 0.1), zoomOut: () => setMdZoom(mdZoom - 0.1), reset: () => setMdZoom(1) }, content.kind === 'markdown');
  const scrollCallback = useRef(onScroll);
  scrollCallback.current = onScroll;
  const sourceMode = mode === 'source';
  // Where a .md file is edited: the formatted editor, or the source of a file too large for it.
  const home: DocMode = content.kind === 'markdown' && content.editable ? (large ? 'source' : 'edit') : 'preview';
  // A Word or spreadsheet preview note closed by the reader stays closed for this file while it is open.
  const [noteClosed, setNoteClosed] = useState(false);
  useEffect(() => { setNoteClosed(false); }, [content.path]);
  const [copied, setCopied] = useState(false);
  // Pictures an older version pasted inside the text (data: URIs): offered to be moved to files (extractDocImages).
  const embedded = content.kind === 'markdown' && content.editable ? (content.text.match(/!\[[^\]]*\]\(data:image\//g) ?? []).length : 0;
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState('');
  useEffect(() => { setExtractError(''); }, [content.path]);
  const [drawingEdit, setDrawingEdit] = useState(false);
  useEffect(() => { setTagsOpen(false); setDrawingEdit(false); }, [content.path]);
  useLayoutEffect(() => {
    const host = body.current;
    if (!host || !scrollCallback.current) return;
    // Editors/PDF pages can arrive after the tab mounts. Wait for their layout, and
    // stop restoring as soon as the reader starts interacting with the document.
    const selector = mode === 'source' || content.kind === 'text' && content.editable
      ? 'textarea.editor' : content.kind === 'xlsx' ? '.sheet-grid' : content.kind === 'pdf' ? '.pdf-scroll' : '';
    const scroller = (): HTMLElement | null => selector ? host.querySelector<HTMLElement>(selector) : host;
    let restoring = true;
    let frame = 0;
    let observed: Element | null = null;
    const capture = () => {
      const target = scroller();
      if (!restoring && target) scrollCallback.current?.(target.scrollTop);
    };
    const restore = () => {
      const target = scroller();
      if (!target || !restoring) return;
      target.scrollTop = initialScrollTop;
      if (Math.abs(target.scrollTop - initialScrollTop) < 1) restoring = false;
      const child = target.firstElementChild;
      if (child !== observed) {
        if (observed) size.unobserve(observed);
        observed = child;
        if (child) size.observe(child);
      }
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(restore); };
    const interact = () => { restoring = false; };
    const size = new ResizeObserver(schedule);
    size.observe(host);
    const mutations = new MutationObserver(schedule);
    mutations.observe(host, { childList: true, subtree: true });
    const scroll = (event: Event) => { if (event.target === scroller()) capture(); };
    host.addEventListener('scroll', scroll, true);
    host.addEventListener('load', schedule, true);
    host.addEventListener('wheel', interact, { passive: true });
    host.addEventListener('pointerdown', interact);
    host.addEventListener('keydown', interact);
    restore();
    return () => {
      capture();
      cancelAnimationFrame(frame);
      size.disconnect();
      mutations.disconnect();
      host.removeEventListener('scroll', scroll, true);
      host.removeEventListener('load', schedule, true);
      host.removeEventListener('wheel', interact);
      host.removeEventListener('pointerdown', interact);
      host.removeEventListener('keydown', interact);
    };
  }, [content.path, mode]); // scroll updates must never pull the reader back to the saved position
  // The comment column of a .md file, opened or closed from the bar (remembered), as for a PDF.
  const [commentsOff, setCommentsOffState] = useState(() => recall('qa-md-comments') === 'closed');
  const setCommentsOff = (off: boolean) => { setCommentsOffState(off); remember('qa-md-comments', off ? 'closed' : 'open'); };
  useEffect(() => { if (jump?.anchor.kind === 'comment') setCommentsOff(false); }, [jump]);
  useAnchorJump(body, jump, content.kind === 'markdown' && mode === 'preview', onMissingAnchor);
  // The reading view and the formatted editor show the comments; the Markdown source does not (no count read there on every change).
  const canComment = Boolean(onCommit);
  const withComments = !sourceMode;
  const commentCount = useMemo(() => (content.kind === 'markdown' && canComment && withComments ? readComments(draft).comments.length : 0), [content.kind, canComment, withComments, draft]);
  const renewPdf = useCallback(() => (project
    ? api.readFile(project, content.path).then((c) => { if (c.kind !== 'pdf') throw new Error(content.path); return c.url; })
    : Promise.reject(new Error(content.path))), [project, content.path]);
  const kept = openWith?.kept ?? null;
  const ext = content.path.slice(content.path.lastIndexOf('.')).toLowerCase();
  const openTitle = kept ? t('Open with {tool}', { tool: kept.name }) : t('Open with the default program');

  const showOpenWith = (e: MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    void openWith?.apps().then((list) => { if (list) { setKeep(false); setMenu({ ...list, right: window.innerWidth - r.right, top: r.bottom + 4 }); } });
  };
  const choose = (app: OpenWithApps['apps'][number] | null) => { setMenu(null); openWith?.open(app, keep); };

  // The formatted view follows the text on screen, including edits not saved yet.
  useEffect(() => {
    if (content.kind !== 'markdown' || mode !== 'preview') return;
    if (draft === content.text) { setHtml(content.html); return; }
    let cancel = false;
    api.renderMarkdown(draft, project, content.path).then((next) => { if (!cancel) setHtml(next); }).catch(() => { if (!cancel) setHtml(content.html); });
    return () => { cancel = true; };
  }, [content, draft, mode, project]);

  // Links inside rendered Markdown never navigate the window.
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const a = (e.target as HTMLElement).closest('a');
    if (!a) return;
    e.preventDefault();
    const href = a.getAttribute('href') ?? '';
    if (href) onLink(href);
  };

  return (
    <div className="doc">
      <div className="doc-bar">
        <div className="crumbs" title={content.path}>
          {!nativeOffice && (tagsOpen ? crumbs : crumbs.slice(-1)).map((c, i) => <span key={`${c}-${i}`} className={i === (tagsOpen ? crumbs.length : 1) - 1 ? 'crumb-last' : ''}>{c}</span>)}
        </div>
        <div className="doc-actions">
          {nativeOffice && <><button type="button" className="icon-btn office-zoom" title={t('Reset zoom')} aria-label={t('Reset zoom')} onClick={() => setOfficeZoom(100)}>{officeZoom}%</button><button type="button" className={`btn btn-ghost btn-sm pdf-rail-toggle${officeComments ? ' on' : ''}`} aria-pressed={officeComments} title={officeComments ? t(content.kind === 'xlsx' ? 'Hide the comments: the cells get the room' : 'Hide the comments: the text gets the room') : t(content.kind === 'xlsx' ? 'Show the comments beside the cells' : 'Show the comments beside the text')} aria-label={`${t('Comments')} (${officeStatus.comments})`} onClick={() => toggleOfficeComments(!officeComments)}><IconChat size={14} />{officeStatus.comments > 0 && <span className="pdf-rail-count">{officeStatus.comments}</span>}</button></>}
          {content.kind === 'markdown' && content.editable && <button type="button" className={`icon-btn${mode === 'preview' ? ' on' : ''}`} title={t('Reading view')} aria-label={t('Reading view')} aria-pressed={mode === 'preview'} onClick={() => onMode(mode === 'preview' ? home : 'preview')}><IconEye size={16} /></button>}
          {content.kind === 'drawing' && <button type="button" className={`icon-btn${drawingEdit ? ' on' : ''}`} title={drawingEdit ? t('Hide the drawing tools') : t('Edit drawing')} aria-label={drawingEdit ? t('Hide the drawing tools') : t('Edit drawing')} aria-pressed={drawingEdit} onClick={() => setDrawingEdit((on) => !on)}><IconEdit size={16} /></button>}
          {tags && <button type="button" className={`icon-btn${tagsOpen ? ' on' : ''}`} title={t('Tags')} aria-label={t('Tags')} aria-expanded={tagsOpen} onClick={() => setTagsOpen((v) => !v)}><IconTag size={16} /></button>}
          {nativeOffice && <span role="status" className="doc-saved muted small">{officeStatus.busy || officeStatus.dirty ? t('Saving…') : t('Saved')}</span>}
          {content.kind === 'markdown' && (
            <span className="doc-zoom" role="group" aria-label={t('Zoom')}>
              <button type="button" className="icon-btn" title={t('Zoom out')} aria-label={t('Zoom out')} disabled={mdZoom <= 0.5} onClick={() => setMdZoom(mdZoom - 0.1)}>−</button>
              <button type="button" className="doc-zoom-value small" title={t('Back to 100%')} aria-label={t('Back to 100%')} onClick={() => setMdZoom(1)}>{Math.round(mdZoom * 100)}%</button>
              <button type="button" className="icon-btn" title={t('Zoom in')} aria-label={t('Zoom in')} disabled={mdZoom >= 2.5} onClick={() => setMdZoom(mdZoom + 0.1)}>+</button>
            </span>
          )}
          {content.kind === 'markdown' && <button type="button" className={`icon-btn${sourceMode ? ' on' : ''}`}
            title={sourceMode ? t('Back to the document (Ctrl+E)') : t('Markdown source (Ctrl+E)')} aria-label={t('Markdown source')} aria-pressed={sourceMode}
            onClick={() => onMode(sourceMode ? (home === 'source' ? 'preview' : home) : 'source')}><IconCode size={16} /></button>}
          {content.kind === 'markdown' && sourceMode && (
            // An icon like the bar's others (same size); a check for a moment once copied.
            <button type="button" className="icon-btn" title={copied ? t('Copied') : t('Copy all')} aria-label={copied ? t('Copied') : t('Copy all')}
              onClick={() => { api.copyText(draft).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => setCopied(false)); }}>
              {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
            </button>
          )}
          {commentCount > 0 && withComments && (
            <button type="button" className={`btn btn-ghost btn-sm pdf-rail-toggle${commentsOff ? '' : ' on'}`} aria-pressed={!commentsOff}
              title={commentsOff ? t('Show the comments beside the text') : t('Hide the comments: the text gets the room')} aria-label={`${t('Comments')} (${commentCount})`}
              onClick={() => setCommentsOff(!commentsOff)}><IconChat size={14} /><span className="pdf-rail-count">{commentCount}</span></button>
          )}
          {editable && autosave && !conflict && (dirty || saving || savedAt) && (
            <span className="doc-saved muted small" role="status">{dirty || saving ? t('Saving…') : t('Saved at {time}', { time: clock(savedAt ?? Date.now()) })}</span>
          )}
          {editable && !autosave && (dirty || saving) && (
            <button type="button" className="btn btn-sm" onClick={onSave} disabled={saving}>{saving ? t('Saving…') : t('Save')}</button>
          )}
          {content.kind === 'html' && <div ref={setHtmlToolbar} className="html-toolbar-slot" />}
          {content.kind !== 'html' && <button type="button" className="icon-btn" onClick={onReload} title={t('Reload this file')} aria-label={t('Reload this file')}><IconRefresh size={16} /></button>}
          {content.kind !== 'html' && <button type="button" className="icon-btn" onClick={onOpenExternal} title={openTitle}><IconExternal size={17} /></button>}
          {openWith && OPEN_WITH.test(content.path) && (
            <button type="button" className="icon-btn" onClick={showOpenWith} title={t('Open with…')} aria-label={t('Open with…')} aria-haspopup="menu"><IconMore size={17} /></button>
          )}
          {tags && <button type="button" className={`icon-btn doc-details${tagsOpen ? ' open' : ''}`} title={tagsOpen ? t('Hide file details') : t('Show file details')} aria-label={tagsOpen ? t('Hide file details') : t('Show file details')} aria-expanded={tagsOpen} onClick={() => setTagsOpen((v) => !v)}><IconChevron size={15} /></button>}
        </div>
      </div>
      {tags && tagsOpen && <div className="file-tags-bar"><span className="label">{t('Tags')}</span>{tags}</div>}
      {conflict && (
        <Notice tone="warn" className="doc-conflict" title={t('Changed outside Moki')}
          actions={<>
            <button type="button" className="btn btn-sm" onClick={onTakeTheirs}>{t('See the new version')}</button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={onKeepMine}>{t('Keep mine')}</button>
          </>}>
          {t('The AI or another program changed this file while you were editing it. Nothing was overwritten.')}
        </Notice>
      )}
      {embedded > 0 && project && (
        <Notice className="doc-why" title={t('{n} pictures stored inside this document', { n: embedded })} actions={
          <button type="button" className="btn btn-sm" disabled={dirty || saving || extracting} onClick={() => {
            setExtracting(true); setExtractError('');
            api.extractDocImages(project, content.path).then(() => onReload(), (e: unknown) => setExtractError(e instanceof Error ? e.message : String(e))).finally(() => setExtracting(false));
          }}>{t('Move them to files')}</button>}>
          {extractError || t('They make the file heavy and slow to open. Moved to images/ beside it, they stay in the same place in the document.')}
        </Notice>
      )}
      {content.kind === 'markdown' && content.editable && large && !quiet && mode === 'source' && (
        <Notice className="doc-why" title={t('Large file, opened as text')} onClose={onQuiet}>
          {t('It stays fast this way, and everything can be edited here. The reading view shows it formatted.')}
        </Notice>
      )}

      <div ref={body} className={`doc-body${content.kind === 'markdown' && mdZoom !== 1 ? ' md-zoomed' : ''}`} style={content.kind === 'markdown' ? { '--md-zoom': mdZoom } as CSSProperties : undefined}>
        {content.kind === 'markdown' && mode === 'source' && (
          <textarea className="editor md-source" readOnly={!content.editable} spellCheck={false} value={draft} aria-label={t('Markdown source')}
            onChange={content.editable ? (e) => onDraft(e.target.value) : undefined} />
        )}
        {content.kind === 'markdown' && mode === 'preview' && (
          // HTML comes from the main process renderer, which escapes all markup from the file.
          onCommit && content.editable
            ? <MarkdownComments path={content.path} html={html} text={draft} onCommit={onCommit} onClick={onClick} resolveLink={resolveCurrent} hidden={commentsOff} onShow={() => setCommentsOff(false)} saving={saving} />
            : <MarkdownBody className="markdown" html={html} text={draft} onChange={content.editable && onCommit ? onCommit : undefined} onClick={onClick} resolveLink={resolveCurrent} />
        )}
        {content.kind === 'markdown' && mode === 'edit' && content.editable && (onCommit
          ? <CommentedEditor key={content.path} text={draft} path={content.path} project={project} onChange={onDraft} onCommit={onCommit} onLink={onLink} hidden={commentsOff} onShow={() => setCommentsOff(false)} saving={saving} />
          : <LazyTipTap key={content.path} text={draft} path={content.path} project={project} onChange={onDraft} onLink={onLink} />)}
        {content.kind === 'text' && (content.editable
          ? <textarea className="editor" spellCheck value={draft} onChange={(e) => onDraft(e.target.value)} />
          : <pre className="plain">{content.text}</pre>)}
        {content.kind === 'json' && <pre className="plain code-view">{content.text}</pre>}
        {content.kind === 'code' && <CodeView project={project} path={content.path} text={content.text} language={content.language} />}
        {project && ((content.kind === 'docx' && content.document) || (content.kind === 'xlsx' && content.workbook)) && <OfficeEditor key={content.path} content={content} project={project} onReload={onReload} commentsOn={officeComments} onShowComments={() => toggleOfficeComments(true)} zoom={officeZoom} onZoom={setOfficeZoom} onStatus={setOfficeStatus} />}
        {content.kind === 'docx' && !(project && content.document) && (
          <>
            {!noteClosed && (
              <Notice title={t('Text preview of a Word document')} onClose={() => setNoteClosed(true)}
                actions={<button type="button" className="btn btn-sm" onClick={onOpenExternal}>{openTitle}</button>}>
                {t('Images and formatting are not shown here.')}
              </Notice>
            )}
            <div className="markdown" onClick={onClick} dangerouslySetInnerHTML={{ __html: content.html }} />
          </>
        )}
        {content.kind === 'xlsx' && !(project && content.workbook) && <SheetView key={content.path} sheets={content.sheets} />}
        {content.kind === 'pdf' && (project && onPdfSaved
          ? <PdfDoc key={content.path} project={project} path={content.path} url={content.url} renew={renewPdf} native={<PdfView url={content.url} title={content.path} />} onSaved={onPdfSaved} jump={jump} onMissingAnchor={onMissingAnchor} />
          : <PdfView url={content.url} title={content.path} />)}
        {content.kind === 'html' && <HtmlPreview key={content.path} project={project} toolbar={htmlToolbar} url={content.url} text={content.text} title={content.path} onExternal={onOpenExternal} />}
        {content.kind === 'diagram' && <DiagramView key={content.path} project={project} path={content.path} source={content.text} kind={content.diagram} onReload={onReload} onExternal={onOpenExternal} />}
        {content.kind === 'drawing' && <Suspense fallback={<p role="status" className="diagram-notice">{t('Drawing diagram…')}</p>}><DrawingFile key={content.path} source={content.text} editing={drawingEdit} onSave={(text) => { if (project) return api.saveDrawing(project, content.path, text).then(() => undefined); }} /></Suspense>}
        {content.kind === 'image' && <ImageView url={content.url} alt={content.path} />}
        {content.kind === 'slides' && <Suspense fallback={<div className="slides-view slides-message muted" role="status">{t('Opening the presentation…')}</div>}><SlidesView key={content.path} url={content.url} title={content.path} project={project} onOpenExternal={onOpenExternal} /></Suspense>}
        {content.kind === 'video' && <div className="image-view video-view"><video src={content.url} controls preload="metadata" aria-label={content.path} /></div>}
        {content.kind === 'binary' && (
          <div className="binary-view">
            <FileIcon name={content.path} size={40} />
            <strong>{crumbs[crumbs.length - 1]}</strong>
            <span className="muted small">{formatSize(content.size)}{content.reason ? ` · ${content.reason}` : ''}</span>
            {content.legacy && project && onConverted && <LegacyOffice project={project} path={content.path} onConverted={onConverted} />}
            {/\.md$/i.test(content.path) && project && (
              // Too large to open: usually pictures an older version pasted inside the text. Moved to files, it opens.
              <button type="button" className="btn" disabled={extracting} onClick={() => {
                setExtracting(true); setExtractError('');
                api.extractDocImages(project, content.path).then(({ extracted }) => { if (extracted) onReload(); else setExtractError(t('No pictures inside this document.')); }, (e: unknown) => setExtractError(e instanceof Error ? e.message : String(e))).finally(() => setExtracting(false));
              }}>{t('Move its pictures to files')}</button>
            )}
            {extractError && content.kind === 'binary' && <span className="muted small">{extractError}</span>}
            {content.openable
              ? <button type="button" className="btn" onClick={onOpenExternal}><IconExternal size={16} /> {openTitle}</button>
              : <span className="muted small">{t('This type of file is not opened from Moki.')}</span>}
          </div>
        )}
      </div>

      {menu && (
        <div className="menu-backdrop" onMouseDown={() => setMenu(null)}>
          <ul className="term-menu" role="menu" style={{ right: menu.right, top: menu.top }} onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape') setMenu(null); }}>
            {menu.apps.map((app, i) => (
              <li key={app.id}>
                <button type="button" role="menuitem" autoFocus={i === 0} onClick={() => choose(app)}>
                  {app.name}
                  {kept?.id === app.id ? <span className="muted small">{t('default in Moki')}</span> : app.isDefault && <span className="muted small">{t('system default')}</span>}
                </button>
              </li>
            ))}
            {menu.dialog && <li><button type="button" role="menuitem" autoFocus onClick={() => choose(null)}>{t('Choose another program…')}</button></li>}
            {!menu.dialog && !menu.apps.length && <li className="menu-note muted">{t('No programs for this file were found on this computer.')}</li>}
            {kept && <li><button type="button" role="menuitem" onClick={() => { setMenu(null); openWith?.reset(); }}>{t('Back to the system default')}</button></li>}
            {menu.apps.length > 0 && (
              <li className="menu-note"><label><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> {t('Always open {ext} files with the chosen program', { ext })}</label></li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
