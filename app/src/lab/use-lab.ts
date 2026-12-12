// One lab on screen: its model, version, issues and history, and the changes made to it. Every change is a patch,
// validated here by the engine before it is saved as a new version (a refused change never reaches the disk); undo
// and redo save the earlier model again, so the history only grows. A change made elsewhere (the AI, another window)
// is picked up when the project's files change.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type LabOpen } from '../api';
import { validateLab } from '../../../scripts/lib/lab/engine.ts';
import { errorsOf, type Issue, type LabModel } from '../../../scripts/lib/lab/model.ts';
import { applyPatch, type LabOp } from '../../../scripts/lib/lab/patch.ts';

export interface Lab {
  data: LabOpen | null; error: string; busy: boolean;
  apply: (ops: LabOp[], note: string) => Promise<Issue[]>;
  undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean;
  restore: (version: number) => void; reload: () => void;
  saveState: (patch: Record<string, unknown>) => void;
}

export function useLab(project: string, id: string): Lab {
  const [data, setData] = useState<LabOpen | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const past = useRef<LabModel[]>([]), future = useRef<LabModel[]>([]);
  const [, bump] = useState(0);
  const current = useRef<LabOpen | null>(null);
  current.current = data;

  const reload = useCallback(() => {
    api.labOpen(project, id).then((d) => {
      // The same version: keep what is on screen (a save of the screen state also changes files).
      if (current.current?.manifest.version === d.manifest.version) { setData((x) => x && { ...x, versions: d.versions }); return; }
      setData(d); setError('');
    }).catch((e: Error) => setError(e.message));
  }, [project, id]);
  useEffect(() => { reload(); return api.onChanged((p) => { if (p === project) reload(); }); }, [project, reload]);

  const save = useCallback(async (model: LabModel, note: string, record: 'do' | 'undo' | 'redo' = 'do') => {
    const d = current.current;
    if (!d) return;
    setBusy(true);
    try {
      const manifest = await api.labSave(project, id, model, d.manifest.version, note);
      if (record === 'do') { past.current.push(d.model); future.current = []; }
      if (record === 'undo') future.current.unshift(d.model);
      if (record === 'redo') past.current.push(d.model);
      past.current = past.current.slice(-100);
      setData({ ...d, manifest, model, issues: validateLab(model).issues, versions: [{ version: manifest.version, at: manifest.updated, note }, ...d.versions] });
      setError('');
    } catch (e) { setError((e as Error).message); reload(); }
    finally { setBusy(false); bump((n) => n + 1); }
  }, [project, id, reload]);

  const apply = useCallback(async (ops: LabOp[], note: string): Promise<Issue[]> => {
    const d = current.current;
    if (!d) return [];
    let next: LabModel;
    try { next = applyPatch(d.model, ops); } catch (e) { return [{ level: 'error', path: '', message: (e as Error).message }]; }
    const errors = errorsOf(validateLab(next).issues);
    if (errors.length) return errors;
    await save(next, note);
    return [];
  }, [save]);

  const undo = () => { const m = past.current.pop(); if (m) void save(m, 'undo', 'undo'); };
  const redo = () => { const m = future.current.shift(); if (m) void save(m, 'redo', 'redo'); };
  const restore = (version: number) => {
    const d = current.current;
    if (!d) return;
    api.labRestore(project, id, version, d.manifest.version).then(() => { past.current.push(d.model); future.current = []; current.current = null; reload(); })
      .catch((e: Error) => setError(e.message));
  };
  const stateTimer = useRef(0);
  const pending = useRef<Record<string, unknown>>({});
  const saveState = (patch: Record<string, unknown>) => {
    const d = current.current;
    if (!d) return;
    d.state = { ...d.state, ...patch };
    pending.current = d.state;
    window.clearTimeout(stateTimer.current);
    stateTimer.current = window.setTimeout(() => { void api.labSetState(project, id, pending.current).catch(() => { /* the screen state is a convenience */ }); }, 600);
  };
  return { data, error, busy, apply, undo, redo, canUndo: past.current.length > 0, canRedo: future.current.length > 0, restore, reload, saveState };
}
