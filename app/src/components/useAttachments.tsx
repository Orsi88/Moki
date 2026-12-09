// Attachments of a message box (the project chat and an operation's conversation): pictures pasted, files dropped or
// picked from the computer (saved in the project's temporary/ from their bytes), files dragged from the project tree.
// Each shows in the box until it is sent or removed; `ready` are the saved ones (paths in the project).
import { useRef, useState, type ClipboardEvent, type DragEvent, type RefObject } from 'react';
import { api } from '../api';
import { t } from '../i18n';
import { IconFile, IconX } from './Icons';

// Files dragged from the project tree (FileTree): their project-relative paths, one per line.
export const TREE_DRAG = 'application/x-moki-move';

export interface Draft { key: number; name: string; path: string; image: boolean; preview?: string; error?: string }

export function useAttachments(project: string, box: RefObject<HTMLTextAreaElement | null>) {
  const [attachments, setAttachments] = useState<Draft[]>([]);
  const [dropping, setDropping] = useState(false);
  const attachKey = useRef(0);

  const add = (name: string, image: boolean, save: () => Promise<string>, preview?: string) => {
    const key = ++attachKey.current;
    setAttachments((list) => [...list, { key, name, path: '', image, preview }]);
    void save().then((path) => setAttachments((list) => list.map((a) => (a.key === key ? { ...a, path } : a))))
      .catch((e: Error) => setAttachments((list) => list.map((a) => (a.key === key ? { ...a, error: e.message } : a))));
  };
  const addFiles = (files: File[]) => {
    for (const f of files) {
      const image = f.type.startsWith('image/');
      add(f.name || t('Pasted picture'), image, async () => {
        const bytes = new Uint8Array(await f.arrayBuffer());
        if (image && !f.name) { // a picture pasted from the clipboard: saved like a terminal's print
          const [file] = await api.chatFiles(project, [await api.savePastedImage(project, bytes, f.type)]);
          return file.path;
        }
        return api.saveAttachment(project, f.name, bytes);
      }, image ? URL.createObjectURL(f) : undefined);
    }
  };
  const addFromTree = (paths: string[]) => {
    for (const path of paths) {
      const name = path.split('/').pop() ?? path;
      const image = /\.(png|jpe?g|gif|webp)$/i.test(name);
      add(name, image, async () => {
        const [file] = await api.chatFiles(project, [path]);
        if (file.status !== 'ok') throw new Error(t('This file is not in the project any more.'));
        return file.path;
      });
      // A picture of the project: its miniature through the app's file protocol.
      if (image) {
        const key = attachKey.current;
        void api.readFile(project, path).then((content) => {
          if (content.kind === 'image') setAttachments((list) => list.map((a) => (a.key === key ? { ...a, preview: content.url } : a)));
        }).catch(() => { /* the card shows without a miniature */ });
      }
    }
  };
  const remove = (key: number) => setAttachments((list) => {
    const gone = list.find((a) => a.key === key);
    if (gone?.preview?.startsWith('blob:')) URL.revokeObjectURL(gone.preview);
    return list.filter((a) => a.key !== key);
  });
  // Takes away the attachments that went with a message.
  const sent = (gone: Draft[]) => {
    setAttachments((list) => list.filter((a) => !gone.includes(a)));
    for (const a of gone) if (a.preview?.startsWith('blob:')) URL.revokeObjectURL(a.preview);
  };
  const onDrop = (e: DragEvent<HTMLElement>) => {
    setDropping(false);
    const tree = e.dataTransfer.getData(TREE_DRAG);
    const files = [...e.dataTransfer.files];
    if (!tree && !files.length) return;
    e.preventDefault();
    if (tree) addFromTree(tree.split('\n').filter(Boolean)); else addFiles(files);
    box.current?.focus();
  };
  const dropProps = {
    onDragOver: (e: DragEvent<HTMLElement>) => { if (e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes(TREE_DRAG)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDropping(true); } },
    onDragLeave: (e: DragEvent<HTMLElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false); },
    onDrop,
  };
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = [...e.clipboardData.files];
    if (!files.length) return; // text: pasted as usual
    e.preventDefault();
    addFiles(files);
  };
  const ready = attachments.filter((a) => a.path && !a.error);
  const waiting = attachments.some((a) => !a.path && !a.error);
  return { attachments, addFiles, addFromTree, remove, sent, dropping, dropProps, onPaste, ready, waiting };
}

export function AttachmentChips({ list, onRemove }: { list: Draft[]; onRemove: (key: number) => void }) {
  if (!list.length) return null;
  return (
    <ul className="chat-attachments" aria-label={t('Attachments')}>
      {list.map((a) => <li key={a.key} className={a.error ? 'failed' : !a.path ? 'saving' : ''}>
        {a.preview ? <img src={a.preview} alt="" /> : <span className="chat-attachment-icon"><IconFile size={16} /></span>}
        <span className="chat-attachment-name" title={a.error || a.path || a.name}>{list.some((b) => b !== a && b.name === a.name) && a.path ? a.path : a.name}{a.error && <span className="error small"> · {t(a.error)}</span>}</span>
        <button type="button" className="icon-btn" title={t('Remove')} aria-label={t('Remove {file}', { file: a.name })} onClick={() => onRemove(a.key)}><IconX size={13} /></button>
      </li>)}
    </ul>
  );
}
