// The workspace's general preferences (workspace/preferences.json), edited in Settings › General and shared by every
// project of the workspace: where pasted pictures go, where exports start, how a .md opens, the deliverable
// language of a new project, the notices of each kind and the chat's voice. A missing or invalid value is the default, so an old or hand-edited file never breaks Moki.

import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { isAbsolute, join } from 'node:path';
import { LANGUAGES } from './core.ts';

export const PREFERENCES_FILE = 'preferences.json';

export interface Preferences {
  imagesFolder: string; // the folder beside a document that its pasted pictures go to
  exportFolder: string; // where the save dialog of an export starts ('' = the system's choice)
  markdownOpens: 'edit' | 'preview'; // how a .md opens from the tree
  deliverableLanguage: string; // given to a new project ('' = none, as before)
  // A notice when an AI answers in a chat, an activity's run ends or waits, or an operation's step delivers, waits or
  // fails (desktop/notify.ts): 'off', or on with one of the sounds Moki plays ('silent' = no sound).
  notifyChat: NotifySound;
  notifyActivities: NotifySound;
  notifyOperations: NotifySound;
  // The chat's voice (app/src/voice.ts): the Whisper model of the microphone, and the voice and speed that read answers
  // ('' = the system's voice for the app's language).
  voiceModel: 'base' | 'small';
  voiceName: string;
  voiceRate: number;
}

export const NOTIFY_SOUNDS = ['off', 'silent', 'chime', 'bell', 'pop', 'double'] as const;
export type NotifySound = typeof NOTIFY_SOUNDS[number];
const isSound = (v: unknown) => (NOTIFY_SOUNDS as readonly unknown[]).includes(v);

export const DEFAULT_PREFERENCES: Preferences = { imagesFolder: 'images', exportFolder: '', markdownOpens: 'edit', deliverableLanguage: '',
  notifyChat: 'chime', notifyActivities: 'bell', notifyOperations: 'double', voiceModel: 'base', voiceName: '', voiceRate: 1 };

// One folder name, no path: letters, digits, spaces, dot, dash and underscore; never "." or "..".
const FOLDER = /^[\p{L}\p{N}_][\p{L}\p{N} ._-]{0,63}$/u;
export const isFolderName = (value: unknown): value is string => typeof value === 'string' && FOLDER.test(value) && !/^\.+$/.test(value) && !/[ .]$/.test(value);

const valid: { [K in keyof Preferences]: (value: unknown) => boolean } = {
  imagesFolder: isFolderName,
  exportFolder: (v) => v === '' || (typeof v === 'string' && v.length <= 1024 && isAbsolute(v)),
  markdownOpens: (v) => v === 'edit' || v === 'preview',
  deliverableLanguage: (v) => v === '' || (typeof v === 'string' && LANGUAGES.includes(v)),
  notifyChat: isSound,
  notifyActivities: isSound,
  notifyOperations: isSound,
  voiceModel: (v) => v === 'base' || v === 'small',
  voiceName: (v) => typeof v === 'string' && v.length <= 200 && !/[\u0000-\u001f]/.test(v),
  voiceRate: (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0.5 && v <= 2,
};
export const isPreferenceKey = (key: unknown): key is keyof Preferences => typeof key === 'string' && Object.hasOwn(valid, key);

// The workspace's preferences, each one valid or its default.
export function readPreferences(workspace: string): Preferences {
  let raw: Record<string, unknown> = {};
  try { const parsed = JSON.parse(readFileSync(join(workspace, PREFERENCES_FILE), 'utf8')); if (parsed && typeof parsed === 'object') raw = parsed; } catch { /* none yet */ }
  const out = { ...DEFAULT_PREFERENCES } as Record<string, unknown>;
  for (const key of Object.keys(valid) as (keyof Preferences)[]) if (valid[key](raw[key])) out[key] = raw[key];
  return out as unknown as Preferences;
}

// One preference changed; the file is written whole through a temporary file. Returns them all.
export function setPreference(workspace: string, key: unknown, value: unknown): Preferences {
  if (!isPreferenceKey(key)) throw new Error('Unknown preference.');
  if (!valid[key](value)) throw new Error(key === 'imagesFolder' ? 'Use a folder name (letters, numbers, spaces, - and _), not a path.' : 'Invalid value.');
  const next = { ...readPreferences(workspace), [key]: value };
  const file = join(workspace, PREFERENCES_FILE);
  const temp = `${file}.${randomBytes(3).toString('hex')}.tmp`;
  try { writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`); renameSync(temp, file); } finally { if (existsSync(temp)) rmSync(temp, { force: true }); }
  return next;
}
