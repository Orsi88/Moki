// A workspace kept in a synced folder (Google Drive, OneDrive, Dropbox) opens on several computers, one at a time.
// Two helpers make that safe without any account or API, only files the sync app already carries:
// - presence: <workspace>/.moki-open.json names the computer that has the workspace open and when it last said so
//   (every minute). Another computer seen less than PRESENCE_FRESH_MS ago is warned about; never a lock, so a
//   late sync never stops anyone working. A computer that shut down without closing Moki goes stale by itself.
// - conflicts: the copies a sync app leaves when both computers changed a file ("state (1).json" next to
//   "state.json"). Listed for the person to choose; nothing is merged or deleted here.

import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

export const PRESENCE_FILE = '.moki-open.json';
export const PRESENCE_FRESH_MS = 5 * 60_000;
export const PRESENCE_EVERY_MS = 60_000;
export interface Presence { machine: string; at: string }

export function readPresence(dir: string): Presence | null {
  try {
    const data = JSON.parse(readFileSync(join(dir, PRESENCE_FILE), 'utf8')) as Partial<Presence>;
    return typeof data.machine === 'string' && data.machine && typeof data.at === 'string' && !Number.isNaN(Date.parse(data.at))
      ? { machine: data.machine, at: data.at } : null;
  } catch { return null; }
}

// Another computer that had the workspace open a moment ago, or null.
export function otherPresence(dir: string, machine: string, now = Date.now()): Presence | null {
  const p = readPresence(dir);
  return p && p.machine !== machine && now - Date.parse(p.at) < PRESENCE_FRESH_MS ? p : null;
}

// Says this computer has the workspace open. A fresh mark of another computer is left alone (it would be lost,
// and the warning with it); the person was already told and chose to go on, so this one simply does not claim it.
export function markPresence(dir: string, machine: string, now = Date.now()): void {
  if (!existsSync(dir) || otherPresence(dir, machine, now)) return;
  try { writeFileSync(join(dir, PRESENCE_FILE), `${JSON.stringify({ machine, at: new Date(now).toISOString() })}\n`); } catch { /* read-only or gone: nothing to warn with */ }
}

// Closing Moki or switching workspace: the mark goes, if it is this computer's.
export function clearPresence(dir: string, machine: string): void {
  if (readPresence(dir)?.machine === machine) rmSync(join(dir, PRESENCE_FILE), { force: true });
}

// "name (2).ext" and "name (conflict ...).ext" forms, as sync apps write them.
const COPY = /^(.+?) \((?:\d{1,3}|[^)]*conflict[^)]*)\)(\.[^.\s]+)?$/i;
// Where the person's own files go (downloads keep their "(1)" names) and folders that are not Moki's.
const SKIP_DIR = new Set(['inbox', 'temporary', 'node_modules', '.venv', 'venv', '.git', '__pycache__', 'dist', 'build']);
const MAX_SCAN = 20_000;

export interface SyncConflict { file: string; copy: string; fileAt: string; copyAt: string }

// The conflict copies in the workspace, each with the file it is a copy of (which must exist next to it).
export function findConflicts(dir: string): SyncConflict[] {
  const out: SyncConflict[] = [];
  let seen = 0;
  const walk = (folder: string) => {
    let names: string[];
    try { names = readdirSync(folder); } catch { return; }
    const here = new Set(names);
    for (const name of names) {
      if (++seen > MAX_SCAN) return;
      const full = join(folder, name);
      let st;
      try { st = statSync(full); } catch { continue; }
      if (st.isDirectory()) { if (!SKIP_DIR.has(name.toLowerCase())) walk(full); continue; }
      const m = COPY.exec(name);
      const original = m ? `${m[1]}${m[2] ?? ''}` : '';
      if (!m || !here.has(original)) continue;
      let at: Date;
      try { at = statSync(join(folder, original)).mtime; } catch { continue; }
      out.push({ file: relative(dir, join(folder, original)).split('\\').join('/'), copy: relative(dir, full).split('\\').join('/'), fileAt: at.toISOString(), copyAt: st.mtime.toISOString() });
    }
  };
  walk(dir);
  return out;
}
