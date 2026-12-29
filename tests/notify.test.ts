// Notices (desktop/notify.ts, app/src/notices.ts): which run changes are news, which kinds and projects are on, and
// when the window keeps one to itself because the person is looking at it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noticeSound, runChanges } from '../desktop/notify.ts';
import { DEFAULT_PREFERENCES } from '../scripts/lib/preferences.ts';
import { noticeText, shouldShow, type Notice } from '../app/src/notice-spec.ts';
import type { RunState } from '../scripts/lib/core.ts';

const op = (status: string, visits: { slot: string; step: string; status: string }[]): RunState => ({
  id: 'op1', status, operation: { id: 'pente-fino', name: 'Pente-fino' }, steps: [{ id: 's1', name: 'Revisão', agent: 'irene' }, { id: 's2', name: '', agent: 'wiggins' }], visits,
});

test('notices: the first look only records; each new end, wait or failure is news once', () => {
  const first = runChanges(undefined, [{ id: 'r1', status: 'in-progress', title: 'Revisar MF 151894' }, op('in-progress', [{ slot: 's1', step: 's1', status: 'running' }])]);
  assert.deepEqual(first.changes, [], 'work that ended before Moki looked is not news');
  const runs = [{ id: 'r1', status: 'awaiting-approval', title: 'Revisar MF 151894' }, { id: 'r2', status: 'completed', skill: 'test-design' },
    op('in-progress', [{ slot: 's1', step: 's1', status: 'done' }, { slot: 's2', step: 's2', status: 'awaiting-approval' }])];
  const second = runChanges(first.seen, runs);
  assert.deepEqual(second.changes, [
    { kind: 'activity', run: 'r1', state: 'awaiting-approval', label: 'Revisar MF 151894' },
    { kind: 'activity', run: 'r2', state: 'completed', label: 'test-design' }, // a run that appeared already finished
    { kind: 'operation', run: 'op1', state: 'done', label: 'Pente-fino · Revisão' },
    { kind: 'operation', run: 'op1', state: 'awaiting-approval', label: 'Pente-fino · wiggins' }, // a step without a name: its agent
  ]);
  assert.deepEqual(runChanges(second.seen, runs).changes, [], 'the same states again: nothing');
  const moving = runChanges(second.seen, [{ id: 'r1', status: 'in-progress' }, { id: 'r2', status: 'completed' }, op('cancelled', [{ slot: 's1', step: 's1', status: 'done' }, { slot: 's2', step: 's2', status: 'cancelled' }])]);
  assert.deepEqual(moving.changes, [], 'back to work, or cancelled by the person: not news');
  assert.deepEqual(runChanges(moving.seen, [{ id: 'r1', status: 'blocked' }]).changes.map((c) => c.state), ['blocked']);
});

test('notices: a kind turned off, or a project switched off, gives none; the others keep their sounds', () => {
  assert.equal(noticeSound('chat', DEFAULT_PREFERENCES, true), 'chime');
  assert.equal(noticeSound('operation', DEFAULT_PREFERENCES, true), 'double');
  assert.equal(noticeSound('activity', DEFAULT_PREFERENCES, false), null);
  assert.equal(noticeSound('chat', { ...DEFAULT_PREFERENCES, notifyChat: 'off' }, true), null);
  assert.equal(noticeSound('chat', { ...DEFAULT_PREFERENCES, notifyChat: 'silent' }, true), 'silent');
});

test('notices: hidden only when the focused window shows that very chat or run of that project', () => {
  const chat: Notice = { kind: 'chat', sound: 'chime', project: 'acme', projectName: 'Acme', here: true, state: 'answered', label: 'Login', detail: 'Pronto.', chat: { id: 'c1', tool: 'claude' } };
  const step: Notice = { ...chat, kind: 'operation', state: 'failed', label: 'Pente-fino · Revisão', detail: '', chat: undefined, run: 'op1' };
  assert.equal(shouldShow(chat, { project: 'acme', chat: 'c1', run: '' }, true), false);
  assert.equal(shouldShow(chat, { project: 'acme', chat: 'c1', run: '' }, false), true, 'the window without focus');
  assert.equal(shouldShow(chat, { project: 'acme', chat: 'c2', run: '' }, true), true, 'another chat of the project');
  assert.equal(shouldShow(chat, { project: 'beta', chat: 'c1', run: '' }, true), true, 'another project');
  assert.equal(shouldShow(chat, null, true), true, 'no project open');
  assert.equal(shouldShow(step, { project: 'acme', chat: '', run: 'op1' }, true), false);
  assert.equal(shouldShow(step, { project: 'acme', chat: 'c1', run: '' }, true), true);
  assert.deepEqual(noticeText(chat), { title: 'Acme · The AI answered', body: 'Login: Pronto.' });
  assert.deepEqual(noticeText(step), { title: 'Acme · Step failed', body: 'Pente-fino · Revisão' });
});
