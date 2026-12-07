// A workspace kept in a synced folder (Google Drive, OneDrive...) used on several computers, one at a time
// (desktop/workspace-sync.ts): asks before working when another computer has it open, keeps a bar while one does,
// and lists the conflict copies the sync app left, for the person to choose which version stays.
import { useEffect, useState } from 'react';
import { api, type SyncConflict } from '../api';
import { confirmDialog } from '../dialogs';
import { t } from '../i18n';
import { IconX } from './Icons';
import { Modal } from './Modal';

const CHECK_EVERY_MS = 60_000;
const when = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });

export function WorkspaceSync({ path, onLeave }: { path: string; onLeave: () => void }) {
  const [other, setOther] = useState<{ machine: string; at: string } | null>(null);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [listOpen, setListOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let stop = false;
    let asked = false;
    const check = async () => {
      const seen = await api.workspacePresence().catch(() => null);
      if (stop) return;
      setOther(seen);
      if (!seen || asked) return;
      asked = true;
      const go = await confirmDialog(t('This workspace is open on {machine} (seen at {time}). Working on both at once can create conflicting copies of files. Open it here anyway?', { machine: seen.machine, time: when(seen.at) }),
        { title: t('Open on another computer'), confirmLabel: t('Open anyway'), cancelLabel: t('Choose another workspace') });
      if (stop) return;
      if (!go) { onLeave(); return; }
      await api.claimWorkspace().catch(() => undefined);
      setOther(null);
    };
    void check();
    const timer = setInterval(() => { void check(); }, CHECK_EVERY_MS);
    void api.workspaceConflicts().then((list) => { if (!stop) setConflicts(list); }).catch(() => undefined);
    return () => { stop = true; clearInterval(timer); };
  }, [path]);

  const resolve = (c: SyncConflict, keep: 'file' | 'copy') => {
    setError('');
    api.resolveConflict(c.copy, keep)
      .then(() => api.workspaceConflicts()).then((list) => { setConflicts(list); if (!list.length) setListOpen(false); })
      .catch((e: Error) => setError(e.message));
  };

  return (
    <>
      {(other || (conflicts.length > 0 && !hidden)) && (
        <div className="workspace-sync-bars">
          {other && <div className="error-bar" role="status">{t('Also open on {machine} (seen at {time}): changes made on both may conflict.', { machine: other.machine, time: when(other.at) })}</div>}
          {conflicts.length > 0 && !hidden && (
            <div className="error-bar info-bar" role="status">
              <span>{t('{n} files have conflicting copies from the sync app.', { n: String(conflicts.length) })}</span>
              <button type="button" className="btn btn-sm" onClick={() => setListOpen(true)}>{t('Review')}</button>
              <button type="button" className="icon-btn" aria-label={t('Close')} onClick={() => setHidden(true)}><IconX size={14} /></button>
            </div>
          )}
        </div>
      )}
      {listOpen && (
        <Modal labelledBy="sync-conflicts-title" size="wide" onClose={() => setListOpen(false)}>
          <header className="modal-head">
            <div>
              <h2 id="sync-conflicts-title">{t('Conflicting copies')}</h2>
              <p className="muted small">{t('Both computers changed these files. Choose the version that stays; the other goes to the trash.')}</p>
            </div>
            <button type="button" className="icon-btn" onClick={() => setListOpen(false)} title={t('Close (Esc)')}><IconX size={18} /></button>
          </header>
          <div className="modal-body">
            {error && <p className="error-bar" role="alert">{error}</p>}
            <ul className="sync-conflicts">
              {conflicts.map((c) => (
                <li key={c.copy}>
                  <code>{c.file}</code>
                  <div className="sync-conflict-choices">
                    <button type="button" className="btn btn-sm" onClick={() => resolve(c, 'file')}>{t('Keep this one ({time})', { time: when(c.fileAt) })}</button>
                    <button type="button" className="btn btn-sm" onClick={() => resolve(c, 'copy')}>{t('Keep the copy {name} ({time})', { name: c.copy.split('/').pop() ?? c.copy, time: when(c.copyAt) })}</button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </Modal>
      )}
    </>
  );
}
