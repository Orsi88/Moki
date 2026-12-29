// An operation run, in the main area of the project. The board of the operation with each step's state
// (OperationRunBoard) and, beside it, the operation's conversation (OperationChat): what happened, what the agents asked,
// what you answered, and at its bottom what the run needs from you now: approve or send back, answer the agent (or send
// it a message while it runs), recover a step that stopped, choose the way on. The other tab beside the board is the
// selected step: each time it ran (a loop shows it again),
// the arrow it came by, its AI, how long it took, its result, summary and files. A list of the visits is the other view
// (and the only one for runs started before the board was kept). Steps run out of sight: their terminal opens only on
// request (the icon on the step) and closes by itself when the step ends. Pause (the running step ends, nothing new
// starts), resume, end the operation choosing its final deliverable, or cancel it. The side panel keeps the status
// while this is closed.

import { useEffect, useState } from 'react';
import { api, statusLabel, type OperationRun, type OperationVisit, type ToolInfo } from '../api';
import { conversationLanguage, t } from '../i18n';
import { confirmDialog } from '../dialogs';
import { recall, remember } from '../prefs';
import { IconFlag, IconPause, IconPlay, IconStop, IconTerminal, IconX } from './Icons';
import { hasBoard, OperationRunBoard, stepTitle, took, visitText } from './OperationRunBoard';
import { RunVisitFiles } from './RunVisitFiles';
import { OperationArena, OperationSummary } from './OperationArena';
import { OperationChat, type ChatNow } from './OperationChat';
import { ChatFiles } from './ChatView';

interface Props {
  project: string;
  run: string;
  tick: number;
  tools: ToolInfo[];
  onTerminal: (terminal: { id: string; title: string }) => void;
  onOpenFile: (path: string) => void;
  onLink: (href: string) => void; // a link in an agent's question, relative to the run's waiting/ folder
  onClose: () => void;
  onChanged: () => void; // something changed here: the side panel and the next steps follow
}

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

export function OperationRunView({ project, run, tick, tools, onTerminal, onOpenFile, onLink, onClose, onChanged }: Props) {
  const [state, setState] = useState<OperationRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [view, setView] = useState<'board' | 'list'>(() => (recall('qa-ops-run-view') === 'list' ? 'list' : 'board'));
  const [picked, setPicked] = useState('');
  const [retryAi, setRetryAi] = useState(''); // another AI tool for a failed step ('' = its own)
  const [accepting, setAccepting] = useState(''); // the result chosen when accepting what a stopped step delivered
  const [finishing, setFinishing] = useState<string | null>(null); // ending the operation: the final deliverable chosen ('' = none)
  const [clock, setClock] = useState(0);
  const [tab, setTab] = useState<'chat' | 'step'>('chat');

  useEffect(() => { api.operationRun(project, run).then(setState).catch((e: Error) => setError(e.message)); }, [project, run, tick, clock]);
  // Your comments on what the step under review delivered: read again when a file changes (tick).
  const [comments, setComments] = useState(0);
  const reviewing = state?.visits.at(-1)?.status === 'awaiting-approval' ? state.visits.at(-1)?.slot ?? '' : '';
  useEffect(() => {
    if (!reviewing) { setComments(0); return; }
    api.operationReviewComments(project, run).then((c) => setComments(c.length), () => setComments(0));
  }, [project, run, tick, reviewing]);
  const askWithComments = async (text: string, files: string[] = []) => {
    let ok = false;
    await act(async () => { await api.rejectWithComments(project, run, text, files); ok = true; await api.driveOperations(project, conversationLanguage()); });
    return ok;
  };
  // While a step runs, its time and last activity move on (and a step that ended elsewhere shows up).
  const running = state?.visits.at(-1)?.status === 'running';
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setClock((n) => n + 1), 5000);
    return () => window.clearInterval(timer);
  }, [running]);
  // On the board, the selected step's panel takes the place of the project panel on the right (Workspace listens): one at a time.
  const docked = Boolean(state && hasBoard(state) && view === 'board');
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('moki:doc-side', { detail: docked }));
    return () => { window.dispatchEvent(new CustomEvent('moki:doc-side', { detail: false })); };
  }, [docked]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError(''); setMessage('');
    try { await fn(); setState(await api.operationRun(project, run)); onChanged(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const drive = () => act(() => api.driveOperations(project, conversationLanguage()));
  const reopen = async (v: OperationVisit) => {
    if (!v.terminal && !await confirmDialog(t('This step was started outside Moki and may still be running there. Start it again in Moki?'))) return;
    void act(() => api.reopenOperationStep(project, run));
  };
  const show = (v: 'board' | 'list') => { setView(v); remember('qa-ops-run-view', v); };

  if (!state) return <div className="ops-run">{error ? <p className="error">{error}</p> : <p className="muted">…</p>}</div>;
  const ended = ['completed', 'cancelled'].includes(state.status);
  const label = (id: string) => tools.find((x) => x.id === id)?.label.replace(/ \(.*\)$/, '') ?? id;
  const stepOf = (id: string) => state.steps.find((s) => s.id === id);
  const titleOf = (id: string) => { const s = stepOf(id); return s ? stepTitle(s) : id; };
  const folder = `runs/${state.id}`;
  const last = state.visits[state.visits.length - 1];
  const d = state.decision;
  const board = hasBoard(state) && view === 'board';
  const selected = state.steps.some((s) => s.id === picked) ? picked : last?.step ?? state.steps[0]?.id ?? '';
  const terminalButton = (v: OperationVisit) => v.live && v.terminal ? (
    <button title={t('Show what the agent is doing (its terminal)')} aria-label={t('Show what the agent is doing (its terminal)')} type="button" className="icon-btn"
      onClick={() => onTerminal({ id: v.terminal as string, title: `${titleOf(v.step)} · ${label(stepOf(v.step)?.ai ?? '')}` })}><IconTerminal size={16} /></button>
  ) : null;

  // Ending the operation here: the final deliverable is one of the files it delivered (or none).
  const finishBox = finishing !== null && (
    <div className="ops-finish" role="group" aria-label={t('End the operation')}>
      <p className="small"><strong>{t('Which file is the final deliverable?')}</strong></p>
      {(state.files ?? []).length > 0 ? (
        <div className="ops-finish-files">
          {(state.files ?? []).map((f) => (
            <label key={f.path} className="small">
              <input type="radio" name="ops-final" checked={finishing === f.path} onChange={() => setFinishing(f.path)} />
              {' '}<span className="chip">{titleOf(state.visits.find((v) => v.slot === f.slot)?.step ?? '')}</span> {f.path.split('/').slice(4).join('/')}
            </label>
          ))}
          <label className="small"><input type="radio" name="ops-final" checked={finishing === ''} onChange={() => setFinishing('')} /> {t('None')}</label>
        </div>
      ) : <p className="muted small">{t('It delivered no file yet.')}</p>}
      <div className="row-actions">
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => { void act(async () => { await api.finishOperation(project, run, finishing ?? ''); setFinishing(null); }); }}>{t('End the operation')}</button>
        <button type="button" className="link small" onClick={() => setFinishing(null)}>{t('Cancel')}</button>
      </div>
    </div>
  );

  // Taking a stopped step as done with what it delivered: how it ended, when the agent has results to choose from.
  const acceptControls = (outcomes: string[]) => (
    <>
      {outcomes.length > 0 && (
        <select value={accepting} onChange={(e) => setAccepting(e.target.value)} aria-label={t('How it ended')}>
          <option value="">{t('How did it end?')}</option>
          {outcomes.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      )}
      <button type="button" className="btn btn-ghost btn-sm" disabled={busy || (outcomes.length > 0 && !accepting)} title={t('The step counts as done with the files it delivered, and the operation goes on.')}
        onClick={() => { void act(async () => { await api.acceptOperationStep(project, run, accepting); setAccepting(''); await api.driveOperations(project, conversationLanguage()); }); }}>{t('Accept what it delivered')}</button>
      <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setFinishing('')}>{t('End the operation')}</button>
    </>
  );

  // What the run needs from you now, at the bottom of the conversation: a hint, the buttons, and the message box when
  // what you write goes somewhere (an answer, a message to the running agent, the changes you ask for).
  const now = (): ChatNow | null => {
    if (ended || !last) return null;
    const step = stepOf(last.step);
    const title = titleOf(last.step);
    const prev = state.visits.find((x) => x.slot === last.from);
    const answer = async (text: string, files: string[]) => {
      setBusy(true); setError(''); setMessage('');
      try {
        const r = await api.answerOperationStep(project, run, text, files);
        if (r.sent === 'reopened') { setMessage(t('The step starts again, with your answer.')); await api.driveOperations(project, conversationLanguage()); }
        setState(await api.operationRun(project, run)); onChanged();
        return true;
      } catch (e) { setError(e instanceof Error ? e.message : String(e)); return false; } finally { setBusy(false); }
    };
    if (d) {
      return {
        hint: <>{d.kind === 'path'
          ? <><strong>{d.outcome ? t('{agent} ended with "{result}", and no arrow leads on from that result.', { agent: titleOf(state.visits.find((v) => v.slot === d.from)?.step ?? ''), result: d.outcome }) : t('{agent} did not say how it ended.', { agent: titleOf(state.visits.find((v) => v.slot === d.from)?.step ?? '') })}</strong> {t('Which way now?')}</>
          : <><strong>{t('{agent} already ran {n} times, the limit of this operation.', { agent: titleOf(d.options[0]?.to ?? ''), n: state.maxRounds })}</strong> {t('Run it once more?')}</>}{finishBox}</>,
        actions: <>
          {d.options.map((o) => (
            <button key={`${o.to}:${o.when}`} type="button" className="btn btn-sm" disabled={busy} onClick={() => { void act(() => api.chooseOperationPath(project, run, o.to)); }}>
              {d.kind === 'path' && o.when ? t('Go on to {agent} (as "{result}")', { agent: titleOf(o.to), result: o.when }) : d.kind === 'path' ? t('Go on to {agent}', { agent: titleOf(o.to) }) : t('Run {agent} once more', { agent: titleOf(o.to) })}
            </button>
          ))}
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setFinishing('')}>{t('End the operation here')}</button>
        </>,
      };
    }
    if (last.status === 'awaiting-approval') {
      const told = (state.chat ?? []).some((m) => m.kind === 'done' && m.slot === prev?.slot);
      return {
        hint: <>
          <strong>{last.gate === 'files'
            ? t('Waiting for files in the project inbox for {next}. It starts by itself 30 s after the last one arrives; approve to go on without them.', { next: title })
            : prev ? t('{done} finished. Check what it delivered and approve to start {next}.', { done: titleOf(prev.step), next: title }) : t('Approve to start {next}.', { next: title })}</strong>
          {(step?.executes.length ?? 0) > 0 && <p className="warn-text small">{t('It executes through {mcps}.', { mcps: step?.executes.join(', ') ?? '' })}</p>}
          {prev && (told
            ? <ChatFiles project={project} refs={(state.chat ?? []).filter((m) => m.kind === 'done' && m.slot === prev.slot).flatMap((m) => m.files ?? [])} onOpen={onOpenFile} compact />
            : <RunVisitFiles project={project} folder={folder} slot={prev.slot} handoff={Boolean(prev.handoff)} tick={tick} open onOpenFile={onOpenFile} />)}
          {prev && comments > 0 && <p className="small">{t('You left {n} comment(s) in what {agent} delivered.', { n: String(comments), agent: titleOf(prev.step) })}</p>}
        </>,
        actions: <>
          <button type="button" className="btn btn-sm" disabled={busy || state.paused} title={state.paused ? t('Resume the operation first.') : ''}
            onClick={() => { void act(async () => { await api.approveOperationStep(project, run); await api.driveOperations(project, conversationLanguage()); }); }}>{t('Approve and start {agent}', { agent: title })}</button>
          {prev && comments > 0 && (
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy || !state.canRedo} title={t('{agent} runs again and fixes each comment where you left it.', { agent: titleOf(prev.step) })}
              onClick={() => { void askWithComments(''); }}>{t('Ask for changes with my comments')}</button>
          )}
        </>,
        compose: prev ? {
          placeholder: state.canRedo ? t('Or ask {agent} for changes…', { agent: titleOf(prev.step) }) : t('{agent} already ran as many times as this operation allows.', { agent: titleOf(prev.step) }),
          disabled: busy || !state.canRedo,
          send: async (text, files) => {
            if (comments > 0) return askWithComments(text, files); // what you wrote goes with your comments
            if (!text.trim()) { setError(t('What is wrong, or what should change?')); return false; }
            let ok = false;
            await act(async () => { await api.rejectOperationStep(project, run, text, true, files); ok = true; await api.driveOperations(project, conversationLanguage()); });
            return ok;
          },
        } : undefined,
      };
    }
    if (last.status === 'failed') {
      // Try again with its own AI, or another one installed here (its own may be missing: that is often why it failed).
      const installed = tools.filter((x) => x.kind === 'terminal' && x.available);
      const own = installed.some((x) => x.id === step?.ai);
      const chosen = retryAi && installed.some((x) => x.id === retryAi) ? retryAi : own ? step?.ai ?? '' : installed[0]?.id ?? '';
      return {
        hint: <>
          <strong>{t('{agent} stopped before it finished.', { agent: title })}</strong>
          {!own && <p className="warn-text small">{t('{tool} is not installed here: choose another AI.', { tool: label(step?.ai ?? '') })}</p>}
          <RunVisitFiles project={project} folder={folder} slot={last.slot} handoff={Boolean(last.handoff)} tick={tick} open onOpenFile={onOpenFile} />
          {finishBox}
        </>,
        actions: <>
          <select value={chosen} onChange={(e) => setRetryAi(e.target.value)} aria-label={t('AI tool for this step')} disabled={busy || !installed.length}>
            {installed.map((x) => <option key={x.id} value={x.id}>{label(x.id)}</option>)}
          </select>
          <button type="button" className="btn btn-sm" disabled={busy || state.paused || !chosen} title={state.paused ? t('Resume the operation first.') : t('It starts again and continues from what it already delivered.')}
            onClick={() => { void act(async () => { await api.retryOperationStep(project, run, chosen === step?.ai ? '' : chosen); setRetryAi(''); await api.driveOperations(project, conversationLanguage()); }); }}><IconPlay size={13} /> {t('Resume the step')}</button>
          {acceptControls(step?.outcomes ?? [])}
        </>,
      };
    }
    if (last.status === 'running' && last.question) {
      return {
        hint: <strong>{t('{agent} is waiting for your answer.', { agent: title })}</strong>,
        actions: terminalButton(last),
        compose: { placeholder: last.live ? t('Answer {agent}…', { agent: title }) : t('Your answer (the step starts again with it)'), disabled: busy, send: answer },
      };
    }
    if (last.status === 'running' && last.live) {
      return {
        compose: { placeholder: t('Message to {agent}…', { agent: title }), disabled: busy, send: answer },
        actions: terminalButton(last),
      };
    }
    if (last.status === 'running') {
      return {
        hint: <><strong>{t('{agent} is not running in Moki: its terminal was closed, or Moki was restarted.', { agent: title })}</strong>{finishBox}</>,
        actions: <>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => { void reopen(last).then(drive); }}><IconPlay size={13} /> {t('Resume the step')}</button>
          {acceptControls(step?.outcomes ?? [])}
        </>,
      };
    }
    if (last.status === 'ready' && !state.paused) {
      return {
        hint: <strong>{t('{agent} is about to start.', { agent: title })}</strong>,
        actions: <button type="button" className="btn btn-sm" disabled={busy} onClick={() => { void drive(); }}><IconPlay size={13} /> {t('Start now')}</button>,
      };
    }
    if (state.paused) return { hint: <><strong>{t('Paused.')}</strong> {t('Resume to go on with {agent}.', { agent: title })}</> };
    return finishBox ? { hint: finishBox } : null;
  };

  // What a visit shows: the reasons it was sent back with, what is still missing, why it failed, its summary and files.
  const visitBody = (v: OperationVisit) => (
    <>
      {v.notes && <p className="small ops-notes"><strong>{t('Sent back with your reasons:')}</strong> {v.notes}</p>}
      {v.status === 'running' && (
        <p className="small muted">
          {v.missing?.length ? t('Still to deliver: {files}', { files: v.missing.join(', ') }) : t('Its files are there; it ends when it writes its summary.')}
          {' '}{terminalButton(v)}
        </p>
      )}
      {v.status === 'failed' && <p className="small error">{v.error === 'Its terminal closed before it wrote its summary.' ? t('Its terminal closed before it wrote its summary.') : v.error}</p>}
      {['done', 'failed'].includes(v.status) && <RunVisitFiles project={project} folder={folder} slot={v.slot} handoff={Boolean(v.handoff)} tick={tick} onOpenFile={onOpenFile} />}
    </>
  );

  // The selected step beside the board: what it does, then each time it ran (latest first).
  const panel = () => {
    const step = state.steps.find((s) => s.id === selected);
    if (!step) return null;
    const visits = state.visits.filter((v) => v.step === step.id).reverse();
    return (
      <section className="ops-run-step" aria-label={t('Step {name}', { name: stepTitle(step) })}>
        <header>
          <h2>{stepTitle(step)}</h2>
          <p className="muted small">{step.name} · {label(step.ai)}</p>
        </header>
        <dl className="ops-run-facts small">
          {step.inputs.length > 0 && <><dt>{t('Receives')}</dt><dd>{step.inputs.join(', ')}</dd></>}
          {step.outputs.length > 0 && <><dt>{t('Delivers')}</dt><dd>{step.outputs.join(', ')}</dd></>}
          {step.outcomes.length > 0 && <><dt>{t('Can end with')}</dt><dd>{step.outcomes.join(', ')}</dd></>}
          {step.executes.length > 0 && <><dt>{t('Executes via MCP')}</dt><dd>{step.executes.join(', ')}</dd></>}
        </dl>
        {!visits.length && <p className="muted small">{ended ? t('The operation ended without reaching this step.') : t('The operation has not reached this step yet.')}</p>}
        {visits.map((v) => {
          const prev = state.visits.find((x) => x.slot === v.from);
          const map = Object.entries(v.map ?? {});
          return (
            <section key={v.slot} className={`ops-run-visit ${v.status}`}>
              <div className="ops-timeline-title">
                <strong>{visits.length > 1 ? t('Time {n}', { n: v.round }) : t('This step')}</strong>
                {v.outcome && <span className="pill pill-outcome">{v.outcome}</span>}
                <span className="ops-timeline-status">{visitText(v)}</span>
              </div>
              <dl className="ops-run-facts small">
                <dt>{t('Came from')}</dt>
                <dd>{prev ? <>{titleOf(prev.step)}{prev.outcome && <> ({prev.outcome})</>} · {v.gate === 'approval' ? t('after your approval') : v.gate === 'files' ? t('after files arrived in the inbox') : t('directly')}</> : t('the start of the operation')}</dd>
                {map.length > 0 && <><dt>{t('Inputs from it')}</dt><dd>{map.map(([input, file]) => `${input} ← ${file}`).join('; ')}</dd></>}
                {v.startedAt && <><dt>{t('Started')}</dt><dd>{when(v.startedAt)}</dd></>}
                {v.finishedAt && <><dt>{t('Ended')}</dt><dd>{when(v.finishedAt)}</dd></>}
                {v.startedAt && <><dt>{t('Took')}</dt><dd>{took(v.startedAt, v.finishedAt)}</dd></>}
                {v.status === 'running' && v.activityAt ? <><dt>{t('Last activity')}</dt><dd>{t('{time} ago', { time: took(v.activityAt) })}</dd></> : null}
                {(v.attempts ?? 0) > 0 && <><dt>{t('Tried again')}</dt><dd>{t('{n} times', { n: v.attempts ?? 0 })}</dd></>}
              </dl>
              {visitBody(v)}
            </section>
          );
        })}
        {(state.events?.length ?? 0) > 0 && (
          <details className="ops-run-events">
            <summary className="small">{t('Run log')}</summary>
            <pre>{state.events?.join('\n')}</pre>
          </details>
        )}
      </section>
    );
  };
  const moment = now();
  // Beside the board: the conversation (with what the run needs from you at its bottom) or the selected step.
  const side = (
    <aside className={`ops-run-panel${tab === 'chat' ? ' chat' : ''}`}>
      <div className="view-toggle" role="tablist" aria-label={t('View')}>
        <button type="button" role="tab" className={tab === 'chat' ? 'on' : ''} aria-selected={tab === 'chat'} onClick={() => setTab('chat')}>{t('Conversation')}</button>
        <button type="button" role="tab" className={tab === 'step' ? 'on' : ''} aria-selected={tab === 'step'} onClick={() => setTab('step')}>{t('Step')}</button>
      </div>
      {tab === 'chat'
        ? <OperationChat project={project} run={state} titleOf={titleOf} onOpenFile={onOpenFile} onLink={onLink} now={moment}
          onReply={last?.status === 'running' && last.question ? (text) => { void moment?.compose?.send(text, []); } : undefined} />
        : panel()}
    </aside>
  );
  // A card picked: the step's details, or the conversation when that step needs you.
  const pick = (id: string) => {
    setPicked(id);
    const needsYou = last?.step === id && (last.status === 'awaiting-approval' || last.status === 'failed' || Boolean(last.question) || Boolean(d));
    setTab(needsYou ? 'chat' : 'step');
  };

  return (
    <div className={`ops-run${board ? ' wide docked' : ''}`} role="region" aria-label={state.operation.name}>
      <header className="ops-run-head">
        <div>
          <h1>{state.operation.name}</h1>
          <p className="muted small">
            <span className={`pill pill-${state.status}`}>{statusLabel(state.status)}</span>
            {state.paused && state.status !== 'paused' && !ended && <> · {t('Pauses when the current step ends')}</>}
            {' '}· {when(state.createdAt)}
          </p>
        </div>
        <div className="row-actions">
          {hasBoard(state) && (
            <div className="view-toggle" role="group" aria-label={t('View')}>
              <button type="button" className={view === 'board' ? 'on' : ''} aria-pressed={view === 'board'} onClick={() => show('board')}>{t('Board')}</button>
              <button type="button" className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} onClick={() => show('list')}>{t('List')}</button>
            </div>
          )}
          {!ended && (state.paused
            ? <button type="button" className="icon-btn" disabled={busy} title={t('Resume')} aria-label={t('Resume')} onClick={() => { void act(async () => { await api.pauseOperation(project, run, false); await api.driveOperations(project, conversationLanguage()); }); }}><IconPlay size={16} /></button>
            : <button type="button" className="icon-btn" disabled={busy} title={t('Pause')} aria-label={t('Pause')} onClick={() => { void act(() => api.pauseOperation(project, run, true)); }}><IconPause size={16} /></button>)}
          {!ended && <button type="button" className="icon-btn" disabled={busy} title={t('End the operation, choosing its final deliverable')} aria-label={t('End the operation, choosing its final deliverable')} onClick={() => setFinishing('')}><IconFlag size={15} /></button>}
          {!ended && <button type="button" className="icon-btn" disabled={busy} title={t('Cancel operation')} aria-label={t('Cancel operation')} onClick={async () => { if (await confirmDialog(t('Cancel this operation? The steps already done stay in its folder.'), { danger: true })) await act(() => api.cancelOperation(project, run)); }}><IconStop size={15} /></button>}
          <button type="button" className="icon-btn" onClick={onClose} title={t('Close')} aria-label={t('Close')}><IconX size={18} /></button>
        </div>
      </header>
      <OperationSummary run={state} />
      {error && <p className="error small">{error}</p>}
      {message && <p className="warn-text small">{message}</p>}

      {board ? (
        <div className="ops-run-split">
          <OperationRunBoard run={state} tools={tools} selected={selected} onSelect={pick}
            onTerminal={(v) => { if (v.live && v.terminal) onTerminal({ id: v.terminal, title: `${titleOf(v.step)} · ${label(stepOf(v.step)?.ai ?? '')}` }); }} />
          {side}
        </div>
      ) : (
        <div className="ops-run-split">
        <ol className="ops-timeline">
          {state.visits.map((v, i) => {
            const step = state.steps.find((s) => s.id === v.step);
            return (
              <li key={v.slot} className={`ops-timeline-step ${v.status}${v.question && v.status === 'running' ? ' asking' : ''}`}>
                <span className="ops-timeline-n">{i + 1}</span>
                <div className="ops-timeline-body">
                  <div className="ops-timeline-title">
                    <strong>{titleOf(v.step)}</strong>
                    {v.round > 1 && <span className="chip">{t('time {n}', { n: v.round })}</span>}
                    <span className="muted small">{step?.name} · {label(step?.ai ?? '')}</span>
                    {v.outcome && <span className="pill pill-outcome">{v.outcome}</span>}
                    <span className="ops-timeline-status">{visitText(v)}</span>
                  </div>
                  {visitBody(v)}
                </div>
              </li>
            );
          })}
        </ol>
        {side}
        </div>
      )}
      <OperationArena run={state} selected={selected} onSelect={pick} />
    </div>
  );
}
