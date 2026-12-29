// Shared core used by the `qa` launcher, the terminal menu and the local web
// server: projects, runs, skills, AI tool detection and request building.
// It never executes skills itself — the AI tools do, following AGENTS.md.

import { accessSync, constants, existsSync, readdirSync, statSync, copyFileSync, cpSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { access, readdir, readFile, stat } from 'node:fs/promises';
import { join, basename, extname, resolve, sep } from 'node:path';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { hostname } from 'node:os';
import { createRequire } from 'node:module';
import { ROOT, SLUG, readJson, workspaceDir, workspaceLabel } from './repo.mjs';
import { parseFrontmatter } from './frontmatter.mjs';
import { contractLines, currentAgentName, isUsableAgent, listAgents, type AgentContract } from './agents.ts';
import { activityRequest, activitySkills, getActivity, listActivities, type ActivityDef, type Effort } from './activities.ts';
import { MARKERS_FILE, markersForAi, readMarkers } from './markers.ts';
import { activeLabel, evolvedSkills } from './evolution.ts';
import { CHAT_ANSWER_GUIDE } from './chat-guide.ts';

// Activities are scripts/lib/activities.ts: the app's own actions in code, the others in activities/ and the workspace library.
export type ActivityKey = string;
// How a new project starts: 'qa' copies the QA context files; 'blank' leaves context/ out and plans it with the AI;
// 'minimal' keeps only the standard folders (context/ empty, inbox/, runs/, temporary/): context files are
// created as activities need them (project-context's progressive onboarding).
export type Starter = 'qa' | 'blank' | 'minimal';
export const STARTERS: Starter[] = ['qa', 'blank', 'minimal'];
// App plugins a project turns on itself (adapters/app-plugins/README.md); ponytail and rtk are always on.
export const PROJECT_PLUGINS = ['caveman', 'codegraph', 'superpowers']; // codegraph indexes the project's linked folder
export type ToolKey = 'claude' | 'codex' | 'cursor-agent' | 'gemini' | 'antigravity' | 'cursor' | 'vscode' | 'chat' | 'print';


export interface Tool {
  label: string;
  hint?: string;
  command?: string;
  args?: (prompt: string) => string[];
  clipboard?: boolean;
  chat?: boolean;
  print?: boolean;
  // Fixed here, never from user text. Run only after the user types y in the terminal tab (desktop/run-tool.ts);
  // a tool without a command for the system gets the instructions link only.
  install?: { docs: string; posix?: string; windows?: string; needs?: 'npm' }; // needs: run-tool offers Node.js first when npm is missing
  download?: string; // editors: where to get the editor itself
  mokiExtension?: 'supported' | 'unverified'; // editors that take the Moki extension (ide/vscode); 'unverified': not tested there
  effort?: (level: Effort) => string[]; // an activity's effort as this tool's arguments; a tool without it starts with its own default
}

// The Moki extension's id (publisher.name in ide/vscode/package.json), as `--list-extensions` prints it.
export const MOKI_EXTENSION_ID = 'orsi88.moki';


export const TOOLS: Record<ToolKey, Tool> = {
  // "--": the prompt is never taken by an option before it (--mcp-config and --plugin-dir take several values).
  claude: {
    label: 'Claude Code', command: 'claude', args: (p) => ['--', p],
    effort: (l) => ['--effort', l], // claude --help: low, medium, high, xhigh, max
    install: { docs: 'https://code.claude.com/docs/en/setup', posix: 'curl -fsSL https://claude.ai/install.sh | bash', windows: 'irm https://claude.ai/install.ps1 | iex' },
  },
  codex: {
    label: 'OpenAI Codex CLI', command: 'codex', args: (p) => [p],
    effort: (l) => ['-c', `model_reasoning_effort="${l === 'max' ? 'high' : l}"`], // config.toml key; Codex has no "max"
    install: { docs: 'https://github.com/openai/codex', posix: 'npm install -g @openai/codex', windows: 'npm install -g @openai/codex', needs: 'npm' },
  },
  // The installer creates "agent" and the legacy "cursor-agent" on every system (cursor.com/install).
  'cursor-agent': {
    label: 'Cursor Agent CLI', command: 'cursor-agent', args: (p) => [p],
    install: { docs: 'https://cursor.com/docs/cli/installation', posix: 'curl https://cursor.com/install -fsS | bash', windows: "irm 'https://cursor.com/install?win32=true' | iex" },
  },
  gemini: {
    label: 'Gemini CLI', command: 'gemini', args: (p) => ['-i', p],
    install: { docs: 'https://geminicli.com/docs/get-started/installation', posix: 'npm install -g @google/gemini-cli', windows: 'npm install -g @google/gemini-cli', needs: 'npm' }, // Node 20+ (version not checked)
  },
  antigravity: {
    label: 'Antigravity CLI', command: 'agy', args: (p) => ['-i', p],
    effort: (l) => ['--effort', l], // agy --help: low|medium|high|xhigh|max
    install: { docs: 'https://antigravity.google/docs/getting-started?tab=cli', posix: 'curl -fsSL https://antigravity.google/cli/install.sh | bash', windows: 'irm https://antigravity.google/cli/install.ps1 | iex' },
  },
  cursor: { label: 'Cursor editor', hint: 'opens the folder, request copied to clipboard', command: 'cursor', args: () => [ROOT], clipboard: true, download: 'https://cursor.com/download', mokiExtension: 'unverified' },
  vscode: { label: 'VS Code (Claude Code / Codex extensions)', hint: 'opens the folder, request copied to clipboard', command: 'code', args: () => [ROOT], clipboard: true, download: 'https://code.visualstudio.com/Download', mokiExtension: 'supported' },
  chat: { label: 'ChatGPT / claude.ai / Gemini web', hint: 'request copied, files listed', chat: true },
  print: { label: 'Just show the request', print: true },
};

// ArtCraft Launcher and the apps it installs. Moki downloads their releases (desktop/craft-download.ts);
// repo and file names come from this table, never from user text.
export interface CraftApp { id: string; label: string; repo: string }
export const CRAFT_APPS: CraftApp[] = [
  { id: 'artcraft-launcher', label: 'ArtCraft Launcher', repo: 'storytold/craft-launcher' },
  ...[
    ['wordcraft', 'WordCraft'], ['gridcraft', 'GridCraft'], ['deckcraft', 'DeckCraft'], ['photocraft', 'PhotoCraft'], ['lightcraft', 'LightCraft'],
    ['vectorcraft', 'VectorCraft'], ['filmcraft', 'FilmCraft'], ['effectcraft', 'EffectCraft'], ['designcraft', 'DesignCraft'], ['pdfcraft', 'PdfCraft'],
    ['soundcraft', 'SoundCraft'], ['figcraft', 'FigCraft'], ['cadcraft', 'CADCraft'], ['texturecraft', 'TextureCraft'], ['craft-anything', 'Craft Anything'],
  ].map(([id, label]) => ({ id, label, repo: `storytold/${id}` })),
];

// Package family of a Linux distro from its os-release text: 'rpm', 'deb' or '' (unknown: only AppImage and tar.gz are offered).
export function linuxPackageFamily(osRelease: string): 'rpm' | 'deb' | '' {
  const value = (key: string) => new RegExp(`^${key}=(.*)$`, 'm').exec(osRelease)?.[1].trim().replace(/^["']|["']$/g, '').toLowerCase() ?? '';
  const ids = [value('ID'), ...value('ID_LIKE').split(/\s+/)];
  if (ids.some((i) => ['fedora', 'rhel', 'centos', 'suse', 'opensuse', 'sles'].includes(i))) return 'rpm';
  if (ids.some((i) => ['debian', 'ubuntu'].includes(i))) return 'deb';
  return '';
}

// File name endings of a release asset (<id>-<version>-<ending>) that run on this system, recommended first. [] = no download for it.
export function craftAssetEndings(platform: string, arch: string, family: string): string[] {
  if (platform === 'win32') {
    const w = ({ x64: 'x64', arm64: 'arm64', ia32: 'x86' } as Record<string, string>)[arch];
    return w ? [`windows-${w}.msi`, `windows-${w}-portable.zip`] : [];
  }
  if (platform === 'darwin') return ['macos-universal.dmg'];
  const linux = ({ x64: 'x86_64', arm64: 'aarch64', riscv64: 'riscv64' } as Record<string, string>)[arch];
  if (platform !== 'linux' || !linux) return [];
  return [...(family ? [`linux-${linux}.${family}`] : []), `linux-${linux}.AppImage`, `linux-${linux}.tar.gz`];
}

// The assets to offer, recommended first: exact name <id>-<version>-<ending>, so nothing else in the release can be picked.
export function pickCraftAssets<T extends { name: string }>(app: CraftApp, version: string, assets: T[], platform: string, arch: string, family: string): T[] {
  return craftAssetEndings(platform, arch, family).flatMap((ending) => assets.filter((a) => a.name === `${app.id}-${version}-${ending}`));
}

export const LANGUAGES = ['English', 'Portuguese (pt-BR)', 'Spanish'];

export const isActivity = (v: string, root = ROOT): boolean => listActivities(root).some((a) => a.id === v);
export const isTool = (v: string): v is ToolKey => Object.hasOwn(TOOLS, v);

// Why an activity cannot run from a request ('' = it can): its skill not ready, its agent missing, or an operation (the app starts those).
export function activityProblem(a: ActivityDef, root = ROOT): string {
  if (a.id === 'resume') return '';
  if (a.target.kind === 'operation') return 'an operation: start it from the app';
  const target = a.target;
  if (target.kind === 'agent') return listAgents(root).some((x) => x.name === target.name && isUsableAgent(x)) ? '' : `agent ${target.name} not available`;
  for (const skill of activitySkills(a)) {
    if (!existsSync(join(root, 'skills', skill, 'SKILL.md'))) continue; // a skill the person installed
    if (!isUsable(skill, root)) return `not available yet: ${skillStatus(skill, root)}`;
  }
  return '';
}

// ---------------------------------------------------------------- skills

export interface SkillInfo { name: string; status: string; description: string }

interface Frontmatter { description?: string; metadata?: { status?: string } }
const frontmatter = (file: string): Frontmatter => (parseFrontmatter(readFileSync(file, 'utf8')).data ?? {}) as Frontmatter;

export function skillStatus(skill: string, root = ROOT): string {
  const file = join(root, 'skills', skill, 'SKILL.md');
  if (!existsSync(file)) return 'missing';
  return frontmatter(file).metadata?.status ?? 'unknown';
}

export const isUsable = (skill: string, root = ROOT): boolean => ['stable', 'draft'].includes(skillStatus(skill, root));

export function listSkills(root = ROOT): SkillInfo[] {
  const dir = join(root, 'skills');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((d) => existsSync(join(dir, d, 'SKILL.md')))
    .sort()
    .map((name) => {
      const data = frontmatter(join(dir, name, 'SKILL.md'));
      return { name, status: data.metadata?.status ?? 'unknown', description: String(data.description ?? '') };
    });
}

// ---------------------------------------------------------------- projects and runs

export interface RunState {
  id: string;
  status: string;
  currentStep?: string;
  skill?: string;
  workflow?: string;
  updatedAt?: string;
  [key: string]: unknown;
}

export interface ProjectSummary {
  id: string;
  name: string;
  description: string;
  onboardingStatus: string;
  deliverableLanguage: string;
  runs: number;
  openRuns: number;
  repository: string; // folder on this machine linked to the project ('' when none)
  linkElsewhere?: { path: string; machine: string }; // linked on another computer only: where, so this one can choose its own
  linkedSkills: string[]; // global skills this project uses, by name (project.json linkedSkills)
  starter: Starter;
  tags: string[]; // tag ids (project.json tags)
  plugins: string[]; // app plugins turned on for this project (project.json plugins)
  defaults: ProjectDefault[]; // what an AI opened in the project without a choice starts with (project.json defaults)
  startInstructions: string; // sent with that start only (project.json startInstructions)
  cleanOutputsAfterContext: boolean; // a finished run's outputs/ go to the trash once its deliverables are in context/ (project.json)
  notify: boolean; // the desktop app's notices about this project (chat answers, activities, operation steps); project.json notify, on unless false
  pinnedActivities: string[]; // activities pinned to this project's panel, in the order pinned (project.json pinnedActivities)
}

// A project's defaults: the activities, agents, skills and operations set for it, several of each if wanted.
export type DefaultKind = 'activity' | 'agent' | 'skill' | 'operation';
export interface ProjectDefault { kind: DefaultKind; id: string }
export const DEFAULT_KINDS: DefaultKind[] = ['activity', 'agent', 'skill', 'operation'];
export const START_INSTRUCTIONS_LIMIT = 2000;
export function parseDefaults(value: unknown): ProjectDefault[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((d) => {
    const item = (d ?? {}) as Record<string, unknown>;
    const kind = item.kind as DefaultKind;
    const id = typeof item.id === 'string' ? item.id : '';
    const key = `${kind}:${id}`;
    if (!DEFAULT_KINDS.includes(kind) || !/^[a-z0-9][a-z0-9:-]{0,99}$/.test(id) || seen.has(key)) return [];
    seen.add(key);
    return [{ kind, id }];
  });
}

export const projectsDir = (root = ROOT): string => join(workspaceDir(root), 'projects');

export function listProjects(root = ROOT): string[] {
  return projectFolders(projectsDir(root));
}

// Suspended projects (desktop app): the folder moved out of projects/ to save machine resources. Nothing that lists
// projects sees them (routines, search, runs, IDE, AI tools) until they are moved back.
export const suspendedDir = (root = ROOT): string => join(workspaceDir(root), 'suspended');
export function listSuspended(root = ROOT): string[] {
  return projectFolders(suspendedDir(root));
}

function projectFolders(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((d) => existsSync(join(dir, d, 'project.json'))).sort();
}

// Whether `id` is a project of this workspace: a plain folder name (no separator, not . or ..) with a project.json.
// One stat, not a scan of every project: what the desktop's IPC handlers check on each call.
export function isProject(id: unknown, root = ROOT): id is string {
  return typeof id === 'string' && id !== '' && id !== '.' && id !== '..' && !/[\\/\0]/.test(id) && existsSync(join(projectsDir(root), id, 'project.json'));
}

export function listRuns(project: string, root = ROOT): RunState[] {
  const dir = join(projectsDir(root), project, 'runs');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((id) => existsSync(join(dir, id, 'state.json')))
    .map((id): RunState => {
      try { return { ...(readJson(join(dir, id, 'state.json')) as object), id } as RunState; } catch { return { id, status: 'unreadable' }; }
    })
    .sort((a, b) => b.id.localeCompare(a.id));
}

// Runs to resume in an AI tool. Multi-agent operation runs are left out: Moki runs them step by step (the Operations panel).
export const openRuns = (project: string, root = ROOT): RunState[] =>
  listRuns(project, root).filter((s) => !['completed', 'cancelled'].includes(s.status) && !s.operation);

function summaryOf(id: string, data: Record<string, unknown>, runs: RunState[]): ProjectSummary {
  return {
    id,
    name: String(data.name || id),
    description: String(data.description || ''),
    onboardingStatus: String(data.onboardingStatus || 'unknown'),
    deliverableLanguage: String(data.deliverableLanguage || 'en (default)'),
    runs: runs.length,
    openRuns: runs.filter((r) => !['completed', 'cancelled'].includes(r.status)).length,
    repository: linkedOf(data)?.path ?? '',
    ...linkedAway(data),
    linkedSkills: Array.isArray(data.linkedSkills) ? data.linkedSkills.filter((s): s is string => typeof s === 'string') : [],
    starter: data.starter === 'blank' || data.starter === 'minimal' ? data.starter : 'qa',
    tags: Array.isArray(data.tags) ? [...new Set(data.tags.filter((s): s is string => typeof s === 'string'))] : [],
    plugins: Array.isArray(data.plugins) ? PROJECT_PLUGINS.filter((p) => (data.plugins as unknown[]).includes(p)) : [],
    defaults: parseDefaults(data.defaults),
    startInstructions: typeof data.startInstructions === 'string' ? data.startInstructions.slice(0, START_INSTRUCTIONS_LIMIT) : '',
    cleanOutputsAfterContext: data.cleanOutputsAfterContext === true,
    notify: data.notify !== false,
    pinnedActivities: Array.isArray(data.pinnedActivities) ? [...new Set(data.pinnedActivities.filter((s): s is string => typeof s === 'string' && /^[a-z0-9][a-z0-9-]{0,59}$/.test(s)))] : [],
  };
}

export function projectSummary(id: string, root = ROOT): ProjectSummary {
  let data: Record<string, unknown> = {};
  try { data = readJson(join(projectsDir(root), id, 'project.json')) as Record<string, unknown>; } catch { /* listed but unreadable */ }
  return summaryOf(id, data, listRuns(id, root));
}

// ---- async twins: the desktop app's main process must not block on disk. Same results as
// listProjects / listRuns / projectSummary; the sync ones stay for the CLI, MCP and VS Code host.

// map with at most `limit` calls in flight; results keep the order of the items.
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

export const IO_LIMIT = 32;
const existsAsync = (path: string): Promise<boolean> => access(path).then(() => true, () => false);
const readJsonAsync = async (file: string): Promise<unknown> => JSON.parse(await readFile(file, 'utf8'));

export async function listProjectsAsync(root = ROOT): Promise<string[]> {
  const dir = projectsDir(root);
  const names = await readdir(dir).catch(() => [] as string[]);
  const ok = await mapLimit(names, IO_LIMIT, (d) => existsAsync(join(dir, d, 'project.json')));
  return names.filter((_, i) => ok[i]).sort();
}

export async function listRunsAsync(project: string, root = ROOT): Promise<RunState[]> {
  const dir = join(projectsDir(root), project, 'runs');
  const ids = await readdir(dir).catch(() => [] as string[]);
  const runs = await mapLimit(ids, IO_LIMIT, async (id): Promise<RunState | null> => {
    const file = join(dir, id, 'state.json');
    let text: string;
    try { text = await readFile(file, 'utf8'); } catch (e) { return ['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '') ? null : { id, status: 'unreadable' }; } // no state.json: not a run
    try { return { ...(JSON.parse(text) as object), id } as RunState; } catch { return { id, status: 'unreadable' }; }
  });
  return runs.filter((r): r is RunState => r !== null).sort((a, b) => b.id.localeCompare(a.id));
}

export async function projectSummaryAsync(id: string, root = ROOT): Promise<ProjectSummary> {
  let data: Record<string, unknown> = {};
  try { data = await readJsonAsync(join(projectsDir(root), id, 'project.json')) as Record<string, unknown>; } catch { /* listed but unreadable */ }
  return summaryOf(id, data, await listRunsAsync(id, root));
}

// The folder linked with the desktop app's "Choose my folder": the repositories[] entry marked linkedFolder.
// A workspace kept in a synced folder (Google Drive, OneDrive) opens on several computers, each with the folder in its
// own place: localPaths holds one path per computer name, localPath the last one linked (what older versions read).
// This computer uses its own path; without one, the first path recorded (on any computer) that exists here.
// writeBlocked: the entry says writeAllowed: false, so nothing is ever written there.
export interface LinkedFolder { path: string; writeBlocked: boolean }

// The name this computer is known by in localPaths. QA_MACHINE stands in for it in tests.
export const machineName = (): string => process.env.QA_MACHINE || hostname();
export const UNKNOWN_MACHINE = 'other';

const linkedEntry = (data: Record<string, unknown>): Record<string, unknown> | undefined => {
  const repos = Array.isArray(data.repositories) ? (data.repositories as Record<string, unknown>[]) : [];
  return repos.find((x) => x?.linkedFolder === true && typeof x.localPath === 'string' && x.localPath);
};
const pathsOf = (r: Record<string, unknown>): Record<string, string> => {
  const raw = r.localPaths && typeof r.localPaths === 'object' && !Array.isArray(r.localPaths) ? r.localPaths as Record<string, unknown> : {};
  return Object.fromEntries(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === 'string' && !!e[1]));
};
// Every path a project's repositories[] name on any computer (a folder recognized on whichever computer opens it).
export const repositoryPaths = (r: Record<string, unknown>): string[] =>
  [...new Set([typeof r.localPath === 'string' ? r.localPath : '', ...Object.values(pathsOf(r))].filter(Boolean))];

function linkedOf(data: Record<string, unknown>): LinkedFolder | null {
  const r = linkedEntry(data);
  if (!r) return null;
  const own = pathsOf(r)[machineName()];
  const path = own ?? repositoryPaths(r).find((p) => existsSync(p)) ?? '';
  return path ? { path, writeBlocked: r.writeAllowed === false } : null;
}

// Linked, but not on this computer: the path and the computer it was linked on, for "choose the folder here".
function linkedAway(data: Record<string, unknown>): { linkElsewhere?: { path: string; machine: string } } {
  const r = linkedEntry(data);
  if (!r || linkedOf(data)) return {};
  // A named computer before the unnamed earlier path, so the notice can say where.
  const others = Object.entries(pathsOf(r)).filter(([m]) => m !== machineName()).sort(([a], [b]) => Number(a === UNKNOWN_MACHINE) - Number(b === UNKNOWN_MACHINE));
  const [machine, path] = others.find(([, p]) => p === r.localPath) ?? others[0] ?? ['', String(r.localPath)];
  return { linkElsewhere: { path, machine: machine === UNKNOWN_MACHINE ? '' : machine } };
}

// The repositories[] after linking `folder` on this computer: the other computers' paths stay.
export function withLinkedFolder(repos: Record<string, unknown>[], folder: string): Record<string, unknown>[] {
  const machine = machineName();
  const current = repos.find((r) => r.linkedFolder === true);
  for (const r of repos) delete r.linkedFolder;
  // The folder linked on another computer is the same one, chosen here: its entry gets this computer's path.
  const away = current && !pathsOf(current)[machine] && !repositoryPaths(current).some((p) => existsSync(p)) ? current : undefined;
  const same = repos.find((r) => repositoryPaths(r).includes(folder)) ?? away;
  const entry = same ?? { name: basename(folder), purpose: 'Linked from the desktop app' };
  if (!same) repos.unshift(entry);
  placeHere(entry, folder);
  delete entry.alsoLinked;
  entry.linkedFolder = true;
  return repos;
}

// An entry's folder on this computer is `folder`: the other computers' paths stay. A path recorded before localPaths
// existed belongs to a computer whose name is unknown: it is kept as "other".
function placeHere(entry: Record<string, unknown>, folder: string): void {
  const paths = pathsOf(entry);
  if (typeof entry.localPath === 'string' && entry.localPath && entry.localPath !== folder && !Object.values(paths).includes(entry.localPath)) paths[UNKNOWN_MACHINE] = entry.localPath;
  Object.assign(entry, { localPath: folder, localPaths: { ...paths, [machineName()]: folder } });
}

// Every folder linked to a project, the main one first ("@folder" in the paths of a project: the AI starts there and its
// .claude is the project's), then the others ("@<name>", repositories[] entries marked alsoLinked), shown live in the
// tree too. here: the folder is on this computer (path is its place here); otherwise path is where it was linked.
export const MAIN_FOLDER = '@folder';
export interface ProjectFolder { key: string; name: string; path: string; main: boolean; here: boolean; writeBlocked: boolean; machine?: string }
const MAX_FOLDERS = 20;

export function foldersOf(data: Record<string, unknown>): ProjectFolder[] {
  const repos = Array.isArray(data.repositories) ? (data.repositories as Record<string, unknown>[]) : [];
  const main = linkedEntry(data);
  const extras = repos.filter((r) => r && r !== main && r.alsoLinked === true && typeof r.localPath === 'string' && r.localPath).slice(0, MAX_FOLDERS);
  const used = new Set([MAIN_FOLDER]);
  const keyOf = (r: Record<string, unknown>) => {
    const base = `@${slugify(String(r.name || basename(String(r.localPath)))) || 'pasta'}`;
    let key = base;
    for (let n = 2; used.has(key); n++) key = `${base}-${n}`;
    used.add(key);
    return key;
  };
  return [...(main ? [main] : []), ...extras].map((r, i) => {
    const own = pathsOf(r)[machineName()];
    const here = own ?? repositoryPaths(r).find((p) => existsSync(p));
    const away = here ? undefined : Object.entries(pathsOf(r)).filter(([m]) => m !== machineName() && m !== UNKNOWN_MACHINE)[0];
    return {
      key: i === 0 && main ? MAIN_FOLDER : keyOf(r), name: String(r.name || basename(String(r.localPath))), main: i === 0 && !!main,
      here: !!here, path: here ?? away?.[1] ?? String(r.localPath), writeBlocked: r.writeAllowed === false, ...(away ? { machine: away[0] } : {}),
    };
  });
}

export function linkedFolders(project: string, root = ROOT): ProjectFolder[] {
  try { return foldersOf(readJson(join(projectsDir(root), project, 'project.json')) as Record<string, unknown>); } catch { return []; }
}

// Another folder linked beside the main one (the first one linked is the main one). Linking one already listed
// makes it shown again; a folder linked on another computer and chosen here gets this computer's path.
export function withExtraFolder(repos: Record<string, unknown>[], folder: string, key?: string): Record<string, unknown>[] {
  const target = key ? entryOf(repos, key) : undefined;
  const entry = target ?? repos.find((r) => repositoryPaths(r).includes(folder));
  if (entry?.linkedFolder === true && !target) throw new Error('This folder is already the main folder of the project.');
  if (!entry && repos.filter((r) => r.alsoLinked === true).length >= MAX_FOLDERS) throw new Error(`A project takes up to ${MAX_FOLDERS + 1} folders.`);
  const made = entry ?? { name: basename(folder), purpose: 'Linked from the desktop app' };
  if (!entry) repos.push(made);
  placeHere(made, folder);
  if (made.linkedFolder !== true) made.alsoLinked = true;
  return repos;
}

// A linked folder no longer shown (its entry stays in repositories[], so what the project knows about it stays).
// The main one: the next folder, if any, becomes the main one.
export function withoutFolder(repos: Record<string, unknown>[], key: string): Record<string, unknown>[] {
  const entry = entryOf(repos, key);
  if (!entry) throw new Error('This folder is not linked to the project.');
  const wasMain = entry.linkedFolder === true;
  delete entry.linkedFolder;
  delete entry.alsoLinked;
  if (wasMain) { const next = repos.find((r) => r.alsoLinked === true); if (next) { delete next.alsoLinked; next.linkedFolder = true; } }
  return repos;
}

// The folder becomes the main one; the main one becomes one of the others.
export function withMainFolder(repos: Record<string, unknown>[], key: string): Record<string, unknown>[] {
  const entry = entryOf(repos, key);
  if (!entry) throw new Error('This folder is not linked to the project.');
  if (entry.linkedFolder === true) return repos;
  const main = repos.find((r) => r.linkedFolder === true);
  if (main) { delete main.linkedFolder; main.alsoLinked = true; }
  delete entry.alsoLinked;
  entry.linkedFolder = true;
  return repos;
}

// The repositories[] entry behind a folder's key.
function entryOf(repos: Record<string, unknown>[], key: string): Record<string, unknown> | undefined {
  const folders = foldersOf({ repositories: repos });
  const main = repos.find((r) => r.linkedFolder === true && typeof r.localPath === 'string' && r.localPath);
  const extras = repos.filter((r) => r !== main && r.alsoLinked === true && typeof r.localPath === 'string' && r.localPath);
  const ordered = [...(main ? [main] : []), ...extras];
  const at = folders.findIndex((f) => f.key === key);
  return at >= 0 ? ordered[at] : undefined;
}

export function linkedFolder(project: string, root = ROOT): LinkedFolder | null {
  try { return linkedOf(readJson(join(projectsDir(root), project, 'project.json')) as Record<string, unknown>); } catch { return null; }
}

export const projectRepository = (project: string, root = ROOT): string => linkedFolder(project, root)?.path ?? '';

// ---------------------------------------------------------------- installed skills and agents

// Names of the skill folders (<dir>/<name>/SKILL.md) in a skills directory.
export const skillFolders = (dir: string): string[] =>
  existsSync(dir) ? readdirSync(dir).filter((n) => existsSync(join(dir, n, 'SKILL.md'))).sort() : [];

// Names of the agent definitions (<dir>/<name>.md) in an agents directory.
export const agentFiles = (dir: string): string[] =>
  existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith('.md') && !n.startsWith('.')).map((n) => n.slice(0, -3)).sort() : [];

// Where one project's installed skills or agents live, as the AI is told: <linked folder>/.claude/<kind>, or workspace/projects/<id>/<kind>.
type Kind = 'skills' | 'agents';
const folderLabel = (project: string, repository: string, kind: Kind, workspace = 'workspace'): string =>
  repository ? `${repository.split(sep).join('/')}/.claude/${kind}` : `${workspace}/projects/${project}/${kind}`;

// `dir` on disk, `label` as written in requests and agents.
function projectFolder(project: string, kind: Kind, root: string): { dir: string; label: string } {
  const repo = linkedFolder(project, root)?.path ?? '';
  return { dir: repo ? join(repo, '.claude', kind) : join(projectsDir(root), project, kind), label: folderLabel(project, repo, kind, workspaceLabel(root)) };
}
export const projectSkillsDir = (project: string, root = ROOT) => projectFolder(project, 'skills', root);
export const projectAgentsDir = (project: string, root = ROOT) => projectFolder(project, 'agents', root);

// Codex and Gemini discover skills in <linked folder>/.agents/skills, not in .claude/skills.
// A project without a linked folder keeps the single workspace folder the request already names.
export function projectSkillTargets(project: string, root = ROOT): string[] {
  const primary = projectSkillsDir(project, root).dir;
  const repo = linkedFolder(project, root)?.path ?? '';
  return repo ? [primary, join(repo, '.agents', 'skills')] : [primary];
}

// Copies a skill that is already in .claude/skills into .agents/skills when that copy is missing.
// Does not overwrite a copy that is already there.
export function mirrorProjectSkills(project: string, root = ROOT): void {
  const repo = linkedFolder(project, root)?.path ?? '';
  if (!repo) return;
  const from = projectSkillsDir(project, root).dir;
  const to = join(repo, '.agents', 'skills');
  for (const name of skillFolders(from)) {
    const dest = join(to, name);
    if (existsSync(dest)) continue;
    mkdirSync(to, { recursive: true });
    cpSync(join(from, name), dest, { recursive: true });
  }
}
export const installedSkills = (project: string, root = ROOT): string[] => skillFolders(projectSkillsDir(project, root).dir);
export const installedAgents = (project: string, root = ROOT): string[] => agentFiles(projectAgentsDir(project, root).dir);

export interface AgentSpec {
  name: string; description: string; skills: { name: string; path: string }[];
  framework?: { root: string; project: string; workspace?: string }; // set when the agent uses Moki's own skills; workspace: its folder when not <root>/workspace
  contract?: AgentContract; // inputs, outputs, MCP servers and AI tool (for multi-agent operations)
}

// An agent in the Claude Code subagent format (plain Markdown any AI tool can follow).
// The skills list closes the agent to the skills chosen for it.
export function agentMarkdown({ name, description, skills, framework, contract }: AgentSpec): string {
  const summary = description.split('\n')[0].split(/(?<=[.!?])\s/)[0].slice(0, 300);
  return [
    '---', `name: ${name}`, `description: ${JSON.stringify(summary)}`, ...(contract ? contractLines(contract) : []), '---', '',
    description, '',
    '## Skills', '',
    skills.length ? 'Use only these skills (read the SKILL.md when one fits the task). Do not use or install any other skill; if the task needs one that is not listed, say so and stop.'
      : 'No skills are assigned. Follow the role and instructions above. Do not use or install skills; if the task needs one, say so and stop.', '',
    ...skills.map((s) => `- \`${s.name}\`: \`${s.path}\``), '',
    ...(framework ? [`The Moki skills follow \`${framework.root}/AGENTS.md\` for the project \`${framework.project}\`: its context, runs and approvals are in \`${framework.workspace ?? `${framework.root}/workspace`}/projects/${framework.project}/\`.`, ''] : []),
  ].join('\n');
}

// Creates workspace/projects/<id>/ from templates/project-context/ (also used by npm run new-project).
// A blank project leaves the QA context files out; the "plan" activity proposes its own.
export function createProject(id: string, name: string, root = ROOT, starter: Starter = 'qa'): ProjectSummary {
  if (!SLUG.test(id)) throw new Error('Project id: use lowercase letters, digits and single hyphens.');
  const target = join(projectsDir(root), id);
  if (existsSync(target)) throw new Error(`Project "${id}" already exists.`);
  if (existsSync(join(suspendedDir(root), id))) throw new Error(`Project "${id}" already exists (suspended).`);
  cpSync(join(root, 'templates', 'project-context'), target, { recursive: true });
  renameSync(join(target, 'gitignore.txt'), join(target, '.gitignore'));
  if (starter !== 'qa') rmSync(join(target, 'context'), { recursive: true, force: true });
  for (const dir of [...(starter === 'minimal' ? ['context'] : []), 'inbox', 'runs', 'temporary']) mkdirSync(join(target, dir), { recursive: true });
  const file = join(target, 'project.json');
  const data = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  const blank = starter !== 'qa' ? { starter, contextFiles: [] } : {};
  writeFileSync(file, `${JSON.stringify({ ...data, project: id, name: name.trim() || id, ...blank }, null, 2)}\n`);
  return projectSummary(id, root);
}

export const slugify = (name: string): string => name.normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

// ---------------------------------------------------------------- tags

// A tag shares context between projects: the confirmed context (context/) of every
// project with the tag, plus each file marked with it. Catalog in workspace/tags.json;
// a project's tags in project.json "tags"; its files' tags in <project>/tags.json.
export interface Tag { id: string; name: string; color: string; description: string }
export interface SharedSource { project: string; name: string; whole: boolean; paths: string[] } // whole: the project has the tag
export interface SharedTag { tag: Tag; sources: SharedSource[] }
export interface ContextChoice { own: string[]; shared: SharedTag[] } // what an activity may read, before the user's exclusions

export const TAG_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#64748b'];
const tagsFile = (root: string) => join(workspaceDir(root), 'tags.json');
const fileTagsFile = (project: string, root: string) => join(projectsDir(root), project, 'tags.json');
const writeJson = (file: string, data: unknown) => { mkdirSync(join(file, '..'), { recursive: true }); writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`); };
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);

export function listTags(root = ROOT): Tag[] {
  let data: { tags?: unknown } = {};
  try { data = readJson(tagsFile(root)) as { tags?: unknown }; } catch { /* no catalog yet */ }
  const list = Array.isArray(data.tags) ? (data.tags as Partial<Tag>[]) : [];
  return list.filter((t) => typeof t?.id === 'string' && SLUG.test(t.id) && typeof t.name === 'string')
    .map((t, i) => ({ id: t.id!, name: t.name!, color: typeof t.color === 'string' && /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : TAG_COLORS[i % TAG_COLORS.length], description: String(t.description ?? '') }));
}

// Creates the tag (id from the name) or updates the one with `id`. A new name that matches an existing tag returns it.
export function saveTag(input: { id?: string; name: string; color?: string; description?: string }, root = ROOT): Tag {
  const name = String(input.name ?? '').trim().slice(0, 40);
  if (!name) throw new Error('Tag name is required.');
  const tags = listTags(root);
  const id = input.id ? String(input.id) : slugify(name);
  if (!SLUG.test(id)) throw new Error('Tag name: use at least one letter or digit.');
  const old = tags.find((t) => t.id === id);
  if (!input.id && old) return old;
  if (input.id && !old) throw new Error('Unknown tag.');
  const color = input.color && /^#[0-9a-f]{6}$/i.test(input.color) ? input.color : old?.color ?? TAG_COLORS[tags.length % TAG_COLORS.length];
  const tag: Tag = { id, name, color, description: String(input.description ?? old?.description ?? '').slice(0, 300) };
  writeJson(tagsFile(root), { tags: old ? tags.map((t) => (t.id === id ? tag : t)) : [...tags, tag] });
  return tag;
}

// Removes the tag from the catalog, from every project and from every file.
export function removeTag(id: string, root = ROOT): void {
  writeJson(tagsFile(root), { tags: listTags(root).filter((t) => t.id !== id) });
  for (const project of listProjects(root)) {
    if (projectSummary(project, root).tags.includes(id)) setProjectTags(project, projectSummary(project, root).tags.filter((t) => t !== id), root);
    const files = fileTags(project, root);
    for (const [path, ids] of Object.entries(files)) if (ids.includes(id)) setFileTags(project, path, ids.filter((t) => t !== id), root);
  }
}

const knownTags = (ids: unknown, root: string): string[] => {
  const known = new Set(listTags(root).map((t) => t.id));
  return [...new Set(strings(ids).filter((id) => known.has(id)))];
};

export function setProjectTags(project: string, ids: unknown, root = ROOT): string[] {
  const file = join(projectsDir(root), project, 'project.json');
  const data = readJson(file) as Record<string, unknown>;
  const tags = knownTags(ids, root);
  writeJson(file, { ...data, tags });
  return tags;
}

// Tags of the project's files, keyed by path relative to the project folder ("/" separators).
export function fileTags(project: string, root = ROOT): Record<string, string[]> {
  let data: { files?: unknown } = {};
  try { data = readJson(fileTagsFile(project, root)) as { files?: unknown }; } catch { /* nothing tagged */ }
  const files = data.files && typeof data.files === 'object' ? (data.files as Record<string, unknown>) : {};
  return Object.fromEntries(Object.entries(files).map(([path, ids]) => [path, strings(ids)]).filter(([, ids]) => ids.length));
}

// A relative path inside the project, normalized to "/", that is an existing file (not project.json or tags.json).
export function projectFilePath(project: string, path: string, root = ROOT): string {
  const rel = String(path ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
  const parts = rel.split('/');
  if (!rel || rel.includes('\0') || rel.startsWith('/') || /^[a-zA-Z]:/.test(rel) || parts.some((p) => p === '..' || p === '.' || p === '')) throw new Error('Invalid path.');
  if (rel === 'project.json' || rel === 'tags.json') throw new Error('This file cannot be tagged.');
  if (!isFile(join(projectsDir(root), project, ...parts))) throw new Error('File not found in the project.');
  return rel;
}

export function setFileTags(project: string, path: string, ids: unknown, root = ROOT): string[] {
  const files = fileTags(project, root);
  const rel = String(path).replace(/\\/g, '/');
  const tags = knownTags(ids, root);
  if (tags.length) files[projectFilePath(project, rel, root)] = tags;
  else delete files[rel]; // untagging also works for a file that is gone
  writeJson(fileTagsFile(project, root), { files });
  return tags;
}

// A file or folder moved or renamed inside the project: its tags (and, for a folder, the tags of
// everything in it) follow the new path. Nothing tagged under the old path: nothing is written.
export function moveFileTags(project: string, from: string, to: string, root = ROOT): void {
  const files = fileTags(project, root);
  const moved = (path: string) => (path === from ? to : path.startsWith(`${from}/`) ? to + path.slice(from.length) : null);
  if (!Object.keys(files).some((path) => moved(path) !== null)) return;
  writeJson(fileTagsFile(project, root), { files: Object.fromEntries(Object.entries(files).map(([path, ids]) => [moved(path) ?? path, ids])) });
}

const contextFilesOf = (project: string, root: string): string[] => {
  const dir = join(projectsDir(root), project, 'context');
  const walk = (d: string): string[] => (existsSync(d) ? readdirSync(d).sort().flatMap((n) => {
    const full = join(d, n);
    return statSync(full).isDirectory() ? walk(full) : [full];
  }) : []);
  return walk(dir).map((f) => `${workspaceLabel(root)}/projects/${project}/${f.slice(join(projectsDir(root), project).length + 1).split(sep).join('/')}`);
};

// What an activity of `project` may read: its own context files, and, for each of its tags,
// the context of the other projects with the tag and the files tagged with it elsewhere.
export function contextChoice(project: string, root = ROOT): ContextChoice {
  const own = contextFilesOf(project, root);
  const mine = projectSummary(project, root).tags;
  const catalog = listTags(root);
  const others = listProjects(root).filter((p) => p !== project).map((p) => ({ summary: projectSummary(p, root), files: fileTags(p, root) }));
  const shared = mine.flatMap((id): SharedTag[] => {
    const tag = catalog.find((t) => t.id === id);
    if (!tag) return [];
    const sources = others.flatMap(({ summary, files }): SharedSource[] => {
      const whole = summary.tags.includes(id);
      const tagged = Object.entries(files).filter(([path, ids]) => ids.includes(id) && isFile(join(projectsDir(root), summary.id, ...path.split('/'))))
        .map(([path]) => `${workspaceLabel(root)}/projects/${summary.id}/${path}`);
      const paths = [...new Set([...(whole ? contextFilesOf(summary.id, root) : []), ...tagged])];
      return paths.length || whole ? [{ project: summary.id, name: summary.name, whole, paths }] : [];
    });
    return sources.length ? [{ tag, sources }] : [];
  });
  return { own, shared };
}

// ---------------------------------------------------------------- files

// Accepts paths typed or dragged into a terminal ("quoted", 'quoted', escaped spaces).
export function cleanPath(raw: string): string {
  let p = raw.trim();
  if ((p.startsWith('"') && p.endsWith('"')) || (p.startsWith("'") && p.endsWith("'"))) p = p.slice(1, -1);
  if (process.platform !== 'win32') p = p.replace(/\\ /g, ' ');
  if (p.startsWith('~')) p = join(process.env.HOME || process.env.USERPROFILE || '', p.slice(1));
  // Git Bash style /c/Users/... on Windows
  if (process.platform === 'win32' && /^\/[a-zA-Z]\//.test(p)) p = `${p[1]}:${p.slice(2)}`;
  return resolve(p);
}

export const isFile = (p: string): boolean => existsSync(p) && statSync(p).isFile();

// Copies a file into the project inbox without overwriting; returns repo-relative path.
export function copyToInbox(project: string, source: string, root = ROOT): string {
  const inbox = join(projectsDir(root), project, 'inbox');
  mkdirSync(inbox, { recursive: true });
  if (resolve(source).startsWith(resolve(inbox))) return `${workspaceLabel(root)}/projects/${project}/inbox/${basename(source)}`;
  const ext = extname(source);
  const stem = basename(source, ext);
  let name = basename(source);
  for (let i = 1; existsSync(join(inbox, name)); i++) name = `${stem}-${i}${ext}`;
  copyFileSync(source, join(inbox, name));
  return `${workspaceLabel(root)}/projects/${project}/inbox/${name}`;
}

// ---------------------------------------------------------------- requests

export interface Request {
  project: string;
  activity: ActivityKey;
  files?: string[];
  note?: string;
  run?: string;
  language?: string;
  // Agent to act as: its name and its file (relative to the framework folder).
  agent?: { name: string; path: string };
  repository?: string; // folder linked to the project
  skills?: string[]; // installed for this project (installedSkills)
  agents?: string[]; // installed for this project (installedAgents)
  description?: string; // the project's goal, for the setup activity
  globalSkills?: { name: string; path: string }[]; // global skills linked to the project, with their SKILL.md
  available?: { skills: string[]; agents: string[] }; // what the plan activity may recommend (global skills, usable agents)
  shared?: { tag: string; project: string; paths: string[] }[]; // other projects' files shared through tags and kept by the user
  excluded?: string[]; // this project's context files the user left out of the activity
  references?: string[]; // project or linked-folder files the user mentioned with @ for this request (checked by the service)
  root?: string; // the framework whose activities/ and workspace library hold the activity (tests use another)
  workspace?: string; // workspaceLabel: "workspace", or the folder of another workspace
  skill?: string; // the skill named by the project panel's "Use a skill" start
  skillPath?: string; // where that skill's SKILL.md is, when it is not Moki's own (skills/<name>/SKILL.md): a project's or a global skill
}

function promptHead(project: string, workspace: string, repository: string): string[] {
  const parts = [`Follow AGENTS.md. Project: ${project}.`];
  if (workspace !== 'workspace') {
    parts.push(`Workspace folder: ${workspace}. Every path that AGENTS.md and the skills write as workspace/... is inside this folder, not in this repository's workspace/ folder;`
      + ` paths recorded inside state.json and project files keep the workspace/... form. Run the npm helper commands with the environment variable QA_WORKSPACE=${workspace}.`);
  }
  if (repository) parts.push(`Linked folder (the system's repository): ${repository}.`);
  // The other folders linked beside it: the person's code to read and build on (the main one is where the AI starts).
  const others = project ? linkedFolders(project).filter((f) => !f.main && f.here) : [];
  if (others.length) parts.push(`Other linked folders: ${others.map((f) => `${f.name} (${f.path})`).join('; ')}.`);
  parts.push('Look in context/ first: it prevails when it disagrees with another folder. Then prefer inbox/, notes/, runs/ and temporary/. Other folders of this project, and a file the person points to, stay available.');
  return parts;
}

// A skill or agent of the project as the start prompt names it (scripts/lib/project-items.ts, ProjectItem).
export interface StartItem { kind: 'skill' | 'agent'; name: string; path: string; description: string; missing?: boolean }
const START_ITEMS_LIMIT = 40; // more than this and only names are listed (the folders hold the rest)
const START_DESCRIPTION_LIMIT = 140;

function startItemLines(items: StartItem[], project: string, repository: string, workspace: string): string[] {
  const long = items.length > START_ITEMS_LIMIT;
  const shown = long ? items.slice(0, START_ITEMS_LIMIT) : items;
  const line = (i: StartItem) => {
    if (long) return i.name;
    const text = i.description.length > START_DESCRIPTION_LIMIT ? `${i.description.slice(0, START_DESCRIPTION_LIMIT - 1).trimEnd()}…` : i.description;
    return `${i.name} (${i.path})${text ? `: ${text}` : ''}`;
  };
  const more = (kind: 'skills' | 'agents') => (long ? ` Others of this project are in ${folderLabel(project, repository, kind, workspace)}: read the folder when the task needs one.` : '');
  const skills = shown.filter((i) => i.kind === 'skill');
  const agents = shown.filter((i) => i.kind === 'agent');
  return [
    ...(skills.length ? [`Skills of this project: read the SKILL.md before acting when the task fits one, and follow its procedure and approval gates: ${skills.map(line).join('; ')}.${more('skills')}`] : []),
    ...(agents.length ? [`Agents of this project: when I ask for one, or the task fits it, read its file and follow it, using only the skills it lists: ${agents.map(line).join('; ')}.${more('agents')}`] : []),
  ];
}

// What the project panel's ▶ and "Use in the terminal" send: a skill, an agent or files of the project, as one short request
// to type into an AI that is already open (pasted, never submitted) or to open a new one with. No shared context from tags and
// no run of its own: the Call dialog is where those are reviewed.
export type InvokeTarget = { kind: 'skill' | 'agent'; name: string; path: string } | { kind: 'file'; paths: string[] };
export function buildInvokePrompt({ project, target, language = 'English', repository = '', workspace = 'workspace' }: {
  project: string; target: InvokeTarget; language?: string; repository?: string; workspace?: string;
}): string {
  const parts = promptHead(project, workspace, repository);
  if (target.kind === 'file') {
    if (!target.paths.length) throw new Error('Choose at least one file.');
    parts.push(`Read ${target.paths.join(', ')} and use ${target.paths.length > 1 ? 'them' : 'it'} as context for what I ask next.`);
  } else if (target.kind === 'skill') parts.push(`Use the ${target.name} skill: read ${target.path} and follow its procedure and approval gates.`);
  else parts.push(`Act as the ${target.name} agent: read ${target.path} and follow it.`);
  const evolved = evolvedSkillsNote();
  if (evolved) parts.push(evolved);
  parts.push(`Talk to me in ${language}.`);
  return parts.join(' ');
}

// What an AI opened in the project without a choice starts with, when its defaults are not a single activity
// without files (that one starts as its own request, like any activity): the agents, skills and activities set
// for the project and its instructions; then the AI says in a line or two what is set up and what it needs, and
// waits. Operations run step by step in terminals of their own, so they are not part of it ('' = nothing set).
// `chat`: the context of the app's chat (desktop/chat.ts), given apart from the person's messages: it always names
// the project, and the AI answers each message instead of announcing itself and waiting.
export function buildStartPrompt({ project, defaults, instructions = '', language = 'English', repository = '', workspace = 'workspace', globalSkills = [], items = [], root = ROOT, chat = false }: {
  project: string; defaults: ProjectDefault[]; instructions?: string; language?: string; repository?: string; workspace?: string;
  globalSkills?: { name: string; path: string }[]; items?: StartItem[]; root?: string; chat?: boolean;
}): string {
  const agents = defaults.flatMap((d) => (d.kind === 'agent' ? listAgents(root).filter((a) => a.name === d.id && isUsableAgent(a)) : []));
  const skills = defaults.flatMap((d) => {
    if (d.kind !== 'skill') return [];
    if (existsSync(join(root, 'skills', d.id, 'SKILL.md'))) return [`${d.id} (skills/${d.id}/SKILL.md)`];
    const global = globalSkills.find((g) => g.name === d.id);
    return [global ? `${d.id} (${global.path})` : d.id];
  });
  const activities = defaults.flatMap((d) => {
    const def = d.kind === 'activity' ? getActivity(d.id, root) : undefined;
    return def && def.target.kind !== 'operation' && def.target.kind !== 'moki' ? [def] : [];
  });
  const text = instructions.trim();
  // The project's skills and agents the defaults do not already name: the AI knows they exist and where they are.
  const named = new Set(defaults.filter((d) => d.kind === 'skill' || d.kind === 'agent').map((d) => `${d.kind}:${d.id}`));
  const known = items.filter((i) => !i.missing && !named.has(`${i.kind}:${i.name}`));
  if (!chat && !agents.length && !skills.length && !activities.length && !text && !known.length) return '';
  const parts = promptHead(project, workspace, repository);
  if (agents.length === 1) parts.push(`Act as the ${agents[0].name} agent: read ${agents[0].path} and follow it.`);
  else if (agents.length > 1) parts.push(`This project's agents: ${agents.map((a) => `${a.name} (${a.path})`).join(', ')}. For each request act as the one that fits, or ask me which.`);
  if (skills.length) parts.push(`Use these skills whenever they fit, following each one's procedure and approval gates: ${skills.join(', ')}.`);
  parts.push(...startItemLines(known, project, repository, workspace));
  if (activities.length) {
    parts.push(`This project's activities, to follow when I ask for one: ${activities.map((a) => `"${a.label}"${a.files === 'required' ? ' (it needs files: ask me for them)' : ''}: ${activityRequest(a, [], project)}`).join(' ')}`);
  }
  if (text) parts.push(`Instructions for this project: ${text.replace(/([^.!?])$/, '$1.')}`);
  parts.push(chat
    ? `This is the chat of the Moki app: answer each of my messages here, loading only what you need of the project context.\n${CHAT_ANSWER_GUIDE}\n`
    :'Load only what you need of the project context. Then say in one or two lines what is set up here and what you need from me to start (for example the files or the log), and wait for it: do not start any work before that.');
  const evolved = evolvedSkillsNote(root);
  if (evolved) parts.push(evolved);
  parts.push(`Talk to me in ${language}.`);
  return parts.join(' ');
}

// Where a skill's text is: the version approved in this workspace (scripts/lib/evolution.ts), else Moki's own.
export const skillFile = (name: string, root = ROOT): string => activeLabel({ kind: 'skill', name, builtin: true }, root) ?? `skills/${name}/SKILL.md`;
// The skills evolved in this workspace, for a request that may use one by its name only (an activity, an agent).
export function evolvedSkillsNote(root = ROOT): string {
  const list = evolvedSkills(root);
  return list.length ? `Skills evolved in this workspace: read their current version instead of the installed one: ${list.map((s) => `${s.name} → ${s.path}`).join('; ')}.` : '';
}

export function buildPrompt({ project, activity, files = [], note = '', run = '', language = 'English', agent, repository = '', skills = [], agents = [], description = '', globalSkills = [], available, shared = [], excluded = [], references = [], root = ROOT, workspace = 'workspace', skill = '', skillPath = '' }: Request): string {
  // Resolve an activity's agent here too, so the terminal menu and the app ask for the same role.
  const definition = getActivity(activity, root);
  if (!agent && definition?.target.kind === 'agent') {
    const name = currentAgentName(definition.target.name);
    const own = listAgents(root).find((a) => a.name === name && isUsableAgent(a));
    if (!own) throw new Error(`The ${name} agent is not available yet.`);
    agent = { name: own.name, path: own.path };
  }
  const list = files.length ? files.join(', ') : '';
  const parts = promptHead(project, workspace, repository);
  if (agent) parts.push(`Act as the ${agent.name} agent: read ${agent.path} and follow it.`);
  switch (activity) {
    case 'open':
      parts.push('Use the project-context skill to load this project\'s context, summarize in a few lines what is known and what is missing, and ask me what I need.');
      if (list) parts.push(`Files available for this session: ${list}.`);
      break;
    case 'context':
      parts.push('Use the project-context skill: load the project context, show what is known and what is missing, and continue the onboarding if needed.');
      if (list) parts.push(`Documents to use: ${list}.`);
      break;
    case 'setup':
      parts.push(`Use the project-context skill to prepare this project for its goal: ${description.trim() ? JSON.stringify(description.trim()) : 'the description in project.json (ask me for it if it is empty)'}.`
        + `${repository ? ' Look at the linked folder first.' : ''} Propose how to adapt the context files and which of the available skills fit;`
        + ` write the proposals to ${workspace}/projects/${project}/proposed-updates.md and wait for my approval before changing context/. Do not install skills: I install them from the app.`);
      if (list) parts.push(`Documents to use: ${list}.`);
      break;
    case 'plan': {
      const dir = `${workspace}/projects/${project}`;
      const names = (l: string[] = []) => (l.length ? l.join(', ') : 'none');
      parts.push(`Use the project-context skill to plan this blank project ("Plan a blank project" procedure). Read ${dir}/plan.json first.`
        + ` If it has "approved": true, create only the folders and contextFiles it lists inside the project, without overwriting existing files (confirmed answers only); list context files in context/index.md and project.json contextFiles, and stop.`
        + ` Otherwise: the goal is ${description.trim() ? JSON.stringify(description.trim()) : 'the description in project.json (ask me for it if it is empty)'}.${repository ? ' Look at the linked folder first.' : ''}`
        + ' Interview me one question at a time about what the project needs: goal, description, technologies, team, folders, and what to link (repository, skills, agents, knowledge sources, inbox documents).'
        + ` Then write the plan to ${dir}/proposed-updates.md and the recommendation to ${dir}/plan.json, recommending only these names - skills: ${names(available?.skills)}; agents: ${names(available?.agents)}; skills I still need go in searchSkills as search terms.`
        + ' Stop and tell me to review the plan in the app. Do not create proposed folders or context files, install or link anything before I approve it there.');
      if (list) parts.push(`Documents to use: ${list}.`);
      break;
    }
    case 'skill': {
      const name = skill.trim();
      if (!name) throw new Error('Using a skill needs its name.');
      parts.push(`Use the ${name} skill: read ${skillPath.trim() || skillFile(name, root)} and follow its procedure and approval gates.`);
      break;
    }
    case 'call':
      // Just the AI with the project: no activity, and nothing recorded unless the person then asks for one.
      parts.push('This is a plain call, not an activity: read the project context you need with the project-context skill, briefly, and wait for my request.'
        + ' Do not start a run, follow a skill procedure or write files on your own. If I then ask for an activity or a deliverable, follow its skill, and its run starts then.');
      break;
    case 'talk':
      // Only with an agent (the "Act as" line above): a conversation, so nothing runs or is written on its own.
      if (!agent) throw new Error('Talking needs an agent: choose one.');
      parts.push('I want to talk an idea through with you: this is a conversation, not an activity. Do not start a run, follow a skill procedure or write files unless I ask.'
        + ' Read only the project context you need to answer.' + (note.trim() ? '' : ' Ask me what I have in mind.'));
      break;
    case 'resume':
      parts.push(`Resume run ${run}: read ${workspace}/projects/${project}/runs/${run}/state.json first, summarize where we stopped and continue from the current step.`);
      break;
    default: {
      // A builtin or library activity: its own text (activities.ts).
      const def = definition;
      if (!def || def.target.kind === 'moki') throw new Error(`Unknown activity "${String(activity)}"`);
      if (def.target.kind === 'operation') throw new Error(`The activity "${def.label}" starts the operation ${def.target.name}: start it from the Operations panel of the project.`);
      parts.push(activityRequest(def, files, project));
    }
  }
  if (skills.length) parts.push(`Skills installed for this project (read ${folderLabel(project, repository, 'skills', workspace)}/<name>/SKILL.md when one fits the task): ${skills.join(', ')}.`);
  if (globalSkills.length) parts.push(`Global skills linked to this project (read the SKILL.md when one fits the task): ${globalSkills.map((s) => `${s.name} (${s.path})`).join(', ')}.`);
  if (agents.length) parts.push(`Agents defined for this project (when I ask for one, follow ${folderLabel(project, repository, 'agents', workspace)}/<name>.md and use only the skills it lists): ${agents.join(', ')}.`);
  const sources = shared.filter((s) => s.paths.length);
  if (sources.length) {
    parts.push(`Shared context I authorize for this activity, through project tags (read-only files of other projects; cite the source project of anything you use; never write in those projects; new knowledge for this project goes to ${workspace}/projects/${project}/proposed-updates.md, not to context/): ${sources.map((s) => `tag ${s.tag}, project ${s.project}: ${s.paths.join(', ')}`).join('; ')}.`
      + " Read nothing else from other projects. Record these files in the run's state.json under contextSources.");
  }
  if (excluded.length) parts.push(`Do not use these files of this project in this activity: ${excluded.join(', ')}.`);
  if (references.length) parts.push(`Files I point you to as context for this request (read them; do not change them unless I ask): ${references.join(', ')}.`);
  // The person's markers (Settings › Markers): what each icon on a comment or passage means.
  if (existsSync(join(workspaceDir(root), MARKERS_FILE)) && readMarkers(workspaceDir(root)).length) parts.push(markersForAi(`${workspace}/${MARKERS_FILE}`));
  if (note.trim()) parts.push(`Additional instructions: ${note.trim().replace(/([^.!?])$/, '$1.')}`);
  const evolved = evolvedSkillsNote(root);
  if (evolved) parts.push(evolved);
  parts.push(`Talk to me in ${language}.`);
  return parts.join(' ');
}

// ---------------------------------------------------------------- AI tools

// Where a command is, resolved in JS like `which` (POSIX) and `where` (Windows) do, with no process per lookup:
// the first PATH folder that has a file with that name (Windows: plus a PATHEXT extension, unless the name has one);
// a folder never counts, and on POSIX the file must be executable. `env` and `platform` are parameters for tests.
function pathCandidates(command: string, env: NodeJS.ProcessEnv, platform: string): string[] {
  const win = platform === 'win32';
  const exts = win ? (env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean) : [''];
  const names = win && !exts.some((e) => command.toLowerCase().endsWith(e.toLowerCase())) ? exts.map((e) => command + e) : [command];
  if (/[\\/]/.test(command)) return names; // a path, not a name: no PATH search
  const dirs = (env.PATH ?? env.Path ?? '').split(win ? ';' : ':').map((d) => (win ? d.trim().replace(/^"(.*)"$/, '$1') : d)).filter(Boolean);
  return dirs.flatMap((d) => names.map((n) => join(d, n)));
}

export function which(command: string, env: NodeJS.ProcessEnv = process.env, platform: string = process.platform): string | null {
  for (const file of pathCandidates(command, env, platform)) {
    try {
      if (!statSync(file).isFile()) continue;
      if (platform !== 'win32') accessSync(file, constants.X_OK);
      return file;
    } catch { /* not here */ }
  }
  return null;
}

// Same lookup without blocking the app's main process (the desktop checks several tools at once).
export async function whichAsync(command: string, env: NodeJS.ProcessEnv = process.env, platform: string = process.platform): Promise<string | null> {
  const files = pathCandidates(command, env, platform);
  const ok = await mapLimit(files, 16, (file) => stat(file).then((s) => s.isFile() && (platform === 'win32' || access(file, constants.X_OK).then(() => true, () => false)), () => false));
  const i = ok.findIndex(Boolean);
  return i < 0 ? null : files[i];
}

// Node.js (with npm), for the tools installed through npm. Fixed here; run only after the user types y (desktop/run-tool.ts).
// winget on Windows, Homebrew where it is installed; elsewhere the instructions only: distro packages need sudo and may be
// older than the tools need. winget asks for its own agreements and the MSI for elevation.
export const NODE_INSTALL = { docs: 'https://nodejs.org/en/download', windows: 'winget install --id OpenJS.NodeJS.LTS --exact --source winget', brew: 'brew install node' };

const shellPlan = (cmd: string, platform: string) => (platform === 'win32'
  ? { file: 'powershell.exe', args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', cmd], shown: cmd }
  : { file: '/bin/sh', args: ['-c', cmd], shown: cmd });

// What the terminal tab runs to install a tool, after the user types y (null: instructions only).
export function installPlan(tool: ToolKey, platform: string = process.platform): { file: string; args: string[]; shown: string } | null {
  const i = TOOLS[tool].install;
  const cmd = platform === 'win32' ? i?.windows : i?.posix;
  return cmd ? shellPlan(cmd, platform) : null;
}

// What installs Node.js here (null: the instructions only). `find` is a parameter for tests.
export function nodeInstallPlan(platform: string = process.platform, find: (command: string) => string | null = which): { file: string; args: string[]; shown: string } | null {
  if (platform === 'win32') return find('winget') ? shellPlan(NODE_INSTALL.windows, platform) : null;
  return find('brew') ? shellPlan(NODE_INSTALL.brew, platform) : null;
}

export async function detectToolsAsync(env: NodeJS.ProcessEnv = process.env, platform: string = process.platform): Promise<Record<ToolKey, boolean>> {
  const found = await Promise.all(Object.entries(TOOLS).map(async ([key, t]): Promise<[string, boolean]> => [key, t.command ? Boolean(await whichAsync(t.command, env, platform)) : true]));
  return Object.fromEntries(found) as Record<ToolKey, boolean>;
}

export function detectTools(): Record<ToolKey, boolean> {
  return Object.fromEntries(Object.entries(TOOLS).map(([key, t]) => [key, t.command ? Boolean(which(t.command)) : true])) as Record<ToolKey, boolean>;
}

const nodeRequire = createRequire(import.meta.url);

// clip.exe, started from the desktop app, waits forever for a console that a windowed process does not have.
// The app then stays on "Opening…" and never shows what happened. Electron's own clipboard returns immediately.
function electronClipboard(text: string): boolean {
  try {
    const electron = nodeRequire('electron') as { clipboard?: { writeText?: (value: string) => void } } | string;
    const write = typeof electron === 'object' ? electron.clipboard?.writeText : undefined;
    if (typeof write !== 'function') return false;
    write(text);
    return true;
  } catch { return false; }
}

export function copyToClipboard(text: string): boolean {
  if (electronClipboard(text)) return true;
  const attempts: [string, string[]][] = process.platform === 'win32' ? [['clip', []]]
    : process.platform === 'darwin' ? [['pbcopy', []]]
      : [['wl-copy', []], ['xclip', ['-selection', 'clipboard']], ['xsel', ['--clipboard', '--input']]];
  // clip.exe reads UTF-16LE (with BOM) correctly; other tools take UTF-8.
  const input = process.platform === 'win32' ? Buffer.from(`\uFEFF${text}`, 'utf16le') : Buffer.from(text, 'utf8');
  for (const [cmd, args] of attempts) {
    const r = spawnSync(cmd, args, { input, timeout: 4000, windowsHide: true });
    if (r.status === 0) return true;
  }
  return false;
}

// On Windows, tools installed as .cmd shims receive their arguments through
// cmd.exe, which corrupts non-ASCII text (ç, ã, é...). In that case the full
// request is written to a UTF-8 file inside the project and the tool gets a
// short ASCII instruction to read it. Elsewhere the prompt is passed as-is.
export function windowsSafePrompt(prompt: string, project: string, root = ROOT, platform: string = process.platform): string {
  if (platform !== 'win32' || /^[\x20-\x7e]*$/.test(prompt)) return prompt;
  const dir = join(projectsDir(root), project, 'temporary');
  mkdirSync(dir, { recursive: true });
  const name = `request-${new Date().toISOString().replace(/[:.]/g, '-')}.md`;
  writeFileSync(join(dir, name), `${prompt}\n`, 'utf8');
  return `Follow AGENTS.md. Project: ${project}. Your request is in the file ${workspaceLabel(root)}/projects/${project}/temporary/${name} (UTF-8 text). Read it and follow it exactly.`;
}

// Windows shells (.cmd shims) need the prompt as a single quoted argument.
export function launchTool(tool: ToolKey, prompt: string, cwd = ROOT): ChildProcess {
  const t = TOOLS[tool];
  if (!t.command || !t.args) throw new Error(`${t.label} cannot be launched from the terminal.`);
  const args = tool === 'codex' ? ['--no-daemon', ...t.args(prompt)] : t.args(prompt);
  if (process.platform === 'win32') {
    const quoted = args.map((a) => `"${String(a).replace(/"/g, "'").replace(/%/g, ' percent')}"`).join(' ');
    return spawn(`${t.command} ${quoted}`, { cwd, stdio: 'inherit', shell: true });
  }
  return spawn(t.command, args, { cwd, stdio: 'inherit' });
}

// ---------------------------------------------------------------- preferences

const prefsFile = (root = ROOT): string => join(workspaceDir(root), '.qa-preferences.json');

export interface Prefs { project?: string; language?: string; tool?: string }

export function loadPrefs(root = ROOT): Prefs {
  try { return JSON.parse(readFileSync(prefsFile(root), 'utf8')) as Prefs; } catch { return {}; }
}

export function savePrefs(prefs: Prefs, root = ROOT): void {
  try { mkdirSync(workspaceDir(root), { recursive: true }); writeFileSync(prefsFile(root), JSON.stringify(prefs, null, 2)); } catch { /* optional */ }
}
