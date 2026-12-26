// Formatted Markdown: TipTap reads and writes the same .md file. Images, lists and
// typing belong to the editor. The reading view and the source editor stay as they are.

import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useEditor, EditorContent, type Editor } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import { StarterKit } from '@tiptap/starter-kit';
import { Image as TipTapImage } from '@tiptap/extension-image';
import { Markdown } from '@tiptap/markdown';
import { TaskItem } from '@tiptap/extension-task-item';
import { TaskList } from '@tiptap/extension-task-list';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { EXCALIDRAW_STARTER, MATH3D_STARTER, MATH_STARTER, MERMAID_STARTER, type DiagramLang } from '../diagram-source';
import { t } from '../i18n';
import { encodeCommentMarks, readComments, restoreComments, type MdComment } from '../md-comments';
import { MdCommentMark } from '../md-comment-mark';
import { preserveBlocks, preserveSource, sourceOffsets, splitSource, wordsOf } from '../md-preserve';
import { RawMarkdown, rawWords, shieldFrontMatter, shieldLosses } from '../md-raw';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { createDebouncer, onFlushEdits } from '../debounce';
import { DiagramFence } from './DiagramFence';
import { MathFormulas } from './MathFormula';
import { CardFence } from './CardFence';
import { MokiCodeBlock } from './CodeBlockCard';
import { IconTrash } from './Icons';
import { docImagePath, imageRef, imageUrl, storeImage } from '../doc-images';

// The menus' props, made once: BubbleMenu answers a changed prop (a new object or function on each render) with a
// transaction, and the table menu redraws on every transaction, so it fed itself and never stopped.
const TABLE_MENU = { placement: 'top-start', offset: 8 } as const;
const LINK_MENU = { placement: 'bottom', offset: 8 } as const;
const IMAGE_MENU = { placement: 'top', offset: 8 } as const;
const TYPING_PAUSE = 150; // ms: the markdown is serialized and sent to the owner once typing pauses (pictures are files, only their paths are text)

// Any .md opens here: what the editor cannot draw is kept as written (md-raw.ts), and an edit rewrites only the
// blocks it touched (md-preserve.ts).
// project: the document's project, so a pasted picture becomes a file beside it (without one it stays inside the text).
interface Props { text: string; path: string; project?: string | null; onChange: (text: string) => void; bar?: boolean; onLink?: (href: string) => void }

// The Markdown the editor is given for a file's body: comment marks as editor tokens, the front matter kept whole.
const toEditor = (body: string) => encodeCommentMarks(shieldFrontMatter(body));

export type TipTapCommand =
  | 'bold' | 'italic' | 'strike' | 'h1' | 'h2' | 'h3'
  | 'list' | 'numbered' | 'checklist' | 'quote' | 'code' | 'codeBlock'
  | 'divider' | 'link' | 'table' | 'diagram' | 'drawing' | 'math' | 'math3d' | 'formula' | 'formulaInline' | 'slash' | 'mention';

// The selected text, for a comment: where it is in the document and on screen, or why it cannot be commented.
export interface EditorSelection { from: number; to: number; rect: { left: number; top: number; bottom: number }; why: string }

export interface TipTapHandle {
  addImages: (files: File[]) => void; codeBlock: () => void; command: (name: TipTapCommand) => void;
  isActive: (name: 'bold' | 'italic' | 'strike' | 'code' | 'link') => boolean; // the selection already has this format
  // Comments (CommentedEditor). The comment list is the file's, not the document's: a change to it is a new
  // file text the editor adopts as it is (adopt); a mark set or removed goes through the document.
  fileText: () => string; // the file's text now, typing included
  adopt: (text: string) => void; // this text has the same body as the document: only the comment list changed
  selection: () => EditorSelection | null;
  markComment: (from: number, to: number, id: string) => void;
  unmarkComment: (id: string) => void;
}

// Each picture is stored beside the document (doc-images.ts), in order; the node keeps the path written in the text.
const insertImages = async (editor: Editor, files: File[], doc: ImageDoc) => {
  for (const file of files) {
    try {
      const src = await storeImage(file, doc.project, doc.path);
      editor.chain().focus().setImage({ src }).run();
    } catch { /* a file that is not a readable image, or that could not be saved, is skipped */ }
  }
};

const imageFiles = (list: FileList | null | undefined): File[] => [...(list ?? [])].filter((f) => f.type.startsWith('image/'));

// Size and alignment live in the image title, which is only `w=320`, `center` or `right`.
const LAYOUT_TITLE = /^(?:w=(\d+))?(?: )?(center|right)?$/;
// The document the editor shows: its relative pictures are drawn from their files (data-moki-img, filled by
// doc-images.ts) while the node keeps the path written in the text; data-src carries it through copy and paste.
interface ImageDoc { project: string | null; path: string }
const MokiImage = TipTapImage.extend<{ doc: ImageDoc | null } & NonNullable<Parameters<typeof TipTapImage.configure>[0]>>({
  addOptions() {
    return { ...this.parent?.(), doc: null } as ReturnType<NonNullable<typeof this.parent>> & { doc: ImageDoc | null };
  },
  addAttributes() {
    const doc = this.options.doc;
    return {
      ...this.parent?.(),
      src: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-src') ?? element.getAttribute('src'),
        renderHTML: (attributes: { src?: string | null }) => {
          const rel = doc?.project ? docImagePath(doc.path, attributes.src) : null;
          if (!rel || !doc?.project) return { src: attributes.src };
          const ref = imageRef(doc.project, rel);
          return { src: imageUrl(ref) ?? null, 'data-src': attributes.src, 'data-moki-img': ref, loading: 'lazy', decoding: 'async' };
        },
      },
      align: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-align'),
        renderHTML: (attributes: { align?: string | null }) => (attributes.align ? { 'data-align': attributes.align } : {}),
      },
    };
  },
  parseMarkdown(token, helpers) {
    const title = typeof token.title === 'string' ? token.title : '';
    const layout = title.match(LAYOUT_TITLE);
    const sized = Boolean(layout?.[1] || layout?.[2]);
    return helpers.createNode('image', {
      src: token.href,
      alt: token.text,
      title: sized ? null : (title || null),
      width: layout?.[1] ? Number(layout[1]) : null,
      align: layout?.[2] ?? null,
    });
  },
  renderMarkdown(node) {
    const src = node.attrs?.src ?? '';
    const alt = String(node.attrs?.alt ?? '').replace(/[\[\]]/g, '');
    const parts = [Number(node.attrs?.width) > 0 ? `w=${Math.round(Number(node.attrs?.width))}` : '', node.attrs?.align === 'center' || node.attrs?.align === 'right' ? node.attrs.align : ''].filter(Boolean);
    const title = parts.join(' ') || node.attrs?.title || '';
    return title ? `![${alt}](${src} "${title.replace(/"/g, '')}")` : `![${alt}](${src})`;
  },
});

const imageWidth = (editor: Editor) => {
  const selected = editor.view.dom.querySelector('.ProseMirror-selectednode img');
  const stored = Number(editor.getAttributes('image').width);
  if (stored > 0) return stored;
  return selected instanceof HTMLImageElement ? (selected.clientWidth || selected.naturalWidth) : 0;
};

const scaleImage = (editor: Editor, factor: number) => {
  const current = imageWidth(editor);
  if (!current) return;
  const width = Math.max(80, Math.min(1600, Math.round(current * factor)));
  const selected = editor.view.dom.querySelector('.ProseMirror-selectednode img');
  if (selected instanceof HTMLImageElement) { selected.style.width = `${width}px`; selected.style.height = 'auto'; }
  editor.chain().focus().updateAttributes('image', { width, height: null }).run();
};

const alignImage = (editor: Editor, align: 'center' | 'right' | null) => {
  editor.chain().focus().updateAttributes('image', { align }).run();
};

// The words of the link under the caret, and where they sit in the document.
const linkSpan = (editor: Editor): { from: number; to: number; text: string } | null => {
  const type = editor.schema.marks.link;
  if (!type || !editor.isActive('link')) return null;
  const pos = editor.state.selection.from;
  let from = -1;
  let to = -1;
  const touch = (start: number, end: number) => from >= 0 && end >= from && start <= to;
  for (let pass = 0; pass < 3; pass++) {
    editor.state.doc.nodesBetween(0, editor.state.doc.content.size, (node, nodePos) => {
      if (!node.isText || !type.isInSet(node.marks)) return;
      const start = nodePos;
      const end = nodePos + node.nodeSize;
      if ((pos < start || pos > end) && !touch(start, end)) return;
      from = from < 0 ? start : Math.min(from, start);
      to = to < 0 ? end : Math.max(to, end);
    });
  }
  if (from < 0) return null;
  return { from, to, text: editor.state.doc.textBetween(from, to, '') };
};

const openLink = (href: string) => {
  const url = href.trim();
  if (!/^https?:\/\/\S+$/i.test(url) || url.length < 10) return;
  window.open(url, '_blank', 'noopener');
};

// Shown on the link: the visible words, the address, and a button that opens it.
// Ctrl+click on the link opens it (a plain click puts the caret in its words); these fields are how the words and the address change.
// Shown with the caret in a table: rows and columns added or removed where the caret is, or the table deleted.
// A Markdown table has one header row and no merged cells, so nothing here makes either: above the header and
// the header itself are not offered. Tab in the last cell adds a row (the Table extension).
function TableBubble({ editor }: { editor: Editor }) {
  const [, redraw] = useState(0);
  useEffect(() => {
    const sync = () => redraw((n) => n + 1);
    editor.on('selectionUpdate', sync);
    editor.on('transaction', sync);
    return () => { editor.off('selectionUpdate', sync); editor.off('transaction', sync); };
  }, [editor]);
  const header = editor.isActive('tableHeader');
  const run = (go: (chain: ReturnType<Editor['chain']>) => ReturnType<Editor['chain']>) => { go(editor.chain().focus()).run(); };
  const button = (label: string, glyph: ReactNode, act: (chain: ReturnType<Editor['chain']>) => ReturnType<Editor['chain']>, enabled: boolean, why = '') => (
    <button type="button" className="icon-btn" title={enabled ? label : `${label}: ${why}`} aria-label={label} disabled={!enabled}
      onMouseDown={(event) => event.preventDefault()} onClick={() => run(act)}>{glyph}</button>
  );
  const headerWhy = t('the first row is the table\'s header');
  // Above the whole table, not above the caret: there it would cover the row above, whose cells could not be clicked.
  const tableBox = useCallback(() => {
    const at = editor.view.domAtPos(editor.state.selection.from).node;
    const table = (at instanceof Element ? at : at.parentElement)?.closest('table');
    if (!table) return null;
    const box = table.getBoundingClientRect();
    return { getBoundingClientRect: () => box, getClientRects: () => [box] };
  }, [editor]);
  const inTable = useCallback(() => editor.isActive('table') && !editor.isActive('link') && !editor.isActive('image'), [editor]);
  return (
    <BubbleMenu editor={editor} pluginKey="tableMenu" shouldShow={inTable}
      getReferencedVirtualElement={tableBox} options={TABLE_MENU}>
      <div className="image-bubble table-bubble" role="toolbar" aria-label={t('Table')}>
        <span className="table-bubble-label">{t('Row')}</span>
        {button(t('Add a row above'), '+↑', (c) => c.addRowBefore(), !header && editor.can().addRowBefore(), headerWhy)}
        {button(t('Add a row below'), '+↓', (c) => c.addRowAfter(), editor.can().addRowAfter())}
        {button(t('Delete the row'), '×', (c) => c.deleteRow(), !header && editor.can().deleteRow(), headerWhy)}
        <span className="sep" />
        <span className="table-bubble-label">{t('Column')}</span>
        {button(t('Add a column to the left'), '+←', (c) => c.addColumnBefore(), editor.can().addColumnBefore())}
        {button(t('Add a column to the right'), '+→', (c) => c.addColumnAfter(), editor.can().addColumnAfter())}
        {button(t('Delete the column'), '×', (c) => c.deleteColumn(), editor.can().deleteColumn())}
        <span className="sep" />
        {button(t('Delete the table'), <IconTrash size={14} />, (c) => c.deleteTable(), editor.can().deleteTable())}
      </div>
    </BubbleMenu>
  );
}

function LinkBubble({ editor, onLink = openLink }: { editor: Editor; onLink?: (href: string) => void }) {
  const [href, setHref] = useState('');
  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const editing = useRef<'url' | 'text' | null>(null);
  useEffect(() => {
    const sync = () => {
      const next = String(editor.getAttributes('link').href ?? '');
      setHref(next);
      if (editing.current !== 'url') setUrl(next);
      if (editing.current !== 'text') setLabel(linkSpan(editor)?.text ?? '');
    };
    sync();
    editor.on('selectionUpdate', sync);
    return () => { editor.off('selectionUpdate', sync); };
  }, [editor]);
  const applyUrl = (next: string) => {
    const value = next.trim();
    const chain = editor.chain().focus().extendMarkRange('link');
    if (!value) chain.unsetLink().run();
    else chain.setLink({ href: value }).run();
    setHref(value);
  };
  const applyText = (next: string) => {
    const span = linkSpan(editor);
    const text = next.trim();
    const type = editor.schema.marks.link;
    if (!span || !type || text === span.text) return;
    if (!text) {
      editor.chain().focus().deleteRange({ from: span.from, to: span.to }).run();
      return;
    }
    const mark = type.create({ href: String(editor.getAttributes('link').href ?? '') });
    editor.chain().focus().command(({ tr }) => {
      tr.insertText(text, span.from, span.to);
      tr.addMark(span.from, span.from + text.length, mark);
      return true;
    }).run();
  };
  const onKey = (apply: (value: string) => void, value: string) => (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') { event.preventDefault(); apply(value); }
    event.stopPropagation();
  };
  const atLink = useCallback(() => editor.isActive('link'), [editor]);
  return (
    <BubbleMenu editor={editor} pluginKey="linkMenu" shouldShow={atLink} options={LINK_MENU}>
      <div className="image-bubble link-bubble" role="toolbar" aria-label={t('Link')}>
        <label className="link-row">
          <span>{t('Text')}</span>
          <input value={label} aria-label={t('Text')}
            onFocus={() => { editing.current = 'text'; }}
            onChange={(event) => setLabel(event.target.value)}
            onBlur={() => { editing.current = null; applyText(label); }}
            onKeyDown={onKey(applyText, label)} />
        </label>
        <label className="link-row">
          <span>{t('Link')}</span>
          <input value={url} aria-label={t('Link')} spellCheck={false} placeholder="https://"
            onFocus={() => { editing.current = 'url'; }}
            onChange={(event) => setUrl(event.target.value)}
            onBlur={() => { editing.current = null; if (url.trim() !== href) applyUrl(url); }}
            onKeyDown={onKey(applyUrl, url)} />
          <button type="button" className="btn btn-sm" onMouseDown={(event) => event.preventDefault()} onClick={() => onLink(url || href)}>{t('Open')}</button>
        </label>
      </div>
    </BubbleMenu>
  );
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

interface SlashHit { from: number; query: string }

// A / at the start of a block, or after a space, opens the same command list as the source editor.
const slashAt = (editor: Editor): SlashHit | null => {
  const { $from } = editor.state.selection;
  if (!$from.parent.isTextblock || $from.parent.type.name === 'codeBlock') return null;
  const text = $from.parent.textBetween(0, $from.parentOffset, '\n', '\0');
  const m = text.match(/(^|\s)\/([\p{L}\p{N}]*)$/u);
  if (!m) return null;
  return { from: $from.pos - m[2].length - 1, query: m[2] };
};

const applyCommand = (editor: Editor, name: TipTapCommand) => {
  const chain = editor.chain().focus();
  const drawing = (lang: DiagramLang, body: string) => chain.insertContent({ type: 'diagramFence', attrs: { lang, body } }).run();
  switch (name) {
    case 'bold': return chain.toggleBold().run();
    case 'italic': return chain.toggleItalic().run();
    case 'strike': return chain.toggleStrike().run();
    case 'h1': return chain.toggleHeading({ level: 1 }).run();
    case 'h2': return chain.toggleHeading({ level: 2 }).run();
    case 'h3': return chain.toggleHeading({ level: 3 }).run();
    case 'list': return chain.toggleBulletList().run();
    case 'numbered': return chain.toggleOrderedList().run();
    case 'checklist': return chain.toggleTaskList().run();
    case 'quote': return chain.toggleBlockquote().run();
    case 'code': return chain.toggleCode().run();
    case 'codeBlock': return chain.toggleCodeBlock().run();
    case 'divider': return chain.setHorizontalRule().run();
    case 'link': {
      const { empty, from } = editor.state.selection;
      const label = t('Link');
      if (empty) {
        return chain.insertContent({ type: 'text', text: label, marks: [{ type: 'link', attrs: { href: 'https://' } }] })
          .setTextSelection({ from, to: from + label.length }).run();
      }
      return chain.setLink({ href: editor.getAttributes('link').href || 'https://' }).run();
    }
    case 'table': return chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
    case 'diagram': return drawing('mermaid', MERMAID_STARTER);
    case 'drawing': return drawing('excalidraw', EXCALIDRAW_STARTER);
    case 'math': return drawing('math', MATH_STARTER);
    case 'math3d': return drawing('math', MATH3D_STARTER);
    case 'formula': return chain.insertContent({ type: 'mathBlock', attrs: { tex: '' } }).run();
    case 'formulaInline': return chain.insertContent({ type: 'mathInline', attrs: { tex: '' } }).run();
    case 'slash': return chain.insertContent('/').run();
    case 'mention': return chain.insertContent('@').run();
    default: return false;
  }
};

const SLASH: { id: TipTapCommand; label: string; words: string; glyph: string }[] = [
  { id: 'formula', label: 'Formula', words: 'formula equacao equation expressao expression latex katex matematica math', glyph: '∑' },
  { id: 'formulaInline', label: 'Formula in the line', words: 'formula equacao equation expressao expression latex katex matematica math inline linha', glyph: '𝑥²' },
  { id: 'drawing', label: 'Drawing', words: 'excalidraw desenho drawing', glyph: '✎' },
  { id: 'math', label: 'Math graph', words: 'math grafico graph funcao function plano cartesiano geometria', glyph: '∿' },
  { id: 'math3d', label: '3D math graph', words: '3d tridimensional superficie surface espaco space vetor plano', glyph: '⬡' },
  { id: 'diagram', label: 'Diagram', words: 'mermaid diagrama flowchart', glyph: '◇' },
  { id: 'codeBlock', label: 'Code block', words: 'codigo code', glyph: '</>' },
  { id: 'h1', label: 'Large title', words: 'heading title titulo', glyph: 'H1' },
  { id: 'h2', label: 'Medium title', words: 'heading title titulo', glyph: 'H2' },
  { id: 'h3', label: 'Small title', words: 'heading title titulo', glyph: 'H3' },
  { id: 'list', label: 'List', words: 'bullet lista marcadores', glyph: '•' },
  { id: 'numbered', label: 'Numbered list', words: 'number ordered numerada', glyph: '1.' },
  { id: 'checklist', label: 'Checklist', words: 'checkbox todo task tarefa', glyph: '✓' },
  { id: 'quote', label: 'Quote', words: 'citacao', glyph: '❝' },
  { id: 'table', label: 'Table', words: 'tabela', glyph: '▦' },
  { id: 'divider', label: 'Divider', words: 'line separator linha divisor', glyph: '—' },
  { id: 'link', label: 'Link', words: 'url', glyph: '↗' },
];

interface SlashMenu { from: number; query: string; index: number; top: number; left: number }

const matchesOf = (query: string) => SLASH.filter((c) => fold(`${t(c.label)} ${c.id} ${c.words}`).includes(fold(query)));

export const TipTapEditor = forwardRef<TipTapHandle, Props>(function TipTapEditor({ text, path, project = null, onChange, bar = true, onLink }, ref) {
  // Read by the image node and by pasting; the editor is made again for another path, the project of a path never changes.
  const [imageDoc] = useState<ImageDoc>(() => ({ project, path }));
  imageDoc.project = project; imageDoc.path = path;
  // The raw blocks' card words, in the interface language of this render.
  rawWords.kind = (kind) => (kind === 'properties' ? t('Document properties') : kind === 'reference' ? t('Link reference') : kind === 'kept' ? t('Kept as written') : t('HTML'));
  rawWords.hint = t('Kept exactly as written in the file. Edit it as text here.');
  const linkOpener = useRef(onLink);
  linkOpener.current = onLink;
  const change = useRef(onChange);
  change.current = onChange;
  // The comment list is not part of the editor document. Marks stay in the text;
  // this puts the list back on every change, and drops a comment whose words were deleted.
  const comments = useRef<MdComment[]>(readComments(text).comments);
  // The file as it was opened and what the editor drew from it (`before`): an edit rewrites only its own stretch of the file,
  // so Windows line endings and the spacing the editor would normalize stay (md-preserve.ts).
  const kept = useRef({ core: '', tail: '', newline: '\n', before: '' }); // set when the editor is created
  const drawn = (current: Editor) => current.getMarkdown().replace(/\s+$/, '');
  // The file is in the editor (`fresh`: it was just given to it): remember what it drew. If a block would lose words
  // (syntax the editor does not know), that block is given again as a raw block, so nothing is ever lost.
  const fill = (current: Editor, next: string, fresh: boolean) => {
    const body = readComments(next).body;
    if (!fresh) current.commands.setContent(toEditor(body), { contentType: 'markdown', emitUpdate: false });
    kept.current = { ...splitSource(next, body), before: drawn(current) };
    const k = kept.current;
    const md = current.markdown;
    if (md && !sourceOffsets(k.before, k.core) && wordsOf(k.before) !== wordsOf(k.core)) {
      const shielded = shieldLosses(shieldFrontMatter(body), (piece) => md.serialize(md.parse(encodeCommentMarks(piece))));
      current.commands.setContent(encodeCommentMarks(shielded), { contentType: 'markdown', emitUpdate: false });
      k.before = drawn(current);
    }
    // A file that starts with a card (its properties, HTML) would open with the card selected, and the first key
    // typed would replace it: the caret starts in the first text instead.
    if (current.state.selection instanceof NodeSelection) {
      const text = TextSelection.findFrom(current.state.doc.resolve(0), 1, true);
      if (text) current.view.dispatch(current.state.tr.setSelection(text).setMeta('addToHistory', false));
    }
  };
  const fileText = (current: Editor) => {
    const k = kept.current;
    const after = drawn(current);
    k.core = preserveSource(k.before, after, k.core, k.newline) ?? preserveBlocks(k.before, after, k.core, k.newline) ?? after.replace(/\n/g, k.newline);
    k.before = after;
    if (comments.current.some((c) => !k.core.includes(`<!--c:${c.id}-->`))) { // commented words were deleted: their comment goes too
      const full = restoreComments(k.core, comments.current);
      comments.current = readComments(full).comments;
      k.tail = full.slice(k.core.length);
    }
    return k.core + k.tail;
  };
  const editorRef = useRef<Editor | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const seen = useRef(text);
  const slashRef = useRef<SlashMenu | null>(null);
  const [slash, setSlash] = useState<SlashMenu | null>(null);
  // Serializing the whole document is the costly part of typing: done once the typing pauses, or at once by `flush`.
  const send = () => {
    const current = editorRef.current;
    if (!current || current.isDestroyed) return;
    const next = fileText(current);
    if (next === seen.current) return;
    seen.current = next;
    change.current(next);
  };
  const sendRef = useRef(send);
  sendRef.current = send;
  const [typing] = useState(() => createDebouncer(() => { sendRef.current(); }, TYPING_PAUSE));
  const syncRef = useRef<(current: Editor) => void>(() => {});
  syncRef.current = (current) => {
    const found = slashAt(current);
    if (!found) {
      if (slashRef.current) { slashRef.current = null; setSlash(null); }
      return;
    }
    const coords = current.view.coordsAtPos(found.from);
    const prev = slashRef.current;
    const menuHeight = Math.min(280, Math.max(1, matchesOf(found.query).length) * 30 + 12);
    const roomBelow = window.innerHeight - coords.bottom;
    const top = roomBelow < menuHeight && coords.top > roomBelow ? Math.max(8, coords.top - menuHeight - 4) : coords.bottom + 4;
    const next: SlashMenu = {
      from: found.from,
      query: found.query,
      index: prev && prev.from === found.from && prev.query === found.query ? prev.index : 0,
      top,
      left: Math.min(Math.max(8, coords.left), Math.max(8, window.innerWidth - 328)),
    };
    slashRef.current = next;
    setSlash(next);
  };
  const pickSlash = (name: TipTapCommand) => {
    const current = editorRef.current;
    const menu = slashRef.current;
    if (!current || !menu) return;
    const to = current.state.selection.from;
    slashRef.current = null;
    setSlash(null);
    current.chain().focus().deleteRange({ from: menu.from, to }).run();
    applyCommand(current, name);
  };

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ codeBlock: false, link: { openOnClick: false, markdownLinks: true } }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      MokiCodeBlock,
      MokiImage.configure({
        doc: imageDoc,
        allowBase64: true,
        resize: { enabled: true, minWidth: 80, minHeight: 40, alwaysPreserveAspectRatio: true },
      }),
      TaskList,
      TaskItem.configure({ nested: true, HTMLAttributes: { class: 'task-item' } }),
      DiagramFence,
      ...MathFormulas,
      CardFence,
      MdCommentMark,
      ...RawMarkdown,
      Markdown,
    ],
    content: toEditor(readComments(text).body),
    contentType: 'markdown',
    editorProps: {
      attributes: { class: 'tiptap-body', spellcheck: 'true' },
      handleClick(view, pos, event) {
        const el = event.target instanceof Element ? event.target.closest('a') : null;
        if (!el || !view.dom.contains(el) || !(event.ctrlKey || event.metaKey)) return false; // a plain click edits the link's words
        event.preventDefault();
        editorRef.current?.commands.setTextSelection(pos);
        (linkOpener.current ?? openLink)(el.getAttribute('href') ?? '');
        return true;
      },
      handlePaste(_view, event) {
        const images = imageFiles(event.clipboardData?.files);
        if (!images.length || !editorRef.current) return false;
        event.preventDefault();
        void insertImages(editorRef.current, images, imageDoc);
        return true;
      },
      handleDrop(_view, event) {
        const images = imageFiles(event.dataTransfer?.files);
        if (!images.length || !editorRef.current) return false;
        event.preventDefault();
        void insertImages(editorRef.current, images, imageDoc);
        return true;
      },
      handleKeyDown(_view, event) {
        const menu = slashRef.current;
        if (!menu) return false;
        const matches = matchesOf(menu.query);
        const n = matches.length;
        if (event.key === 'Escape') { event.preventDefault(); slashRef.current = null; setSlash(null); return true; }
        if (n && event.key === 'ArrowDown') {
          event.preventDefault();
          const next = { ...menu, index: (menu.index + 1) % n };
          slashRef.current = next;
          setSlash(next);
          return true;
        }
        if (n && event.key === 'ArrowUp') {
          event.preventDefault();
          const next = { ...menu, index: (menu.index - 1 + n) % n };
          slashRef.current = next;
          setSlash(next);
          return true;
        }
        if (n && (event.key === 'Enter' || event.key === 'Tab')) { event.preventDefault(); pickSlash(matches[menu.index].id); return true; }
        return false;
      },
    },
    onCreate: ({ editor: current }) => {
      fill(current, text, true);
      seen.current = text;
    },
    onSelectionUpdate: ({ editor: current }) => { syncRef.current(current); },
    onBlur: () => { typing.flush(); },
    onUpdate: ({ editor: current, transaction }) => {
      syncRef.current(current);
      if (transaction.docChanged) typing.call();
    },
  }, [path]);
  editorRef.current = editor;
  // The pending text goes to the owner before it reads it (save, close a tab: flushEdits), on blur, when the path changes and on unmount.
  useLayoutEffect(() => {
    const off = onFlushEdits(() => typing.flush());
    return () => { off(); typing.flush(); };
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  useImperativeHandle(ref, () => ({
    addImages: (files) => { if (editorRef.current) void insertImages(editorRef.current, files.filter((f) => f.type.startsWith('image/')), imageDoc); },
    codeBlock: () => { editorRef.current?.chain().focus().toggleCodeBlock().run(); },
    command: (name) => { if (editorRef.current) applyCommand(editorRef.current, name); },
    isActive: (name) => editorRef.current?.isActive(name) ?? false,
    fileText: () => { typing.cancel(); sendRef.current(); return seen.current; },
    adopt: (next) => {
      const read = readComments(next);
      comments.current = read.comments;
      kept.current = { ...splitSource(next, read.body), before: kept.current.before };
      seen.current = next;
    },
    selection: () => {
      const current = editorRef.current;
      if (!current || current.isDestroyed) return null;
      const { from, to, empty, $from, $to } = current.state.selection;
      if (empty || !current.state.doc.textBetween(from, to, ' ').trim()) return null;
      const start = current.view.coordsAtPos(from);
      const end = current.view.coordsAtPos(to);
      const rect = { left: Math.min(start.left, end.left), top: start.top, bottom: end.bottom };
      // From text to text: one paragraph or several (the mark goes on each of them, one comment); code keeps no marks.
      if (!$from.parent.isTextblock || !$to.parent.isTextblock) return { from, to, rect, why: t('Select text to comment on it.') };
      if ($from.parent === $to.parent && $from.parent.type.spec.code) return { from, to, rect, why: t('Code cannot be commented.') };
      return { from, to, rect, why: '' };
    },
    markComment: (from, to, id) => {
      const current = editorRef.current;
      const type = current?.schema.marks.mdComment;
      if (!current || !type) return;
      current.view.dispatch(current.state.tr.addMark(from, to, type.create({ id })));
    },
    unmarkComment: (id) => {
      const current = editorRef.current;
      const type = current?.schema.marks.mdComment;
      if (!current || !type) return;
      const { tr } = current.state;
      current.state.doc.descendants((node, pos) => {
        const mark = node.marks.find((m) => m.type === type && m.attrs.id === id);
        if (mark) tr.removeMark(pos, pos + node.nodeSize, mark);
      });
      if (tr.docChanged) current.view.dispatch(tr);
    },
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  // A reload (or the AI writing the file) replaces the document. Typing already updated `seen`.
  useEffect(() => {
    if (!editor || text === seen.current) return;
    const read = readComments(text);
    typing.cancel(); // the document is replaced: a text typed before it is not sent over it
    comments.current = read.comments;
    seen.current = text;
    fill(editor, text, false);
  }, [editor, text]);

  const onImage = useCallback(() => editor?.isActive('image') ?? false, [editor]);
  if (!editor) return null;
  const run = (command: () => boolean) => { command(); };
  const pickImage = (list: FileList | null) => { void insertImages(editor, imageFiles(list), imageDoc); if (file.current) file.current.value = ''; };
  const slashMatches = slash ? matchesOf(slash.query) : [];

  return (
    <div className="tiptap-wrap">
      {bar && <div className="tiptap-bar" role="toolbar" aria-label={t('Visual editor')}>
        <button type="button" className={`icon-btn${editor.isActive('heading', { level: 1 }) ? ' on' : ''}`} title={t('Large title')} onClick={() => run(() => editor.chain().focus().toggleHeading({ level: 1 }).run())}>H1</button>
        <button type="button" className={`icon-btn${editor.isActive('heading', { level: 2 }) ? ' on' : ''}`} title={t('Medium title')} onClick={() => run(() => editor.chain().focus().toggleHeading({ level: 2 }).run())}>H2</button>
        <button type="button" className={`icon-btn${editor.isActive('bold') ? ' on' : ''}`} title={t('Bold')} onClick={() => run(() => editor.chain().focus().toggleBold().run())}><b>B</b></button>
        <button type="button" className={`icon-btn${editor.isActive('italic') ? ' on' : ''}`} title={t('Italic')} onClick={() => run(() => editor.chain().focus().toggleItalic().run())}><i>I</i></button>
        <button type="button" className={`icon-btn${editor.isActive('bulletList') ? ' on' : ''}`} title={t('List')} onClick={() => run(() => editor.chain().focus().toggleBulletList().run())}>•</button>
        <button type="button" className={`icon-btn${editor.isActive('orderedList') ? ' on' : ''}`} title={t('Numbered list')} onClick={() => run(() => editor.chain().focus().toggleOrderedList().run())}>1.</button>
        <button type="button" className={`icon-btn${editor.isActive('taskList') ? ' on' : ''}`} title={t('Checklist')} onClick={() => run(() => editor.chain().focus().toggleTaskList().run())}>✓</button>
        <button type="button" className={`icon-btn${editor.isActive('codeBlock') ? ' on' : ''}`} title={t('Code block')} onClick={() => run(() => editor.chain().focus().toggleCodeBlock().run())}>&lt;/&gt;</button>
        <button type="button" className="icon-btn" title={t('Image')} onClick={() => file.current?.click()}>{t('Image')}</button>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => pickImage(e.target.files)} />
      </div>}
      <EditorContent editor={editor} />
      <BubbleMenu editor={editor} pluginKey="imageMenu" shouldShow={onImage} options={IMAGE_MENU}>
        <div className="image-bubble" role="toolbar" aria-label={t('Image')}>
          <button type="button" className="icon-btn" title={t('Zoom out')} aria-label={t('Zoom out')} onMouseDown={(e) => e.preventDefault()} onClick={() => scaleImage(editor, 0.85)}>−</button>
          <button type="button" className="icon-btn" title={t('Zoom in')} aria-label={t('Zoom in')} onMouseDown={(e) => e.preventDefault()} onClick={() => scaleImage(editor, 1.15)}>+</button>
          <span className="sep" />
          {(['left', 'center', 'right'] as const).map((side) => {
            const align = side === 'left' ? null : side;
            const on = (editor.getAttributes('image').align ?? null) === align;
            const label = t(side === 'left' ? 'Left' : side === 'center' ? 'Center' : 'Right');
            return (
              <button key={side} type="button" className={`icon-btn${on ? ' on' : ''}`} title={label} aria-label={label} aria-pressed={on}
                onMouseDown={(e) => e.preventDefault()} onClick={() => alignImage(editor, align)}>{side === 'left' ? '⇤' : side === 'right' ? '⇥' : '↔'}</button>
            );
          })}
        </div>
      </BubbleMenu>
      <LinkBubble editor={editor} onLink={onLink} />
      <TableBubble editor={editor} />
      {slash && createPortal(
        <div className="note-mention note-mention-floating" role="listbox" aria-label={t('Commands')} style={{ position: 'fixed', top: slash.top, left: slash.left }}>
          {!slashMatches.length ? <p className="muted small">{t('No command matches "{q}".', { q: slash.query })}</p>
            : slashMatches.map((c, i) => (
              <button key={c.id} type="button" role="option" aria-selected={i === slash.index} className={i === slash.index ? 'on' : ''}
                onMouseDown={(e) => { e.preventDefault(); pickSlash(c.id); }}>
                <span className="note-slash-glyph" aria-hidden="true">{c.glyph}</span><span className="note-mention-name">{t(c.label)}</span>
              </button>
            ))}
        </div>,
        document.body,
      )}
    </div>
  );
});
