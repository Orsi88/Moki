// The IDE Companion's view of one project: what the AI of an IDE may read from
// Moki (through ide/mcp/server.ts) and what the person chose for it (ide/vscode).
// context/ is listed first and outranks an equal match; the project's other folders stay readable.
// Read-only over the framework and the workspace; it writes only the project's
// companion.json (choices) and logs/companion.log (what was read). Every request
// is checked against the project it was opened for, never against an id the AI sends.

import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { contextChoice, listProjects, listSkills, isUsable, projectSummary, projectsDir, repositoryPaths, skillFile, type ProjectSummary } from '../scripts/lib/core.ts';
import { isUsableAgent, listAgents } from '../scripts/lib/agents.ts';
import { readJson, workspaceLabel } from '../scripts/lib/repo.mjs';
import { parseFrontmatter } from '../scripts/lib/frontmatter.mjs';
import { OFFICE_LIMIT, PathError, resolveInside } from './fs-guard.ts';
import { enabledServers, type McpServer } from '../scripts/lib/mcp.ts';

export type ResourceKind = 'context' | 'note' | 'file' | 'shared' | 'agent' | 'skill';
// auto: listed and readable; ask: listed, readable once the person selects it; manual: hidden until selected.
export type Mode = 'auto' | 'ask' | 'manual';
export const MODES: Mode[] = ['auto', 'ask', 'manual'];
// Another project's files reach this one only through a tag, so they wait for the person by default.
export const DEFAULT_MODES: Record<ResourceKind, Mode> = { context: 'auto', note: 'auto', file: 'auto', shared: 'ask', agent: 'auto', skill: 'auto' };

export interface Resource {
  id: string; // a file: its workspace label (workspace/projects/<id>/<path>); agent:<name>; skill:<name>
  kind: ResourceKind;
  title: string;
  description: string;
  source: string; // the project that owns the file, or "framework"
  size?: number;
  mode: Mode;
  selected: boolean;
}

export interface ContextPack {
  project: string;
  task: string;
  selected: { resource: Resource; text: string; truncated: boolean }[]; // chosen by the person, with content, first
  related: (Resource & { score: number })[]; // references only: read them with getResource
  budget: number;
  used: number;
}

export interface SearchHit { id: string; title: string; line: number; snippet: string }

// folders: the person's choice per folder of the project (its first path segment; '' for loose files) when it
// differs from the folder's default. A file's own mode, set inside the folder, is an exception to it.
interface Choices { selected: string[]; modes: Record<string, Mode>; folders: Record<string, boolean> }

export class CompanionError extends Error {}

const TEXT = new Set(['.md', '.txt', '.json', '.csv', '.yaml', '.yml', '.xml', '.feature', '.mmd', '.mermaid', '.puml', '.plantuml', '.d2', '.dot', '.gv', '.pdf']);
// Moki's own working folders are never offered: logs (what was read), temporary (scratch files) and, of a run,
// everything but its deliverables in outputs/ (state.json, inputs, logs, work). node_modules is not project content.
const SKIP_FOLDERS = new Set(['logs', 'node_modules', 'temporary']);
const STANDARD_FOLDERS = ['inbox'];
// The folder of a resource, for the per-folder choice: its first path segment ('' for a loose file).
export const folderOf = (path: string): string => (path.includes('/') ? path.slice(0, path.indexOf('/')) : '');
// Deliverables of runs pile up and are long: they wait for the person; every other folder goes to the AI.
export const folderDefault = (folder: string): boolean => folder !== 'runs';
const SENSITIVE = [/^\.env(\..*)?$/i, /\.(pem|key|p12|pfx|crt|jks)$/i, /^(credentials|secrets?)(\..*)?$/i, /^id_(rsa|dsa|ecdsa|ed25519)/i];
const FILE_LIMIT = 200_000; // characters of one resource
export const DEFAULT_BUDGET = 24_000; // characters of selected content in one context pack
export const MAX_BUDGET = 100_000;
const RELATED_LIMIT = 15;
const HIT_LIMIT = 30;

export const isSensitive = (path: string): boolean => SENSITIVE.some((r) => r.test(basename(path)));
// Windows and macOS folders are compared without case; a folder that is gone keeps its resolved path.
const norm = (p: string): string => {
  let real = resolve(p);
  try { real = realpathSync(real); } catch { /* not on this machine */ }
  return process.platform === 'linux' ? real : real.toLowerCase();
};
const within = (dir: string, p: string): boolean => { const r = relative(dir, p); return r === '' || (!r.startsWith('..') && !isAbsolute(r)); };

// Projects whose repositories[] hold `folder` (the folder itself or one above it). The folder
// linked with "Choose my folder" counts first; projects with another entry for it come after.
export function projectsForFolder(root: string, folder: string): string[] {
  const target = norm(folder);
  const linked: string[] = [];
  const listed: string[] = [];
  for (const id of listProjects(root)) {
    let repos: Record<string, unknown>[] = [];
    try {
      const data = readJson(join(projectsDir(root), id, 'project.json')) as { repositories?: unknown };
      repos = Array.isArray(data.repositories) ? data.repositories as Record<string, unknown>[] : [];
    } catch { continue; }
    // Any computer's path: a workspace in a synced folder lists the same project on each of them.
    const hits = repos.filter((r) => r && repositoryPaths(r).some((p) => isAbsolute(p) && within(norm(p), target)));
    if (hits.some((r) => r.linkedFolder === true)) linked.push(id);
    else if (hits.length) listed.push(id);
  }
  return [...linked, ...listed];
}

const firstLine = (text: string): string => {
  const { data, body } = parseFrontmatter(text) as { data: Record<string, unknown> | null; body: string };
  if (data?.description) return String(data.description).slice(0, 200);
  const line = (data ? body : text).split('\n').map((l) => l.replace(/^#+\s*/, '').trim()).find(Boolean) ?? '';
  return line.slice(0, 200);
};

function walk(dir: string, rel = ''): string[] {
  const here = join(dir, rel);
  if (!existsSync(here)) return [];
  return readdirSync(here).sort().flatMap((name) => {
    const path = rel ? `${rel}/${name}` : name;
    let st;
    try { st = statSync(join(dir, path)); } catch { return []; }
    if (st.isDirectory()) return name.startsWith('.') ? [] : walk(dir, path);
    return TEXT.has(extname(name).toLowerCase()) && !isSensitive(name) ? [path] : [];
  });
}

export function openCompanion(root: string, project: string) {
  if (!listProjects(root).includes(project)) throw new CompanionError('Unknown project.');
  const dir = join(projectsDir(root), project);
  const choicesFile = join(dir, 'companion.json');
  const label = (owner: string, path: string): string => `${workspaceLabel(root)}/projects/${owner}/${path}`;
  const prefix = (): string => `${workspaceLabel(root)}/projects/`;

  const choices = (): Choices => {
    try {
      const data = readJson(choicesFile) as Partial<Choices>;
      return {
        selected: Array.isArray(data.selected) ? data.selected.filter((s): s is string => typeof s === 'string') : [],
        modes: Object.fromEntries(Object.entries(data.modes ?? {}).filter(([, m]) => MODES.includes(m as Mode))) as Record<string, Mode>,
        folders: Object.fromEntries(Object.entries(data.folders ?? {}).filter(([, on]) => typeof on === 'boolean')) as Record<string, boolean>,
      };
    } catch { return { selected: [], modes: {}, folders: {} }; }
  };
  const folderOn = (c: Choices, folder: string): boolean => c.folders[folder] ?? folderDefault(folder);
  const saveChoices = (c: Choices): void => writeFileSync(choicesFile, `${JSON.stringify(c, null, 2)}\n`);

  const fileResource = (owner: string, path: string, kind: ResourceKind, c: Choices): Resource => {
    const file = join(projectsDir(root), owner, ...path.split('/'));
    const pdf = extname(path).toLowerCase() === '.pdf';
    let text = '';
    let size = 0;
    try { size = statSync(file).size; if (!pdf) text = readFileSync(file, 'utf8').slice(0, 4000); } catch { /* listed, then gone */ }
    const id = label(owner, path);
    // This project's own files follow their folder's choice unless the file has its own; shared ones keep theirs.
    const fallback = owner === project && kind !== 'shared' && !folderOn(c, folderOf(path)) ? 'manual' : DEFAULT_MODES[kind];
    // A run's deliverable says which request it answered (the run's title), not its first line.
    const run = owner === project ? /^runs\/([^/]+)\/outputs\//.exec(path) : null;
    return {
      id, kind, title: path, description: run ? runTitle(run[1]) || firstLine(text) : pdf ? 'PDF' : firstLine(text), source: owner, size,
      mode: c.modes[id] ?? fallback, selected: c.selected.includes(id),
    };
  };
  const runTitle = (run: string): string => {
    try { const v = (readJson(join(dir, 'runs', run, 'state.json')) as { title?: unknown }).title; return typeof v === 'string' ? v.slice(0, 200) : ''; } catch { return ''; }
  };

  // context/ first, then the standard folders, then every other folder and loose file of the project.
  const projectDocuments = (): { path: string; kind: ResourceKind }[] => {
    const out: { path: string; kind: ResourceKind }[] = [];
    const add = (folder: string, kind: ResourceKind) => {
      for (const p of walk(join(dir, folder))) out.push({ path: `${folder}/${p}`, kind });
    };
    add('context', 'context');
    add('notes', 'note');
    for (const folder of STANDARD_FOLDERS) add(folder, 'file');
    // Of each run, only its deliverables.
    if (existsSync(join(dir, 'runs'))) {
      for (const run of readdirSync(join(dir, 'runs')).sort().reverse()) add(`runs/${run}/outputs`, 'file');
    }
    if (!existsSync(dir)) return out;
    const standard = new Set(['context', 'notes', 'runs', ...STANDARD_FOLDERS, ...SKIP_FOLDERS]);
    for (const name of readdirSync(dir).sort()) {
      if (name.startsWith('.') || standard.has(name)) continue;
      let st;
      try { st = statSync(join(dir, name)); } catch { continue; }
      if (st.isDirectory()) add(name, 'file');
      else if (TEXT.has(extname(name).toLowerCase()) && !isSensitive(name)) out.push({ path: name, kind: 'file' });
    }
    return out;
  };

  // Everything this project may offer, before the modes are applied.
  const all = (): Resource[] => {
    const c = choices();
    const shared = new Map<string, Resource>();
    for (const { sources } of contextChoice(project, root).shared) {
      for (const s of sources) {
        for (const path of s.paths) {
          const rel = path.slice(prefix().length + s.project.length + 1);
          if (!TEXT.has(extname(rel).toLowerCase()) || isSensitive(rel)) continue;
          const r = fileResource(s.project, rel, 'shared', c);
          shared.set(r.id, { ...r, title: `${s.name}: ${rel}` });
        }
      }
    }
    let enabled: unknown;
    try { enabled = (readJson(join(dir, 'project.json')) as { agents?: unknown }).agents; } catch { /* every usable agent */ }
    const agents = listAgents(root).filter(isUsableAgent).filter((a) => !Array.isArray(enabled) || enabled.includes(a.name))
      .map((a): Resource => {
        const id = `agent:${a.name}`;
        return { id, kind: 'agent', title: a.name, description: a.description, source: 'framework', mode: c.modes[id] ?? DEFAULT_MODES.agent, selected: c.selected.includes(id) };
      });
    const skills = listSkills(root).filter((s) => isUsable(s.name, root))
      .map((s): Resource => {
        const id = `skill:${s.name}`;
        return { id, kind: 'skill', title: s.name, description: s.description, source: 'framework', mode: c.modes[id] ?? DEFAULT_MODES.skill, selected: c.selected.includes(id) };
      });
    return [...projectDocuments().map((d) => fileResource(project, d.path, d.kind, c)), ...shared.values(), ...agents, ...skills];
  };

  const visible = (r: Resource): boolean => r.mode !== 'manual' || r.selected;
  const readable = (r: Resource): boolean => r.mode === 'auto' || r.selected;

  const find = (id: unknown): Resource => {
    const r = all().find((x) => x.id === id);
    if (!r) throw new CompanionError('This resource does not belong to the project, or it is gone.');
    return r;
  };

  const text = async (r: Resource): Promise<string> => {
    if (r.kind === 'agent') {
      const agent = listAgents(root).find((a) => `agent:${a.name}` === r.id);
      if (!agent) throw new CompanionError('Unknown agent.');
      return readFileSync(resolve(root, agent.path), 'utf8');
    }
    if (r.kind === 'skill') return readFileSync(resolve(root, skillFile(r.id.slice('skill:'.length), root)), 'utf8'); // the version in use
    const rel = r.id.slice(prefix().length + r.source.length + 1);
    let file: string;
    try { file = resolveInside(join(projectsDir(root), r.source), rel); } catch (e) {
      throw new CompanionError(e instanceof PathError ? e.message : 'File not found.');
    }
    if (isSensitive(file)) throw new CompanionError('This file is never shared.');
    if (extname(file).toLowerCase() === '.pdf') {
      if (statSync(file).size > OFFICE_LIMIT) throw new CompanionError('This PDF is too large to read here.');
      const { pdfPlainText } = await import('./pdfjs.ts'); // the worker loads on the first PDF, not when the server starts
      return pdfPlainText(new Uint8Array(readFileSync(file)), FILE_LIMIT);
    }
    return readFileSync(file, 'utf8');
  };

  const log = (tool: string, detail: Record<string, unknown>): void => {
    try {
      mkdirSync(join(dir, 'logs'), { recursive: true });
      appendFileSync(join(dir, 'logs', 'companion.log'), `${JSON.stringify({ at: new Date().toISOString(), tool, ...detail })}\n`);
    } catch { /* the log never stops a read */ }
  };

  const terms = (task: string): string[] => [...new Set(task.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2))].slice(0, 30);

  return {
    project,
    root, // the framework folder this session reads (the MCP server's evolution tools write under its workspace)

    // mcpServers: the MCP servers on in Moki for this project (MCP Manager), by id; never their command or variables.
    summary: (): ProjectSummary & { agents: string[]; skills: string[]; mcpServers: { id: string; name: string; transport: string; access: string; description: string }[] } => {
      const list = all().filter(visible);
      return {
        ...projectSummary(project, root), agents: list.filter((r) => r.kind === 'agent').map((r) => r.title), skills: list.filter((r) => r.kind === 'skill').map((r) => r.title),
        mcpServers: enabledServers(project, root).map(({ id, name, transport, access, description }) => ({ id, name, transport, access, description })),
      };
    },

    // The MCP servers on for this project, with their configuration (only the IDE extension uses it, to register them).
    mcpServers: (): McpServer[] => enabledServers(project, root),

    // What the person sees in the IDE: everything, with its mode.
    allResources: all,

    // What the AI sees: no manual resource that is not selected.
    resources: (kind?: unknown): Resource[] => all().filter(visible).filter((r) => !kind || r.kind === kind),

    getResource: async (id: unknown): Promise<{ resource: Resource; text: string; truncated: boolean }> => {
      const r = find(id);
      if (!visible(r)) throw new CompanionError('This resource does not belong to the project, or it is gone.');
      if (!readable(r)) throw new CompanionError('The person must select this resource in the Moki panel before it can be read.');
      const full = await text(r);
      return { resource: r, text: full.slice(0, FILE_LIMIT), truncated: full.length > FILE_LIMIT };
    },

    // Plain text search in the files the AI may read (no index: the projects are small).
    search: async (query: unknown): Promise<SearchHit[]> => {
      const q = String(query ?? '').trim().toLowerCase().slice(0, 200);
      if (!q) return [];
      const hits: SearchHit[] = [];
      for (const r of all().filter((x) => readable(x) && visible(x))) {
        let body: string;
        try { body = await text(r); } catch { continue; }
        const lines = body.split('\n');
        for (let i = 0; i < lines.length && hits.length < HIT_LIMIT; i++) {
          if (lines[i].toLowerCase().includes(q)) hits.push({ id: r.id, title: r.title, line: i + 1, snippet: lines[i].trim().slice(0, 200) });
        }
        if (hits.length >= HIT_LIMIT) break;
      }
      return hits;
    },

    // Selected resources with their text, within the budget, then the most related references.
    // context/ ranks above an equal match in another folder.
    contextPack: async (task: unknown, budget?: unknown): Promise<ContextPack> => {
      const words = terms(String(task ?? ''));
      const limit = Math.min(MAX_BUDGET, Math.max(1000, Number(budget) || DEFAULT_BUDGET));
      const list = all().filter(visible);
      let used = 0;
      const selected: ContextPack['selected'] = [];
      for (const r of list.filter((x) => x.selected)) {
        let body = '';
        try { body = await text(r); } catch { continue; }
        const room = limit - used;
        if (room <= 0) break;
        selected.push({ resource: r, text: body.slice(0, room), truncated: body.length > room });
        used += Math.min(body.length, room);
      }
      const related = list.filter((r) => !r.selected && readable(r)).map((r) => {
        const hay = `${r.title}\n${r.description}`.toLowerCase();
        const score = words.reduce((n, w) => n + (hay.includes(w) ? 1 : 0), 0) + (r.kind === 'context' ? 0.5 : 0);
        return { ...r, score };
      }).filter((r) => r.score > 0 || !words.length).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, RELATED_LIMIT);
      return { project, task: String(task ?? ''), selected, related, budget: limit, used };
    },

    select: (id: unknown, on: boolean): string[] => {
      const r = find(id);
      const c = choices();
      c.selected = on ? [...new Set([...c.selected, r.id])] : c.selected.filter((s) => s !== r.id);
      saveChoices(c);
      return c.selected;
    },

    clearSelection: (): void => saveChoices({ ...choices(), selected: [] }),

    // A whole folder of this project in or out (the panel's checkbox per folder): the exceptions set inside it go,
    // and leaving it out also takes away the priority of its files.
    setFolder: (folder: unknown, on: boolean): void => {
      const own = projectDocuments().filter((d) => folderOf(d.path) === folder);
      if (typeof folder !== 'string' || !own.length) throw new CompanionError('This folder is not in the project.');
      const c = choices();
      if (on === folderDefault(folder)) delete c.folders[folder]; else c.folders[folder] = on;
      const ids = new Set(own.map((d) => label(project, d.path)));
      c.modes = Object.fromEntries(Object.entries(c.modes).filter(([id]) => !ids.has(id)));
      if (!on) c.selected = c.selected.filter((id) => !ids.has(id));
      saveChoices(c);
    },

    setMode: (id: unknown, mode: unknown): Mode => {
      const r = find(id);
      if (!MODES.includes(mode as Mode)) throw new CompanionError('Unknown mode.');
      const c = choices();
      // What the file gets without an exception of its own: its folder's choice (this project's files), else its kind's.
      const own = r.source === project && r.kind !== 'shared' && r.kind !== 'agent' && r.kind !== 'skill';
      const base = own && !folderOn(c, folderOf(r.id.slice(prefix().length + project.length + 1))) ? 'manual' : DEFAULT_MODES[r.kind];
      if (mode === base) delete c.modes[r.id]; else c.modes[r.id] = mode as Mode;
      saveChoices(c);
      return mode as Mode;
    },

    // A file resource's place on disk, for "Open in editor".
    filePath: (id: unknown): string | null => {
      const r = find(id);
      if (r.kind === 'agent') { const a = listAgents(root).find((x) => `agent:${x.name}` === r.id); return a ? resolve(root, a.path) : null; }
      if (r.kind === 'skill') return resolve(root, skillFile(r.id.slice('skill:'.length), root));
      return join(projectsDir(root), r.source, ...r.id.slice(prefix().length + r.source.length + 1).split('/'));
    },

    log,
    logFile: join(dir, 'logs', 'companion.log'),
  };
}

export type Companion = ReturnType<typeof openCompanion>;
