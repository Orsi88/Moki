// What the live view of an operation run shows at a glance, from the run alone (nothing is guessed): how far it got,
// how long it has taken, how many rounds, and - once it completed - the medals it earned. Pure, so it is tested.

// Only what the summary reads of a run (api.ts OperationRun has more): kept here, so this file stands alone.
interface Visit { step: string; status: string; round: number; attempts?: number }
interface OperationRun { status: string; createdAt: string; updatedAt: string; steps: unknown[]; visits: Visit[]; approvals: { decision: string }[] }

export type MedalId = 'first-try' | 'no-rework' | 'all-approved' | 'pace';
export interface Medal { id: MedalId; icon: string; detail?: string }
export interface RunSummary { done: number; total: number; percent: number; elapsedMs: number; rounds: number; medals: Medal[] }

export function runSummary(run: OperationRun, now = Date.now()): RunSummary {
  const ended = ['completed', 'cancelled'].includes(run.status);
  const doneSteps = new Set(run.visits.filter((v) => v.status === 'done').map((v) => v.step));
  // The steps of the path: the ones reached so far while it runs (a branch not taken is not owed), all of them before.
  const reached = new Set(run.visits.map((v) => v.step));
  const total = Math.max(1, ended ? reached.size || run.steps.length : Math.max(reached.size, Math.min(run.steps.length, reached.size + 1)));
  const done = Math.min(doneSteps.size, total);
  const percent = run.status === 'completed' ? 100 : Math.round((done / total) * 100);
  const end = ended ? Date.parse(run.updatedAt) : now;
  const elapsedMs = Math.max(0, end - Date.parse(run.createdAt));
  const rounds = run.visits.reduce((m, v) => Math.max(m, v.round), 0);
  const medals: Medal[] = [];
  if (run.status === 'completed' && run.visits.length) {
    if (!run.visits.some((v) => v.status === 'failed' || (v.attempts ?? 0) > 0)) medals.push({ id: 'first-try', icon: '🥇' });
    if (run.visits.every((v) => v.round === 1)) medals.push({ id: 'no-rework', icon: '🔁' });
    if (run.approvals.some((a) => a.decision === 'approved') && !run.approvals.some((a) => a.decision === 'rejected')) medals.push({ id: 'all-approved', icon: '✅' });
    medals.push({ id: 'pace', icon: '⏱️', detail: duration(elapsedMs) });
  }
  return { done, total, percent, elapsedMs, rounds, medals };
}

// 45 s, 12 min, 2 h 05 min.
export function duration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  return `${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60)).padStart(2, '0')} min`;
}

// One cat of the library per agent, always the same for the same agent.
export function avatarOf(key: string, cats: readonly { id: string }[]): string {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return cats.length ? cats[h % cats.length].id : '';
}
