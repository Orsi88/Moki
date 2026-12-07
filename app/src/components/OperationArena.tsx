// The live side of an operation run: a summary bar (how far, how long, how many rounds), the agents as players - one
// card per step with its cat, what it is doing in a speech bubble, its time, tries and files - and, once the run
// completed, the medals it earned (operation-medals.ts) with a short burst of confetti, shown once per run. One step
// runs at a time (the operation engine), so the others show as done, waiting their turn or not needed.
import { useEffect, useState } from 'react';
import type { OperationRun } from '../api';
import { t } from '../i18n';
import { CATS } from '../icons/cats';
import { avatarOf, duration, runSummary, type MedalId } from '../operation-medals';
import { CatIcon } from './CatIcon';
import { stateOf, type CardState } from './OperationRunBoard';

const MEDAL: Record<MedalId, () => string> = {
  'first-try': () => t('First try: no step failed'),
  'no-rework': () => t('No rework: every step ran once'),
  'all-approved': () => t('All approved: nothing was sent back'),
  pace: () => t('Pace'),
};
const SEEN = 'qa-ops-medals-seen';

export function OperationSummary({ run }: { run: OperationRun }) {
  const [now, setNow] = useState(Date.now());
  const ended = ['completed', 'cancelled'].includes(run.status);
  useEffect(() => { if (ended) return; const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, [ended]);
  const s = runSummary(run, now);
  // The confetti once per completed run on this computer, not on every visit.
  const [burst, setBurst] = useState(false);
  useEffect(() => {
    if (run.status !== 'completed') return;
    const seen = (sessionStorage.getItem(SEEN) ?? '').split('\n');
    if (seen.includes(run.id)) return;
    sessionStorage.setItem(SEEN, [...seen.slice(-50), run.id].join('\n'));
    setBurst(true);
    const id = setTimeout(() => setBurst(false), 2600);
    return () => clearTimeout(id);
  }, [run.id, run.status]);
  return (
    <section className={`ops-summary ${run.status}`} aria-label={t('Progress')}>
      <div className="ops-summary-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={s.percent} aria-label={t('{done} of {total} steps', { done: s.done, total: s.total })}>
        <span style={{ width: `${s.percent}%` }} />
      </div>
      <p className="ops-summary-facts small">
        <strong>{s.percent}%</strong>
        <span>{t('{done} of {total} steps', { done: s.done, total: s.total })}</span>
        <span>⏱️ {duration(s.elapsedMs)}</span>
        {s.rounds > 1 && <span>🔄 {t('{n} rounds', { n: s.rounds })}</span>}
      </p>
      {s.medals.length > 0 && (
        <ul className="ops-medals" aria-label={t('Medals')}>
          {s.medals.map((m, i) => (
            <li key={m.id} className="ops-medal" style={{ animationDelay: `${i * 140}ms` }} title={MEDAL[m.id]()}>
              <span className="ops-medal-icon" aria-hidden="true">{m.icon}</span>
              <span className="small">{m.id === 'pace' ? `${MEDAL.pace()}: ${m.detail}` : MEDAL[m.id]()}</span>
            </li>
          ))}
        </ul>
      )}
      {burst && <div className="ops-confetti" aria-hidden="true">{Array.from({ length: 28 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 70}ms` }} />)}</div>}
    </section>
  );
}

const SAY: Record<CardState, () => string> = {
  running: () => t('Working on it…'), asking: () => t('I have a question for you'), 'awaiting-approval': () => t('Waiting for your approval to start'),
  ready: () => t('Ready to start'), done: () => t('Done!'), failed: () => t('Something went wrong'), cancelled: () => t('Stopped'),
  pending: () => t('Waiting my turn'), skipped: () => t('Not needed this time'),
};

export function OperationArena({ run, selected, onSelect }: { run: OperationRun; selected: string; onSelect: (step: string) => void }) {
  const [, tick] = useState(0);
  const ended = ['completed', 'cancelled'].includes(run.status);
  useEffect(() => { if (ended) return; const id = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(id); }, [ended]);
  return (
    <section className="ops-arena" aria-label={t('Agents')}>
      {run.steps.map((s) => {
        const state = stateOf(run, s.id);
        const visits = run.visits.filter((v) => v.step === s.id);
        const last = visits.at(-1);
        const spent = visits.reduce((ms, v) => ms + (v.startedAt ? (v.finishedAt ? Date.parse(v.finishedAt) : Date.now()) - Date.parse(v.startedAt) : 0), 0);
        const tries = visits.reduce((n, v) => n + 1 + (v.attempts ?? 0), 0);
        const said = state === 'asking' && last?.question ? last.question.slice(0, 140) : state === 'done' && last?.outcome ? t('Done: {result}', { result: last.outcome })
          : state === 'failed' && last?.error ? last.error.slice(0, 140) : SAY[state]();
        return (
          <button key={s.id} type="button" className={`ops-player ${state}${selected === s.id ? ' on' : ''}`} data-state={state} onClick={() => onSelect(s.id)}
            aria-pressed={selected === s.id} aria-label={t('Step {name}: {state}', { name: s.name, state: said })}>
            <span className="ops-player-avatar"><CatIcon id={avatarOf(s.agent || s.id, CATS)} size={44} /></span>
            <span className="ops-player-body">
              <span className="ops-player-name">{s.name}</span>
              <span className="ops-player-say small">{said}</span>
              <span className="ops-player-stats small muted">
                {spent > 0 && <span>⏱️ {duration(spent)}</span>}
                {tries > 1 && <span>🔁 {tries}</span>}
                {state === 'running' && last?.missing?.length ? <span>📄 {t('{n} to deliver', { n: last.missing.length })}</span> : null}
              </span>
            </span>
          </button>
        );
      })}
    </section>
  );
}
