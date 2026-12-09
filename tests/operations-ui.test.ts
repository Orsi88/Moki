// Operations: the live view's summary and medals (app/src/operation-medals.ts), and taking an operation with its
// library agents to another computer (scripts/lib/operations.ts packOperation/unpackOperation).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { avatarOf, duration, runSummary } from '../app/src/operation-medals.ts';
import { cleanOperation, freeOperationId, libraryAgentsOf, packOperation, unpackOperation } from '../scripts/lib/operations.ts';

type OperationRun = Parameters<typeof runSummary>[0] & Record<string, unknown>;
const run = (over: Partial<OperationRun>): OperationRun => ({
  id: 'r', project: 'p', operation: { id: 'o', name: 'O' }, status: 'in-progress', currentStep: '', createdAt: '2026-12-07T10:00:00Z', updatedAt: '2026-12-07T10:12:00Z',
  paused: false, ended: false, maxRounds: 3, steps: ['a', 'b', 'c'].map((id) => ({ id, agent: `library:${id}`, name: id, inputs: [], outputs: [], outcomes: [], executes: [], lane: '', ai: 'claude' })),
  visits: [], decision: null, artifacts: [], links: [], approvals: [], ...over,
});
const visit = (step: string, status: string, extra = {}) => ({ slot: step, step, round: 1, from: '', gate: '', map: {}, status, ...extra });

test('operation summary: progress over the path reached, time, rounds; medals only for a completed run', () => {
  const going = runSummary(run({ visits: [visit('a', 'done'), visit('b', 'running')] }), Date.parse('2026-12-07T10:05:00Z'));
  assert.deepEqual([going.done, going.total, going.percent, going.elapsedMs, going.medals.length], [1, 3, 33, 300_000, 0]);
  const clean = runSummary(run({ status: 'completed', visits: [visit('a', 'done'), visit('b', 'done')], approvals: [{ decision: 'approved' }] }));
  assert.equal(clean.percent, 100, 'a branch not taken is not owed');
  assert.deepEqual(clean.medals.map((m) => m.id), ['first-try', 'no-rework', 'all-approved', 'pace']);
  assert.equal(clean.medals.at(-1)?.detail, '12 min');
  const rough = runSummary(run({ status: 'completed', visits: [visit('a', 'done', { attempts: 1 }), { ...visit('a', 'done'), slot: 'a-2', round: 2 }],
    approvals: [{ decision: 'rejected' }] }));
  assert.deepEqual(rough.medals.map((m) => m.id), ['pace']);
  assert.equal(rough.rounds, 2);
  assert.deepEqual([duration(45_000), duration(720_000), duration(7_500_000)], ['45 s', '12 min', '2 h 05 min']);
  assert.equal(avatarOf('library:x', [{ id: 'c1' }, { id: 'c2' }]), avatarOf('library:x', [{ id: 'c1' }, { id: 'c2' }]), 'the same cat for the same agent');
});

test('operation file: carries the operation and its library agents, read back with the same checks, safe names only', () => {
  const op = cleanOperation({ id: 'review', name: 'Review', steps: [{ id: 's1', agent: 'library:mine' }, { id: 's2', agent: 'global:theirs' }, { id: 's3', agent: 'library:mine' }], links: [] });
  assert.deepEqual(libraryAgentsOf(op), ['mine']);
  const pack = JSON.parse(JSON.stringify(packOperation(op, [{ name: 'mine', file: 'quality/mine.md', text: '---\nname: mine\n---\nbody' }])));
  assert.deepEqual(unpackOperation(pack).operation, op);
  assert.throws(() => unpackOperation({ ...pack, format: 'other' }), /not a Moki operation/);
  for (const bad of [{ name: 'mine', file: '../evil.md', text: 'x' }, { name: 'mine', file: 'quality/other.md', text: 'x' }, { name: 'Mine', file: 'quality/Mine.md', text: 'x' }, { name: 'mine', file: 'quality/mine.md', text: ' ' }]) {
    assert.throws(() => unpackOperation({ ...pack, agents: [bad] }), /not valid/, JSON.stringify(bad));
  }
  assert.throws(() => unpackOperation({ ...pack, operation: { ...op, steps: [] } }), /incomplete/);
  assert.equal(freeOperationId('review', ['review', 'review-2']), 'review-3');
  assert.equal(freeOperationId('new', ['review']), 'new');
});

// The run board keeps the drawing of the configuration board: its cards stay placed by left/top (position: absolute
// from .ops-card), so no rule of .ops-run-card may set another position.
test('run board: the cards keep their place on the board', () => {
  const css = readFileSync(join(import.meta.dirname, '..', 'app', 'src', 'styles.css'), 'utf8');
  const rules = [...css.matchAll(/([^{}]*\.ops-run-card[^{}]*)\{([^}]*)\}/g)].filter((m) => /\.ops-run-card(?![\w-])/.test(m[1]));
  assert.ok(rules.length > 0);
  for (const [, selector, body] of rules) assert.doesNotMatch(body, /(^|;|\s)position\s*:/, selector.trim());
});
