// Running a multi-agent operation in a project: one run folder (runs/<id>/),
// one step at a time. Each time a step runs is a visit with its own slot ("s2",
// then "s2-2" when a loop brings it back): the agent (in a terminal of its AI tool,
// told its role in the operation) reads the request and the files of the visit before it, delivers in
// outputs/<slot>/ and, when done, writes handoff/<slot>.md, with "outcome: <result>"
// when its agent declares results. Moki sees a visit as done when its handoff and
// its declared outputs are there; then it follows the arrow of the result (or the
// arrow without one), starts the next step or waits for the user's approval (an
// approval arrow, or an agent that executes through an MCP). The user decides when
// no arrow fits the result, and when a step would run more than maxRounds times.
// While the agent waits for an answer in its terminal it writes waiting/<slot>.md
// (the question): the run waits for the user. Pausing lets the running visit finish.
// A visit whose terminal closes before its handoff fails (the run is blocked) until the
// user tries it again, accepts what it delivered (accept: it counts as done) or ends the
// operation (finish, naming the final deliverable among its files). Rejecting a step waiting for approval runs the step before it
// again with the user's reasons, or ends the operation. Every change of the run is a
// line of logs/events.log. The run keeps the board as it was (positions, lanes).
// A running step whose terminal is gone (closed, or Moki restarted) can be reopened
// in a new one, with the question it was waiting on and the user's answer.

import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { nowStamp } from './repo.mjs';
import { nextLink, startOf, stepRole, type Operation, type OperationAgent, type OperationLane, type OperationLink } from './operations.ts';
import type { McpServer } from './mcp.ts';

export type VisitStatus = 'awaiting-approval' | 'ready' | 'running' | 'done' | 'failed' | 'cancelled';
export interface RunStep {
  id: string; agent: string; name: string; file: string; // the agent and its file (relative to the framework root, or absolute)
  inputs: string[]; outputs: string[]; outcomes: string[]; executes: string[]; // MCP servers it executes through
  lane: string; ai: string;
  role?: string; // what the step does in this operation (its role, or the lane under its card)
  servers?: McpServer[]; // the MCP servers of its agent the project had on when the run started (only ${VARIABLE} references, no values)
  x?: number; y?: number; // its card on the board when the run started
}
export interface Visit {
  slot: string; step: string; round: number; from: string; // the visit before ('' for the first)
  gate: string; map: Record<string, string>; // of the arrow taken into it
  status: VisitStatus; outcome?: string; question?: string; terminal?: string; startedAt?: string; finishedAt?: string;
  error?: string; attempts?: number; // why it failed; how many times it was tried again
  notes?: string; // the user's reasons, when a rejection sent the work back to this step
  waitingSince?: string; arrived?: string[]; // a files arrow: since when it waits, and the inbox files that arrived (project paths)
  resume?: { question: string; answer: string }; // reopened in a new terminal: what it was waiting on, and the user's answer
}
// What the run waits for the user to decide: which arrow to follow, or whether to go past the limit of rounds.
export interface Decision { kind: 'path' | 'limit'; from: string; outcome?: string; options: { to: string; when: string }[] }
export interface OperationRun {
  schemaVersion: '1'; id: string; project: string; workflow: string; operation: { id: string; name: string };
  createdAt: string; updatedAt: string; status: string; currentStep: string; completedSteps: string[];
  pending: { id: string; description: string }[]; approvals: { step: string; decision: string; at: string; by?: string; notes?: string }[];
  inputs: { path: string; description?: string }[]; results: object[]; artifacts: string[];
  steps: RunStep[]; links: OperationLink[]; maxRounds: number; visits: Visit[]; decision: Decision | null; ended: boolean; paused: boolean;
  lanes?: OperationLane[]; // the board's lanes when the run started
}

// What the user gives when starting: the AI of each step, answers to the initial form (text and inbox files), the general context.
export interface RunRequest {
  tools: Record<string, string>;
  answers: { step: string; input: string; text: string; files: string[] }[];
  context: string;
  background?: string; // what the agents should know to understand, never content of a deliverable
}

const now = () => new Date().toISOString();
const stateFile = (dir: string) => join(dir, 'state.json');
export const readRun = (dir: string): OperationRun => JSON.parse(readFileSync(stateFile(dir), 'utf8')) as OperationRun;
const writeRun = (dir: string, run: OperationRun) => { run.updatedAt = now(); writeFileSync(stateFile(dir), `${JSON.stringify(run, null, 2)}\n`, 'utf8'); };
export const isOperationRun = (state: unknown): state is OperationRun => Boolean(state && typeof state === 'object' && Array.isArray((state as OperationRun).visits) && (state as OperationRun).operation);
const stepOf = (run: OperationRun, id: string) => run.steps.find((s) => s.id === id) as RunStep;
const current = (run: OperationRun) => run.visits[run.visits.length - 1];
// One line in logs/events.log for each change of the run.
const logEvent = (dir: string, text: string) => { try { appendFileSync(join(dir, 'logs', 'events.log'), `${now()} ${text}\n`, 'utf8'); } catch { /* the run goes on without its log */ } };

// The operation's conversation (chat.jsonl): what happened, what the agent asked and what the user answered or decided,
// one message per line, for the run screen to show in one place. The text is the agent's or the user's own words (or a
// file, a result, an error); the screen words the rest from the kind, in the user's language.
export type ChatKind = 'started' | 'question' | 'answer' | 'done' | 'waiting' | 'approved' | 'arrived' | 'rejected' | 'decision' | 'decided'
  | 'failed' | 'retried' | 'reopened' | 'accepted' | 'paused' | 'resumed' | 'ended' | 'cancelled' | 'log';
export interface ChatMessage { at: string; kind: ChatKind; slot?: string; text?: string; files?: string[] }
const say = (dir: string, m: Omit<ChatMessage, 'at'>) => { try { appendFileSync(join(dir, 'chat.jsonl'), `${JSON.stringify({ at: now(), ...m })}\n`, 'utf8'); } catch { /* the run goes on without it */ } };
// After a visit ended: what the run waits on now, said once.
const announce = (dir: string, run: OperationRun) => {
  const next = current(run);
  if (run.ended) say(dir, { kind: 'ended' });
  else if (run.decision) say(dir, { kind: 'decision', slot: run.decision.from, text: run.decision.outcome });
  else if (next?.status === 'awaiting-approval') say(dir, { kind: 'waiting', slot: next.slot });
};
// The conversation of a run; a run from before it shows its log instead.
export function runChat(dir: string, max = 300): ChatMessage[] {
  const file = join(dir, 'chat.jsonl');
  if (!existsSync(file)) return runEvents(dir, max).map((line) => ({ at: line.slice(0, line.indexOf(' ')), kind: 'log' as const, text: line.slice(line.indexOf(' ') + 1) }));
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).slice(-max).flatMap((l) => { try { return [JSON.parse(l) as ChatMessage]; } catch { return []; } });
}

// The run's overall status, from its last visit (the persistence protocol's vocabulary, plus "paused").
function settle(run: OperationRun): void {
  const last = current(run);
  run.completedSteps = run.visits.filter((v) => v.status === 'done').map((v) => v.slot);
  run.currentStep = run.ended ? '' : last?.slot ?? '';
  run.pending = [
    ...(last?.question && last.status === 'running' ? [{ id: `${last.slot}-question`, description: last.question }] : []),
    ...(run.decision ? [{ id: `${run.decision.from}-${run.decision.kind}`, description: run.decision.kind === 'path' ? 'Choose the next step' : 'Go past the limit of rounds?' }] : []),
  ];
  if (run.status === 'cancelled') return;
  if (run.ended) run.status = 'completed';
  else if (last?.status === 'failed') run.status = 'blocked';
  else if (last?.status === 'running') run.status = last.question ? 'awaiting-input' : 'in-progress';
  else if (run.decision) run.status = 'awaiting-input';
  else if (run.paused) run.status = 'paused';
  else if (last?.status === 'awaiting-approval') run.status = 'awaiting-approval';
  else run.status = 'in-progress';
}

// A step waits for the user before it starts after an approval arrow, or when its agent executes through an MCP.
const needsApproval = (step: RunStep, gate: string) => gate === 'approval' || gate === 'files' || step.executes.length > 0;
// A files arrow goes on QUIET_MS after the last file arrived, so a batch (five scanned pages) starts the step once.
export const QUIET_MS = 30_000;
// The files of the project's inbox (the run folder is <project>/runs/<id>) changed after a moment, with when.
function inboxSince(dir: string, since: string): { path: string; at: number }[] {
  const inbox = join(dir, '..', '..', 'inbox');
  const from = Date.parse(since);
  if (!existsSync(inbox)) return [];
  return readdirSync(inbox, { withFileTypes: true }).filter((e) => e.isFile() && !e.name.startsWith('.'))
    .map((e) => ({ path: `inbox/${e.name}`, at: statSync(join(inbox, e.name)).mtimeMs })).filter((f) => f.at > from)
    .sort((a, b) => a.path.localeCompare(b.path));
}

function visit(run: OperationRun, stepId: string, from: Visit | undefined, link?: OperationLink): Visit {
  const round = run.visits.filter((v) => v.step === stepId).length + 1;
  const step = stepOf(run, stepId);
  const v: Visit = { slot: round === 1 ? stepId : `${stepId}-${round}`, step: stepId, round, from: from?.slot ?? '', gate: link?.gate ?? '', map: link?.map ?? {}, status: 'ready' };
  if (needsApproval(step, v.gate)) v.status = 'awaiting-approval';
  if (v.gate === 'files') v.waitingSince = now();
  run.visits.push(v);
  return v;
}

export function createOperationRun(projectDir: string, project: string, op: Operation, agents: (OperationAgent & { file: string; servers?: McpServer[] })[], order: string[], req: RunRequest): OperationRun {
  const runs = join(projectDir, 'runs');
  let id = `${nowStamp()}-op-${op.id}`.slice(0, 120);
  for (let i = 2; existsSync(join(runs, id)); i++) id = `${nowStamp()}-op-${op.id}-${i}`;
  const dir = join(runs, id);
  for (const sub of ['inputs', 'outputs', 'handoff', 'waiting', 'logs']) mkdirSync(join(dir, sub), { recursive: true });

  const laneOf = (x: number) => {
    let left = 0;
    for (const l of op.lanes) { if (x < left + l.width) return l.name; left += l.width; }
    return '';
  };
  const steps: RunStep[] = order.map((sid) => {
    const step = op.steps.find((s) => s.id === sid);
    const agent = agents.find((a) => a.key === step?.agent);
    if (!step || !agent) throw new Error(`Step ${sid}: its agent is not available.`);
    const ai = req.tools[sid] ?? '';
    if (!ai) throw new Error(`Choose the AI of ${agent.name}.`);
    return {
      id: sid, agent: agent.name, name: agent.name, file: agent.file, inputs: agent.inputs, outputs: agent.outputs, outcomes: agent.outcomes ?? [],
      executes: agent.mcps.filter((m) => m.mode === 'execute').map((m) => m.name), lane: laneOf(step.x + 105), ai, // the lane under the middle of its card
      servers: agent.servers ?? [], x: step.x, y: step.y, role: stepRole(op, step) || undefined,
    };
  });

  // The request every step reads first.
  const lines = [`# ${op.name}`, '', '## What the user wants', '', req.context.trim() || '(nothing added)', '',
    ...(req.background?.trim() ? ['## Background for the agents', '', 'To understand the request only: never put it in a deliverable.', '', req.background.trim(), ''] : [])];
  const files: string[] = [];
  for (const s of steps) {
    const answers = req.answers.filter((a) => a.step === s.id);
    if (!answers.length) continue;
    lines.push(`## For ${s.role ? `${s.role} (${s.name})` : s.name}`, '');
    for (const a of answers) {
      lines.push(`### ${a.input}`, '', a.text.trim() || '(no text)', '');
      for (const f of a.files) { lines.push(`- File: \`workspace/projects/${project}/${f}\``); files.push(f); }
      if (a.files.length) lines.push('');
    }
  }
  writeFileSync(join(dir, 'inputs', 'request.md'), `${lines.join('\n')}\n`, 'utf8');

  const created = now();
  const run: OperationRun = {
    schemaVersion: '1', id, project, workflow: `operation-${op.id}`, operation: { id: op.id, name: op.name },
    createdAt: created, updatedAt: created, status: 'in-progress', currentStep: '', completedSteps: [],
    pending: [], approvals: [], inputs: [{ path: `workspace/projects/${project}/runs/${id}/inputs/request.md`, description: 'Request and answers to the initial form' },
      ...[...new Set(files)].map((f) => ({ path: `workspace/projects/${project}/${f}`, description: 'Attached when the operation started' }))],
    results: [], artifacts: [], steps, links: op.links.filter((l) => order.includes(l.from) && order.includes(l.to)), maxRounds: op.maxRounds,
    visits: [], decision: null, ended: false, paused: false, lanes: op.lanes.map((l) => ({ ...l })),
  };
  visit(run, startOf(op), undefined);
  settle(run);
  writeRun(dir, run);
  logEvent(dir, `started ${op.name}`);
  announce(dir, run);
  appendFileSync(join(projectDir, 'activity-log.md'), `| ${created.slice(0, 10)} | operation: ${op.name} | ${id} | ${run.status} |\n`);
  return run;
}

// Every file a visit delivered (relative to its outputs folder).
function delivered(dir: string, slot: string): string[] {
  const out = join(dir, 'outputs', slot);
  if (!existsSync(out)) return [];
  return readdirSync(out, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
    .map((e) => join(e.parentPath ?? (e as unknown as { path: string }).path, e.name).slice(out.length + 1).split(/[\\/]/).join('/'));
}
const matches = (pattern: string, file: string) => {
  const name = file.split('/').pop() ?? file;
  const re = new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`, 'i');
  return re.test(name);
};
export const missingOutputs = (dir: string, run: OperationRun, v: Visit): string[] => stepOf(run, v.step).outputs.filter((o) => !delivered(dir, v.slot).some((f) => matches(o, f)));
const finished = (dir: string, run: OperationRun, v: Visit) => existsSync(join(dir, 'handoff', `${v.slot}.md`)) && !missingOutputs(dir, run, v).length;
// "outcome: approved" (or "result:" / "resultado:") in the handoff, when its agent declares results.
const outcomeIn = (text: string, outcomes: string[]): string => {
  const m = text.match(/^\s*(?:\*\*)?(?:outcome|result|resultado)(?:\*\*)?\s*:\s*(.+)$/im);
  const said = m?.[1].replace(/[*`_]/g, '').trim().toLowerCase() ?? '';
  return outcomes.find((o) => o.toLowerCase() === said) ?? '';
};

// After a visit ends: the arrow of its result (or the one without), or a decision for the user, or the end.
function follow(run: OperationRun, done: Visit): void {
  const step = stepOf(run, done.step);
  const out = run.links.filter((l) => l.from === done.step);
  if (!out.length) { run.ended = true; return; }
  const link = nextLink(run.links, done.step, done.outcome ?? '');
  if (!link) {
    // A result with no arrow (and none without a result): ends there if the result is known, else the user picks.
    if (done.outcome && step.outcomes.length) { run.ended = true; return; }
    run.decision = { kind: 'path', from: done.slot, outcome: done.outcome, options: out.map((l) => ({ to: l.to, when: l.when })) };
    return;
  }
  if (run.visits.filter((v) => v.step === link.to).length >= run.maxRounds) {
    run.decision = { kind: 'limit', from: done.slot, outcome: done.outcome, options: [{ to: link.to, when: link.when }] };
    return;
  }
  visit(run, link.to, done, link);
}

// Looks at the running visit (its question, its files); when it is done, the run moves on. Returns the visit to start, if any.
export function advance(dir: string, project: string): string | null {
  const run = readRun(dir);
  if (run.status === 'cancelled' || run.ended) return null;
  const before = JSON.stringify(run);
  const last = current(run);
  if (last?.status === 'running') {
    const waiting = join(dir, 'waiting', `${last.slot}.md`);
    if (finished(dir, run, last)) {
      last.status = 'done'; last.finishedAt = now(); delete last.question;
      last.outcome = outcomeIn(readFileSync(join(dir, 'handoff', `${last.slot}.md`), 'utf8'), stepOf(run, last.step).outcomes) || undefined;
      for (const f of delivered(dir, last.slot)) run.artifacts.push(`workspace/projects/${project}/runs/${run.id}/outputs/${last.slot}/${f}`);
      run.artifacts.push(`workspace/projects/${project}/runs/${run.id}/handoff/${last.slot}.md`);
      logEvent(dir, `${last.slot} done${last.outcome ? ` (${last.outcome})` : ''}`);
      say(dir, { kind: 'done', slot: last.slot, text: last.outcome, files: delivered(dir, last.slot).map((f) => `runs/${run.id}/outputs/${last.slot}/${f}`) });
      follow(run, last);
      announce(dir, run);
      const next = current(run);
      if (run.ended) logEvent(dir, 'ended');
      else if (run.decision) logEvent(dir, `waiting for a decision (${run.decision.kind})`);
      else if (next !== last) logEvent(dir, `${next.slot} ${next.status === 'awaiting-approval' ? 'waiting for approval' : 'ready'}`);
    } else if (existsSync(waiting)) {
      const question = readFileSync(waiting, 'utf8').trim().slice(0, 2000) || '(see the terminal)';
      if (question !== last.question) say(dir, { kind: 'question', slot: last.slot, text: question });
      last.question = question;
    }
    else delete last.question;
  }
  // Waiting for files: they arrived, and none for a while; the step starts with them (the user's OK also goes on).
  if (last?.status === 'awaiting-approval' && last.gate === 'files' && last.waitingSince && !run.paused) {
    const fresh = inboxSince(dir, last.waitingSince);
    if (fresh.length && Date.now() - Math.max(...fresh.map((f) => f.at)) > QUIET_MS) {
      last.status = 'ready'; last.arrived = fresh.map((f) => f.path);
      run.approvals.push({ step: last.slot, decision: 'approved', at: now(), by: 'files' });
      logEvent(dir, `${last.slot}: ${fresh.length} file(s) arrived in the inbox`);
      say(dir, { kind: 'arrived', slot: last.slot, files: last.arrived });
    }
  }
  settle(run);
  if (JSON.stringify(run) !== before) writeRun(dir, run);
  const next = current(run);
  return !run.paused && !run.ended && !run.decision && next?.status === 'ready' ? next.slot : null;
}

export function markStarted(dir: string, slot: string, terminal?: string): OperationRun {
  const run = readRun(dir);
  const v = current(run);
  if (!v || v.slot !== slot || v.status !== 'ready' || run.paused || run.status === 'cancelled' || run.decision) throw new Error('This step cannot start now.');
  v.status = 'running'; v.startedAt = now(); v.terminal = terminal;
  settle(run); writeRun(dir, run);
  logEvent(dir, `${v.slot} running`);
  say(dir, { kind: 'started', slot: v.slot });
  return run;
}

// The terminal of a visit closed. Done if its files are there, else the visit failed (the run is blocked until it is tried again).
export function stepExited(dir: string, project: string, terminal: string): boolean {
  const run = readRun(dir);
  const v = current(run);
  if (!v || v.status !== 'running' || v.terminal !== terminal || run.status === 'cancelled') return false;
  if (finished(dir, run, v)) { advance(dir, project); return true; }
  v.status = 'failed'; v.finishedAt = now(); delete v.question;
  v.error = 'Its terminal closed before it wrote its summary.';
  settle(run); writeRun(dir, run);
  logEvent(dir, `${v.slot} failed: its terminal closed before its summary`);
  say(dir, { kind: 'failed', slot: v.slot, text: v.error });
  return true;
}

// The failed visit, ready to start again (what it already delivered stays in its folder).
// ai: run it with another AI tool this time (and from now on in this run).
export function retry(dir: string, ai = ''): string {
  const run = readRun(dir);
  const v = current(run);
  if (!v || v.status !== 'failed' || run.status === 'cancelled') throw new Error('Nothing failed to try again.');
  if (ai) stepOf(run, v.step).ai = ai;
  v.status = 'ready'; v.attempts = (v.attempts ?? 0) + 1;
  delete v.error; delete v.terminal; delete v.startedAt; delete v.finishedAt;
  settle(run); writeRun(dir, run);
  logEvent(dir, `${v.slot} tried again (time ${v.attempts + 1})`);
  say(dir, { kind: 'retried', slot: v.slot });
  return v.slot;
}

// The visit ready to start could not open (its AI tool is not installed, or did not start): it fails with why, so nothing
// starts it again by itself (each try writes files, and new files make the app try again: a loop).
export function startFailed(dir: string, slot: string, why: string): void {
  const run = readRun(dir);
  const v = current(run);
  if (!v || v.slot !== slot || v.status !== 'ready') return;
  v.status = 'failed'; v.finishedAt = now(); v.error = why.slice(0, 500);
  settle(run); writeRun(dir, run);
  logEvent(dir, `${v.slot} could not start: ${v.error}`);
  say(dir, { kind: 'failed', slot: v.slot, text: v.error });
}

// The running visit, back to ready to start in a new terminal (its old one is gone), with its question and the user's answer.
// files: what the user attached (paths in the project), for the conversation; forAgent: the answer with their paths.
export function resume(dir: string, answer: string, files: string[] = [], forAgent = answer): string {
  const run = readRun(dir);
  const v = current(run);
  if (!v || v.status !== 'running' || run.status === 'cancelled') throw new Error('No step is running to reopen.');
  const waiting = join(dir, 'waiting', `${v.slot}.md`);
  const question = (v.question ?? (existsSync(waiting) ? readFileSync(waiting, 'utf8') : '')).replace(/\s+/g, ' ').trim().slice(0, 2000);
  const said = answer.trim().slice(0, 4000);
  v.status = 'ready'; v.attempts = (v.attempts ?? 0) + 1;
  delete v.terminal; delete v.startedAt; delete v.question;
  if (question || said || files.length) v.resume = { question, answer: forAgent.trim().slice(0, 6000) };
  rmSync(waiting, { force: true });
  settle(run); writeRun(dir, run);
  logEvent(dir, `${v.slot} reopened${said ? ' with your answer' : ''}`);
  if (said || files.length) say(dir, { kind: 'answer', slot: v.slot, text: said, files: files.length ? files : undefined });
  say(dir, { kind: 'reopened', slot: v.slot });
  return v.slot;
}

// The user answered the running visit in its terminal from Moki.
export function answered(dir: string, text = '', files: string[] = []): void {
  const v = current(readRun(dir));
  if (v) logEvent(dir, `${v.slot} answered in its terminal`);
  if (v && (text || files.length)) say(dir, { kind: 'answer', slot: v.slot, text: text.slice(0, 4000), files: files.length ? files : undefined });
}

// Whether rejecting the visit waiting for approval can send the work back to the step before it (within the limit of rounds).
export const canRedo = (run: OperationRun): boolean => {
  const v = current(run);
  const prev = run.visits.find((x) => x.slot === v?.from);
  return Boolean(v?.status === 'awaiting-approval' && prev && run.visits.filter((x) => x.step === prev.step).length < run.maxRounds);
};

// The user's "no" to the visit waiting for approval: the step before runs again with the reasons (redo), or the operation ends.
// files: what the user attached to the reasons (paths in the project); forAgent: the reasons with their paths.
export function reject(dir: string, notes: string, redo: boolean, by = 'user', files: string[] = [], forAgent = notes): OperationRun {
  const run = readRun(dir);
  const v = current(run);
  if (!v || v.status !== 'awaiting-approval' || run.status === 'cancelled') throw new Error('Nothing is waiting for your approval.');
  if (redo && !canRedo(run)) throw new Error('The step before already ran as many times as this operation allows.');
  const reasons = notes.trim().slice(0, 4000);
  v.status = 'cancelled'; v.finishedAt = now();
  run.approvals.push({ step: v.slot, decision: 'rejected', at: now(), by, ...(reasons ? { notes: reasons } : {}) });
  if (redo) {
    // The step before runs again from what it read the first time, with its earlier work and the reasons.
    const prev = run.visits.find((x) => x.slot === v.from) as Visit;
    const again = visit(run, prev.step, run.visits.find((x) => x.slot === prev.from), { from: '', to: prev.step, gate: '', map: prev.map, when: '' });
    if (reasons || files.length) again.notes = forAgent.trim().slice(0, 6000);
    logEvent(dir, `${v.slot} rejected: ${again.slot} runs again`);
    say(dir, { kind: 'rejected', slot: again.slot, text: reasons, files: files.length ? files : undefined });
  } else {
    run.ended = true; run.status = 'cancelled';
    logEvent(dir, `${v.slot} rejected: ended`);
    say(dir, { kind: 'rejected', slot: v.slot, text: reasons });
    say(dir, { kind: 'cancelled' });
  }
  settle(run); writeRun(dir, run);
  return run;
}

// The user's OK for the visit waiting for it. Returns its slot, now ready.
export function approve(dir: string, by = 'user'): string {
  const run = readRun(dir);
  const v = current(run);
  if (!v || v.status !== 'awaiting-approval' || run.status === 'cancelled') throw new Error('Nothing is waiting for your approval.');
  v.status = 'ready';
  run.approvals.push({ step: v.slot, decision: 'approved', at: now(), by });
  settle(run); writeRun(dir, run);
  logEvent(dir, `${v.slot} approved`);
  say(dir, { kind: 'approved', slot: v.slot });
  return v.slot;
}

// The user's choice when the run waits for one: a step to go to, or '' to end the operation there.
export function decide(dir: string, to: string, by = 'user'): OperationRun {
  const run = readRun(dir);
  const d = run.decision;
  if (!d || run.status === 'cancelled') throw new Error('Nothing is waiting for a decision.');
  const done = run.visits.find((v) => v.slot === d.from) as Visit;
  run.decision = null;
  if (!to) run.ended = true;
  else {
    const link = run.links.find((l) => l.from === done.step && l.to === to && d.options.some((o) => o.to === to && o.when === l.when));
    if (!link) throw new Error('Choose one of the steps offered.');
    visit(run, to, done, link);
  }
  run.approvals.push({ step: d.from, decision: 'adjusted', at: now(), by, notes: to ? `went on to ${stepOf(run, to).name}` : 'ended the operation' });
  settle(run); writeRun(dir, run);
  logEvent(dir, to ? `decided: ${current(run).slot}` : 'decided: ended');
  say(dir, { kind: 'decided', slot: to ? current(run).slot : undefined });
  if (to) announce(dir, run); else say(dir, { kind: 'ended' });
  return run;
}

export function setPaused(dir: string, paused: boolean): OperationRun {
  const run = readRun(dir);
  if (run.status === 'cancelled' || run.ended) throw new Error('This operation has ended.');
  run.paused = paused;
  settle(run); writeRun(dir, run);
  logEvent(dir, paused ? 'paused' : 'resumed');
  say(dir, { kind: paused ? 'paused' : 'resumed' });
  return run;
}

// Returns the terminal of the visit that was running, for the caller to close.
export function cancel(dir: string): { run: OperationRun; terminal?: string } {
  const run = readRun(dir);
  const v = current(run);
  const terminal = v?.status === 'running' ? v.terminal : undefined;
  if (v && !['done', 'failed', 'cancelled'].includes(v.status)) { v.status = 'cancelled'; v.finishedAt = now(); delete v.question; }
  run.status = 'cancelled';
  writeRun(dir, run);
  logEvent(dir, 'cancelled');
  say(dir, { kind: 'cancelled' });
  return { run, terminal };
}

// The failed visit (or a running one whose terminal is gone) taken as done with what it delivered: its result, if its
// agent declares results, is the user's choice. The run follows its arrow, as if the agent had written its summary.
// Returns the terminal of the visit that was running, for the caller to close.
export function accept(dir: string, project: string, outcome = '', by = 'user'): { run: OperationRun; terminal?: string } {
  const run = readRun(dir);
  const v = current(run);
  if (!v || !['failed', 'running'].includes(v.status) || run.status === 'cancelled' || run.ended) throw new Error('No step can be accepted now.');
  const outcomes = stepOf(run, v.step).outcomes;
  if (outcomes.length && !outcomes.includes(outcome)) throw new Error(`Choose how it ended: ${outcomes.join(', ')}.`);
  const terminal = v.status === 'running' ? v.terminal : undefined;
  v.status = 'done'; v.finishedAt = now(); v.outcome = outcome || undefined;
  delete v.error; delete v.question;
  rmSync(join(dir, 'waiting', `${v.slot}.md`), { force: true });
  for (const f of delivered(dir, v.slot)) run.artifacts.push(`workspace/projects/${project}/runs/${run.id}/outputs/${v.slot}/${f}`);
  if (existsSync(join(dir, 'handoff', `${v.slot}.md`))) run.artifacts.push(`workspace/projects/${project}/runs/${run.id}/handoff/${v.slot}.md`);
  run.approvals.push({ step: v.slot, decision: 'adjusted', at: now(), by, notes: `accepted what it delivered${outcome ? ` as "${outcome}"` : ''}` });
  logEvent(dir, `${v.slot} accepted as delivered${outcome ? ` (${outcome})` : ''}`);
  say(dir, { kind: 'accepted', slot: v.slot, text: outcome || undefined, files: delivered(dir, v.slot).map((f) => `runs/${run.id}/outputs/${v.slot}/${f}`) });
  follow(run, v);
  announce(dir, run);
  if (run.ended) logEvent(dir, 'ended');
  settle(run); writeRun(dir, run);
  return { run, terminal };
}

// The user ends the operation here, whatever it waits on, naming its final deliverable (a file the run delivered).
// The step under way stops (its terminal is returned for the caller to close); what was delivered stays.
export function finish(dir: string, project: string, final = '', by = 'user'): { run: OperationRun; terminal?: string } {
  const run = readRun(dir);
  if (run.status === 'cancelled' || run.ended) throw new Error('This operation has ended.');
  const prefix = `workspace/projects/${project}/runs/${run.id}/outputs/`;
  const files = run.visits.flatMap((x) => delivered(dir, x.slot).map((f) => `${prefix}${x.slot}/${f}`));
  if (final && !files.includes(final)) throw new Error('Choose a file this operation delivered.');
  const v = current(run);
  const terminal = v?.status === 'running' ? v.terminal : undefined;
  if (v && ['running', 'ready', 'awaiting-approval'].includes(v.status)) { v.status = 'cancelled'; v.finishedAt = now(); delete v.question; }
  for (const f of files) if (!run.artifacts.includes(f)) run.artifacts.push(f);
  run.decision = null; run.ended = true;
  run.results.push({ step: v?.slot ?? '', summary: final ? `Ended by the user; final deliverable: ${final.slice(prefix.length)}` : 'Ended by the user', ...(final ? { final } : {}) });
  run.approvals.push({ step: v?.slot ?? '', decision: 'adjusted', at: now(), by, notes: 'ended the operation' });
  settle(run); writeRun(dir, run);
  logEvent(dir, `ended by the user${final ? ` (final: ${final.slice(prefix.length)})` : ''}`);
  say(dir, { kind: 'ended', files: final ? [final.replace(`workspace/projects/${project}/`, '')] : undefined });
  return { run, terminal };
}

// Every file the run delivered, by visit (paths from the project: runs/<id>/outputs/<slot>/<file>), for choosing the final one.
export const deliveredFiles = (dir: string, run: OperationRun): { slot: string; path: string }[] =>
  run.visits.flatMap((x) => delivered(dir, x.slot).map((f) => ({ slot: x.slot, path: `runs/${run.id}/outputs/${x.slot}/${f}` })));

// The last lines of the run's log.
export function runEvents(dir: string, max = 40): string[] {
  const file = join(dir, 'logs', 'events.log');
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).slice(-max) : [];
}

// What the AI tool of a visit is asked: who to be, where the request and the previous work are, what to deliver, and how to finish.
export function stepPrompt(run: OperationRun, slot: string, workspace: string, language: string): string {
  const v = run.visits.find((x) => x.slot === slot) as Visit;
  const step = stepOf(run, v.step);
  const prev = run.visits.find((x) => x.slot === v.from);
  const base = `${workspace}/projects/${run.project}/runs/${run.id}`;
  const fromPrev = step.inputs.filter((x) => v.map[x]);
  const asked = step.inputs.filter((x) => !v.map[x]);
  const earlier = run.visits.filter((x) => x.step === v.step && x.slot !== v.slot && x.status === 'done');
  return [
    `Follow AGENTS.md. Project: ${run.project}.`,
    `Act as the ${step.name} agent: read ${step.file} and follow it.`,
    ...(step.role ? [`Your role in this operation: ${step.role}. Do that part only.`] : []),
    `You are a step of the multi-agent operation "${run.operation.name}"${v.round > 1 ? ` (this step runs again: time ${v.round})` : ''}. Run folder: ${base}/ (its state.json is updated by Moki: do not change it).`,
    `First read the request: ${base}/inputs/request.md (what the user wants, answers and attached files).`,
    ...(prev ? [`The step before ("${stepOf(run, prev.step).role || stepOf(run, prev.step).name}", agent ${stepOf(run, prev.step).name}) delivered its files in ${base}/outputs/${prev.slot}/ and a summary in ${base}/handoff/${prev.slot}.md. Read them.`] : []),
    ...(earlier.length ? [`Your earlier work in this run: ${earlier.map((x) => `${base}/outputs/${x.slot}/ (summary ${base}/handoff/${x.slot}.md)`).join('; ')}. Build on it.`] : []),
    ...(v.resume ? [`This step was interrupted (its terminal closed) and starts again here.${v.resume.question ? ` You were waiting for the user: ${v.resume.question}` : ''}${v.resume.answer ? ` The user's answer: ${v.resume.answer}` : ''} Continue from what you already delivered in ${base}/outputs/${v.slot}/ instead of starting over.`] : []),
    ...(v.notes ? [`The user rejected what came after your earlier work and asked: ${v.notes}`] : []),
    ...(v.arrived?.length ? [`Files that arrived in the project inbox while the operation waited for them: ${v.arrived.map((f) => `${workspace}/projects/${run.project}/${f}`).join(', ')}. Read them.`] : []),
    ...(fromPrev.length ? [`Your inputs from it: ${fromPrev.map((x) => `"${x}" is ${v.map[x]}`).join('; ')}.`] : []),
    ...(asked.length ? [`Your inputs answered in the request: ${asked.map((x) => `"${x}"`).join(', ')}. If one is missing, ask the user here.`] : []),
    `Save everything you deliver in ${base}/outputs/${v.slot}/${step.outputs.length ? `, including: ${step.outputs.join(', ')}` : ''}.`,
    `When a deliverable is generated (a PDF from Markdown, a Word or Excel file from JSON, a script you wrote), keep its source in ${base}/source/${v.slot}/ so it can be generated again; drafts go to ${base}/work/.`,
    `Before you stop to ask the user something here, write the question in ${base}/waiting/${v.slot}.md (Moki shows it in the operation's chat); delete that file when you have the answer.`,
    `The person reads that question in Moki, not the terminal, so write it in Markdown for them: name the other steps by their role (${run.steps.map((s) => `"${s.role || s.name}"`).join(', ')}), never by ids such as ${v.slot}; link every file you mention with a path relative to the waiting folder ([the request](../inputs/request.md), [what a step delivered](../outputs/<step>/<file>)); for closed questions use a \`\`\`choices block - {"question":"…","options":["…","…"]}, or for several at once {"title":"…","questions":[{"question":"…","options":["…"]}],"submit":"…"} - Moki shows clickable options and types the person's picks here as their answer.`,
    `Stop at your skills' approval points and ask the user here. Talk to the user in ${language}.`,
    `When you have finished, write ${base}/handoff/${v.slot}.md: a short summary of what you did, the files you delivered and the open points.${step.outcomes.length ? ` Its first line must be "outcome: <result>", the result being exactly one of: ${step.outcomes.join(', ')}.` : ''} Write it last: it tells Moki this step is done. Do not start the next step.`,
  ].join('\n');
}
