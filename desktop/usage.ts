// Numbers for the status bar, as in Orca: how much of each AI plan is used (Claude
// Code and Codex, asked to each provider with the login the tool saved on this
// computer) and the memory of the computer, of Moki itself and, apart, of the terminals of each project.
// The logins are only read here and sent to their own provider; the UI never sees them.

import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { freemem, homedir, totalmem } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { memoryKbByPid, type ReadSmaps } from './proc-memory.ts';
import { which } from '../scripts/lib/core.ts';

const run = promisify(execFile);
const C_LOCALE = { ...process.env, LC_ALL: 'C', LANG: 'C' };

export interface PlanWindow { label: string; percent: number; resetsAt: number | null }
// state: ok, signed-out (the active account has no login), expired (the provider refused it) or unavailable (error says why).
export type PlanState = 'ok' | 'signed-out' | 'expired' | 'unavailable';
export interface PlanUsage { tool: 'claude' | 'codex'; label: string; windows: PlanWindow[]; state: PlanState; error?: string }
// bytes is the figure of the status bar (kind): PSS on Linux, private bytes on Windows, RSS elsewhere; rssBytes is always the RSS.
export type MemoryKind = 'pss' | 'private' | 'rss';
export interface ProjectMemory { project: string; bytes: number; rssBytes: number; sessions: { id: string; bytes: number; rssBytes: number }[] } // a session is one terminal tab
// Moki's own processes by role: the main process, each kind of window, the GPU process and the rest of Chromium.
export type AppProcessKind = 'main' | 'window' | 'notes' | 'search' | 'gpu' | 'other';
export type WindowKind = 'window' | 'notes' | 'search';
export interface AppGroup { kind: AppProcessKind; bytes: number; count: number } // bytes in the bar's measure (kind)
// app: Moki itself (appGroups: by role); tools: everything the terminal tabs started (shells and AI tools), listed in projects.
// The two are measured the same way and never added into one number.
export interface MemoryUsage { total: number; used: number; app: number; appRss: number; kind: MemoryKind; appGroups: AppGroup[]; tools: number; projects: ProjectMemory[] }

// '5h', '7d', '30d' from a window length in seconds.
export const windowLabel = (seconds: number): string => (seconds % 86400 === 0 ? `${seconds / 86400}d` : `${Math.round(seconds / 3600)}h`);

const pct = (n: unknown): number | null => (typeof n === 'number' && Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : null);
const time = (v: unknown): number | null => {
  const ms = typeof v === 'number' ? (v < 1e10 ? v * 1000 : v) : typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isFinite(ms) ? ms : null;
};

type Json = Record<string, any>; // provider answers, read defensively field by field

// Claude's /api/oauth/usage: every limit of the plan in limits[] (session, weekly, weekly of one model...).
export function claudeWindows(data: Json): PlanWindow[] {
  const limits: Json[] = Array.isArray(data.limits) ? data.limits
    : [{ group: 'session', percent: data.five_hour?.utilization, resets_at: data.five_hour?.resets_at },
      { group: 'weekly', percent: data.seven_day?.utilization, resets_at: data.seven_day?.resets_at }];
  return limits.flatMap((l) => {
    const percent = pct(l?.percent);
    if (percent === null) return [];
    const base = l.group === 'session' ? '5h' : l.group === 'weekly' ? '7d' : String(l.group ?? l.kind ?? '');
    const model = l.scope?.model?.display_name;
    return [{ label: model ? `${base} ${model}` : base, percent, resetsAt: time(l.resets_at) }];
  });
}

// Codex's /backend-api/wham/usage: a primary and an optional secondary window, each with its length.
export function codexWindows(data: Json): PlanWindow[] {
  return [data.rate_limit?.primary_window, data.rate_limit?.secondary_window].flatMap((w: Json | null | undefined) => {
    const percent = pct(w?.used_percent);
    if (!w || percent === null) return [];
    return [{ label: typeof w.limit_window_seconds === 'number' ? windowLabel(w.limit_window_seconds) : '', percent, resetsAt: time(w.reset_at) }];
  });
}

// stale: the access token's time passed and a refresh token is there - Claude renews it the next time it runs, so a
// refusal then is not an expired login. 'unknown': macOS, another account (its login is in the keychain).
async function claudeToken(): Promise<{ token: string; stale: boolean } | 'unknown' | null> {
  const dir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
  let raw = await readFile(join(dir, '.credentials.json'), 'utf8').catch(() => '');
  // The keychain item below is the default profile's: for another account (desktop/ai-accounts.ts) it would show
  // the wrong plan, so there the usage is left unavailable rather than guessed.
  if (!raw && process.platform === 'darwin' && !process.env.CLAUDE_CONFIG_DIR) {
    raw = await run('security', ['find-generic-password', '-s', 'Claude Code-credentials', '-w'], { timeout: 5000 }).then((r) => r.stdout, () => '');
  }
  if (!raw && process.platform === 'darwin' && process.env.CLAUDE_CONFIG_DIR) return 'unknown';
  try {
    const oauth = (JSON.parse(raw) as Json).claudeAiOauth;
    return oauth?.accessToken ? { token: oauth.accessToken, stale: Boolean(oauth.refreshToken) && typeof oauth.expiresAt === 'number' && oauth.expiresAt < Date.now() } : null;
  } catch { return null; }
}

// null: no login file (signed out); 'key': logged in with an API key, which has no plan to show.
async function codexAuth(): Promise<{ token: string; account?: string } | 'key' | null> {
  let data: Json;
  try { data = JSON.parse(await readFile(join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'auth.json'), 'utf8')) as Json; } catch { return null; }
  return data.tokens?.access_token ? { token: data.tokens.access_token, account: data.tokens.account_id } : 'key';
}

class Expired extends Error {}

async function getJson(url: string, headers: Record<string, string>): Promise<Json> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
  if (res.status === 401 || res.status === 403) throw new Expired('The login of this tool expired. Open it once to sign in again.');
  if (!res.ok) throw new Error(`The provider answered ${res.status}.`);
  return res.json() as Promise<Json>;
}

// The tools logged in with a subscription show their plan. The active account of an installed tool without a login
// shows as signed out (it used to disappear); an API key (no plan) and a tool not installed show nothing.
async function fetchPlans(): Promise<PlanUsage[]> {
  const [claude, codex] = await Promise.all([claudeToken(), codexAuth()]);
  const ask = async (tool: PlanUsage['tool'], label: string, load: () => Promise<PlanWindow[]>, stale = false): Promise<PlanUsage> => {
    try { return { tool, label, windows: await load(), state: 'ok' }; } catch (e) {
      if (e instanceof Expired && stale) return { tool, label, windows: [], state: 'unavailable', error: 'The usage shows again after the AI renews its login, the next time it opens.' };
      return { tool, label, windows: [], state: e instanceof Expired ? 'expired' : 'unavailable', error: e instanceof Error ? e.message : String(e) };
    }
  };
  const signedOut = (tool: PlanUsage['tool'], label: string): PlanUsage[] => (which(tool) ? [{ tool, label, windows: [], state: 'signed-out' }] : []);
  return Promise.all([
    ...(claude && claude !== 'unknown' ? [ask('claude', 'Claude', async () => claudeWindows(await getJson('https://api.anthropic.com/api/oauth/usage', {
      Authorization: `Bearer ${claude.token}`, 'anthropic-beta': 'oauth-2025-04-20',
    })), claude.stale)] : claude === 'unknown' || process.env.ANTHROPIC_API_KEY ? [] : signedOut('claude', 'Claude')),
    ...(codex && codex !== 'key' ? [ask('codex', 'Codex', async () => codexWindows(await getJson('https://chatgpt.com/backend-api/wham/usage', {
      Authorization: `Bearer ${codex.token}`, 'User-Agent': 'codex-cli', ...(codex.account ? { 'ChatGPT-Account-Id': codex.account } : {}),
    })))] : codex === 'key' ? [] : signedOut('codex', 'Codex')),
  ]);
}

// The providers limit how often usage is asked; the status bar polls often, so answers are kept a while.
const PLAN_TTL = 5 * 60_000;
// Kept per account of each AI: choosing another one (desktop/ai-accounts.ts) asks again.
let plans: { at: number; account: string; value: Promise<PlanUsage[]> } | null = null;
export function planUsage(refresh = false): Promise<PlanUsage[]> {
  const account = `${process.env.CLAUDE_CONFIG_DIR ?? ''}|${process.env.CODEX_HOME ?? ''}`;
  if (!plans || refresh || plans.account !== account || Date.now() - plans.at > PLAN_TTL) plans = { at: Date.now(), account, value: fetchPlans() };
  return plans.value;
}

// "pid ppid kilobytes" per line (ps on macOS/Linux, the same columns from PowerShell on Windows); kilobytes is the RSS
// (working set). Windows adds a fourth column, the private bytes in kilobytes (privateKb).
export function parseProcesses(out: string): Map<number, { ppid: number; kb: number; privateKb?: number }> {
  const rows = new Map<number, { ppid: number; kb: number; privateKb?: number }>();
  for (const line of out.split(/\r?\n/)) {
    const [pid, ppid, kb, privateKb] = line.trim().split(/\s+/).map(Number);
    if (!Number.isInteger(pid) || !Number.isInteger(ppid)) continue;
    rows.set(pid, { ppid, kb: Number.isFinite(kb) ? kb : 0, ...(Number.isFinite(privateKb) ? { privateKb } : {}) });
  }
  return rows;
}

// A process and everything it started (the shell, the AI tool, its helpers), once each; only the ones in rows.
export function treePids(rows: Map<number, { ppid: number; kb: number }>, root: number): number[] {
  const children = new Map<number, number[]>();
  for (const [pid, { ppid }] of rows) children.set(ppid, [...(children.get(ppid) ?? []), pid]);
  const seen = new Set<number>();
  const queue = [root];
  for (let pid = queue.pop(); pid !== undefined; pid = queue.pop()) {
    if (seen.has(pid)) continue;
    seen.add(pid);
    queue.push(...(children.get(pid) ?? []));
  }
  return [...seen].filter((pid) => rows.has(pid));
}

// RSS of that tree.
export function treeBytes(rows: Map<number, { ppid: number; kb: number }>, root: number): number {
  return treePids(rows, root).reduce((kb, pid) => kb + (rows.get(pid)?.kb ?? 0), 0) * 1024;
}

async function readProcesses(): Promise<string> {
  try {
    if (process.platform !== 'win32') return (await run('ps', ['-A', '-o', 'pid=,ppid=,rss='], { env: C_LOCALE, timeout: 5000, maxBuffer: 10 << 20 })).stdout;
    return (await run('powershell.exe', ['-NoProfile', '-Command',
      'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId) $([math]::Round($_.WorkingSetSize / 1KB)) $([math]::Round($_.PrivatePageCount / 1KB))" }'],
    { timeout: 10_000, maxBuffer: 10 << 20, windowsHide: true })).stdout;
  } catch { return ''; }
}

// Keeps the answer of load() for ttl ms (the status bar can ask more than once in a few seconds).
export function ttlCache<T>(load: () => Promise<T>, ttl: number, now: () => number = Date.now): () => Promise<T> {
  let last: { at: number; value: Promise<T> } | null = null;
  return () => {
    if (!last || now() - last.at >= ttl) last = { at: now(), value: load() };
    return last.value;
  };
}

const processes = ttlCache(readProcesses, 2500);

// Memory the system can still give out: free memory alone hides the reclaimable cache on Linux and macOS.
async function available(): Promise<number> {
  if (process.platform === 'linux') {
    const kb = /^MemAvailable:\s*(\d+)\s*kB/m.exec(await readFile('/proc/meminfo', 'utf8').catch(() => ''))?.[1];
    if (kb) return Number(kb) * 1024;
  }
  if (process.platform === 'darwin') {
    const free = /free percentage:\s*(\d+)%/.exec(await run('memory_pressure', ['-Q'], { env: C_LOCALE, timeout: 2000 }).then((r) => r.stdout, () => ''))?.[1];
    if (free) return (totalmem() * Number(free)) / 100;
  }
  return freemem();
}

// One Electron process: its pid, working set (RSS) in kB, private bytes in kB (Windows only) and role.
export interface AppProcess { pid: number; kb: number; privateKb?: number; kind?: AppProcessKind }
export interface MemoryOptions { platform?: NodeJS.Platform; readSmaps?: ReadSmaps; ps?: () => Promise<string> } // injectable for tests

// app: Electron's own processes (app.getAppMetrics), which the terminals are not part of; a plain number is their
// RSS in bytes when the pids are not known. On Linux the memory of those processes and of every terminal tree is
// PSS (see proc-memory.ts) so the bar does not mix measures; on Windows they are the private bytes; macOS keeps the RSS.
export async function memoryUsage(terminals: { id: string; pid: number; project: string }[], app: number | AppProcess[], opts: MemoryOptions = {}): Promise<MemoryUsage> {
  const platform = opts.platform ?? process.platform;
  const kind: MemoryKind = platform === 'linux' ? 'pss' : platform === 'win32' ? 'private' : 'rss';
  const [out, free] = await Promise.all([terminals.length ? (opts.ps ?? processes)() : Promise.resolve(''), available()]);
  const rows = parseProcesses(out);
  const trees = terminals.map((t) => ({ ...t, pids: treePids(rows, t.pid) }));
  const appProcs = typeof app === 'number' ? [] : app;
  const appRss = typeof app === 'number' ? app : appProcs.reduce((sum, p) => sum + p.kb * 1024, 0);
  // pid -> kB of the bar's measure, only when it is not the RSS. A process whose PSS or private bytes are unknown counts its RSS.
  let kbOf = new Map<number, number>();
  if (kind !== 'rss') {
    const all = new Map<number, number>(appProcs.map((p) => [p.pid, kind === 'private' ? p.privateKb ?? p.kb : p.kb]));
    for (const { pids } of trees) for (const pid of pids) { const r = rows.get(pid); all.set(pid, (kind === 'private' ? r?.privateKb ?? r?.kb : r?.kb) ?? 0); }
    kbOf = kind === 'pss' ? await memoryKbByPid([...all].map(([pid, kb]) => ({ pid, kb })), opts.readSmaps) : all;
  }
  const measure = (pids: number[], rss: number) => (kind === 'rss' ? rss : pids.reduce((kb, pid) => kb + (kbOf.get(pid) ?? 0), 0) * 1024);
  const byProject = new Map<string, ProjectMemory>();
  for (const { id, pid, project, pids } of trees) {
    const p = byProject.get(project) ?? { project, bytes: 0, rssBytes: 0, sessions: [] };
    const rssBytes = treeBytes(rows, pid);
    const bytes = measure(pids, rssBytes);
    p.bytes += bytes;
    p.rssBytes += rssBytes;
    p.sessions.push({ id, bytes, rssBytes });
    byProject.set(project, p);
  }
  const projects = [...byProject.values()].sort((a, b) => b.bytes - a.bytes);
  for (const p of projects) p.sessions.sort((a, b) => b.bytes - a.bytes);
  const total = totalmem();
  const appBytes = kind !== 'rss' && appProcs.length ? measure(appProcs.map((p) => p.pid), appRss) : appRss;
  const groups = appGroups(appProcs, (p) => measure([p.pid], p.kb * 1024));
  return { total, used: Math.max(0, total - free), app: appBytes, appRss, kind, appGroups: groups, tools: projects.reduce((n, p) => n + p.bytes, 0), projects };
}

const KIND_ORDER: AppProcessKind[] = ['main', 'window', 'notes', 'search', 'gpu', 'other'];

// Moki's processes grouped by role, in a fixed order; bytesOf gives each process in the bar's measure.
export function appGroups(procs: AppProcess[], bytesOf: (p: AppProcess) => number): AppGroup[] {
  const groups = new Map<AppProcessKind, AppGroup>();
  for (const p of procs) {
    const k = p.kind ?? 'other';
    const g = groups.get(k) ?? { kind: k, bytes: 0, count: 0 };
    g.bytes += bytesOf(p);
    g.count += 1;
    groups.set(k, g);
  }
  return KIND_ORDER.flatMap((k) => groups.get(k) ?? []);
}
