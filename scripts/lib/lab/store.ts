// Labs on disk, inside the project: <project>/.labs/<id>/
//   manifest.json  id, title, adapter, version, created, updated, chat (the conversation that made it)
//   model.json     the current model          versions/v<n>.json  every saved version {version, at, note, model}
//   state.json     what the screen remembers (selection, viewport per presentation and view, tab)
// Every write is atomic (temporary file + rename). A save names the version it started from; another version in
// between is a conflict, never a silent overwrite. Symbolic links are refused (a lab never writes outside).
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { errorsOf, LabError, type LabModel } from './model.ts';
import { validateLab } from './engine.ts';

export interface LabManifest { id: string; title: string; adapter: string; version: number; created: string; updated: string; chat?: string }
const LAB_ID = /^[a-z0-9][a-z0-9-]{0,60}$/;
const MAX_STATE = 200_000;

const noLink = (path: string) => { if (existsSync(path) && lstatSync(path).isSymbolicLink()) throw new LabError(`${path} is a symbolic link: labs do not follow links.`); };
function dir(project: string, id?: string, create = false): string {
  const base = join(project, '.labs');
  noLink(base);
  if (id === undefined) { if (create) mkdirSync(base, { recursive: true }); return base; }
  if (!LAB_ID.test(id)) throw new LabError(`Invalid lab id ${JSON.stringify(id)}.`);
  const d = join(base, id);
  noLink(d);
  if (create) mkdirSync(join(d, 'versions'), { recursive: true });
  else if (!existsSync(join(d, 'manifest.json'))) throw new LabError(`Lab ${id} not found.`);
  return d;
}
function write(file: string, data: unknown) {
  noLink(file);
  const tmp = `${file}.${randomBytes(4).toString('hex')}.tmp`;
  try { writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8'); renameSync(tmp, file); } finally { rmSync(tmp, { force: true }); }
}
const read = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;

function valid(input: unknown): LabModel {
  const { model, issues } = validateLab(input);
  const errors = errorsOf(issues);
  if (errors.length) throw new LabError(`The lab has ${errors.length} error(s).`, issues);
  return model;
}

export function createLab(project: string, input: unknown, chat?: string): LabManifest {
  const model = valid(input);
  const slug = model.title.normalize('NFD').replace(/[^\w\s-]/g, '').trim().toLowerCase().replace(/[\s_]+/g, '-').slice(0, 40).replace(/-+$/, '') || 'lab';
  const id = `${slug}-${randomBytes(3).toString('hex')}`;
  const d = dir(project, id, true), at = new Date().toISOString();
  const manifest: LabManifest = { id, title: model.title, adapter: model.adapter, version: 1, created: at, updated: at, ...(chat ? { chat } : {}) };
  write(join(d, 'versions', 'v1.json'), { version: 1, at, note: 'created', model });
  write(join(d, 'model.json'), model);
  write(join(d, 'manifest.json'), manifest);
  return manifest;
}

export function readLab(project: string, id: string): { manifest: LabManifest; model: LabModel } {
  const d = dir(project, id);
  return { manifest: read(join(d, 'manifest.json')), model: read(join(d, 'model.json')) };
}

// ponytail: optimistic check without a file lock; two saves in the same millisecond could both pass. A lock file
// if two windows ever write the same lab at once.
export function saveLab(project: string, id: string, input: unknown, expectedVersion: number, note = 'edited'): LabManifest {
  const d = dir(project, id);
  const manifest = read<LabManifest>(join(d, 'manifest.json'));
  if (manifest.version !== expectedVersion) throw new LabError(`Conflict: the lab is at version ${manifest.version}, not ${expectedVersion}. Read it again (moki_lab_get) and redo the change.`);
  const model = valid(input);
  const version = manifest.version + 1, at = new Date().toISOString();
  write(join(d, 'versions', `v${version}.json`), { version, at, note: note.slice(0, 200), model });
  write(join(d, 'model.json'), model);
  const next = { ...manifest, title: model.title, adapter: model.adapter, version, updated: at };
  write(join(d, 'manifest.json'), next);
  return next;
}

export function listVersions(project: string, id: string): { version: number; at: string; note: string }[] {
  const d = join(dir(project, id), 'versions');
  return readdirSync(d).filter((f) => /^v\d+\.json$/.test(f)).map((f) => { const v = read<{ version: number; at: string; note: string }>(join(d, f)); return { version: v.version, at: v.at, note: v.note }; })
    .sort((a, b) => b.version - a.version);
}

export function readVersion(project: string, id: string, version: number): LabModel {
  const f = join(dir(project, id), 'versions', `v${Math.trunc(version)}.json`);
  if (!existsSync(f)) throw new LabError(`Version ${version} of lab ${id} not found.`);
  return read<{ model: LabModel }>(f).model;
}

// Undo and restore: the old version becomes the newest; nothing is lost.
export const restoreLab = (project: string, id: string, version: number, expectedVersion: number) =>
  saveLab(project, id, readVersion(project, id, version), expectedVersion, `restored v${version}`);

export function listLabs(project: string): LabManifest[] {
  const base = dir(project);
  if (!existsSync(base)) return [];
  return readdirSync(base).filter((n) => LAB_ID.test(n) && existsSync(join(base, n, 'manifest.json'))).map((n) => read<LabManifest>(join(base, n, 'manifest.json')))
    .sort((a, b) => b.updated.localeCompare(a.updated));
}

export function readLabState(project: string, id: string): Record<string, unknown> {
  const f = join(dir(project, id), 'state.json');
  try { return existsSync(f) ? read(f) : {}; } catch { return {}; }
}
export function writeLabState(project: string, id: string, state: unknown) {
  if (!state || typeof state !== 'object' || Array.isArray(state) || JSON.stringify(state).length > MAX_STATE) throw new LabError('The lab state is an object of at most 200 KB.');
  write(join(dir(project, id), 'state.json'), state);
}
