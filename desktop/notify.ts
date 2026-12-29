// Notices about work that ends while the person looks elsewhere: an AI answered in a chat, an activity's run ended or
// waits, an operation's step delivered, waits or failed. The main process finds them (chat answers as they end; runs by
// comparing what each project's runs were the last time with what they are now) and keeps only those the person wants
// (the kind's preference, the project's switch); the window decides whether it is on screen, words it and plays the sound.

import type { RunState } from '../scripts/lib/core.ts';
import { isOperationRun } from '../scripts/lib/operation-runs.ts';
import type { NotifySound, Preferences } from '../scripts/lib/preferences.ts';

export type NoticeKind = 'chat' | 'activity' | 'operation';
export interface Notice {
  kind: NoticeKind;
  sound: Exclude<NotifySound, 'off'>;
  project: string;
  projectName: string;
  here: boolean; // in the workspace the window shows: a click can open it
  state: string; // chat: 'answered' | 'failed'; activity: the run's status; operation: the step visit's status
  label: string; // the chat's title, the run's title, or "operation · step"
  detail: string; // the start of the answer, or the error
  chat?: { id: string; tool: string };
  run?: string;
}
export interface RunChange { kind: 'activity' | 'operation'; run: string; state: string; label: string }

const PREF: Record<NoticeKind, 'notifyChat' | 'notifyActivities' | 'notifyOperations'> = { chat: 'notifyChat', activity: 'notifyActivities', operation: 'notifyOperations' };
// The states worth a notice; the others (in progress, ready, running, cancelled by the person) are not.
const RUN_STATES = new Set(['completed', 'awaiting-approval', 'awaiting-input', 'blocked']);
const VISIT_STATES = new Set(['done', 'awaiting-approval', 'failed']);

// The sound of a notice of this kind, or null when the person turned it off (the kind, or this project).
export function noticeSound(kind: NoticeKind, prefs: Pick<Preferences, typeof PREF[NoticeKind]>, projectOn: boolean): Notice['sound'] | null {
  const sound = prefs[PREF[kind]];
  return projectOn && sound !== 'off' ? sound : null;
}

// What changed in a project's runs since `seen` (run id, or run id + step slot, to its status). The first look at a
// project (seen undefined) only records: work that ended before Moki looked is not news.
export function runChanges(seen: Map<string, string> | undefined, runs: RunState[]): { changes: RunChange[]; seen: Map<string, string> } {
  const next = new Map<string, string>();
  const changes: RunChange[] = [];
  const changed = (key: string, state: string) => seen !== undefined && seen.get(key) !== state;
  for (const run of runs) {
    if (isOperationRun(run)) {
      for (const v of run.visits) {
        const key = `${run.id}\0${v.slot}`;
        next.set(key, v.status);
        if (VISIT_STATES.has(v.status) && changed(key, v.status)) {
          const step = run.steps.find((s) => s.id === v.step);
          changes.push({ kind: 'operation', run: run.id, state: v.status, label: `${run.operation.name} · ${step?.name || step?.agent || v.step}` });
        }
      }
      continue;
    }
    const status = String(run.status);
    next.set(run.id, status);
    if (RUN_STATES.has(status) && changed(run.id, status)) {
      changes.push({ kind: 'activity', run: run.id, state: status, label: String(run.title || run.skill || run.workflow || run.id) });
    }
  }
  return { changes, seen: next };
}
