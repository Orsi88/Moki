// The operation's conversation beside the board, a small version of the project chat (ChatView): the agents' questions
// (with their cat and role) and your answers as messages; what Moki did between them folded in one line that opens
// (like the chat's "Tools used"); and at the bottom what the run needs from you now: a short hint, the actions as
// buttons, and the chat's message box (attachments pasted, dropped, picked or dragged from the tree) when what you
// write goes somewhere - an answer, a message to the running agent, the changes you ask for.
import { useEffect, useRef, useState } from 'react';
import { api, type OperationChatMessage, type OperationRun } from '../api';
import { t } from '../i18n';
import { CATS } from '../icons/cats';
import { avatarOf } from '../operation-medals';
import { CatIcon } from './CatIcon';
import { ChatFiles, ChatMarkdown } from './ChatView';
import { IconArrowUp, IconCheck, IconMemory, IconPaperclip } from './Icons';
import { AttachmentChips, useAttachments } from './useAttachments';
import './chat.css';

// What the run needs from you now (OperationRunView decides it).
export interface ChatNow {
  hint?: React.ReactNode; // one line: what is waited for
  actions?: React.ReactNode; // the buttons of the moment
  compose?: { placeholder: string; disabled?: boolean; send: (text: string, files: string[]) => Promise<boolean> };
}

interface Props {
  project: string;
  run: OperationRun;
  titleOf: (step: string) => string;
  onOpenFile: (path: string) => void;
  onLink: (href: string) => void; // a link in an agent's question (relative to the run's waiting/ folder)
  onReply?: (text: string) => void; // an option picked in the pending question: sent as your answer
  now: ChatNow | null;
}

const CLOSED = 'Its terminal closed before it wrote its summary.';
const COMPOSE_MAX_PX = 140;
const time = (iso: string) => (iso ? new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '');
const yours = new Set(['answer', 'approved', 'rejected', 'decided', 'accepted', 'paused', 'resumed']);

// The agent's question, drawn as the chat draws an answer (ChatMarkdown: links that open, a ```choices block as
// clickable options sent back as your answer), compact; a long one shows its start and opens on request.
function Question({ project, text, answer, onLink, onReply }: { project: string; text: string; answer?: string; onLink: (href: string) => void; onReply?: (reply: string) => void }) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // The Markdown arrives after a render of its own (and the options are added to it): measured whenever it changes.
    const look = () => setLong(el.scrollHeight > el.clientHeight + 8);
    const watch = new MutationObserver(look);
    watch.observe(el, { childList: true, subtree: true });
    look();
    return () => watch.disconnect();
  }, [text]);
  return (
    <>
      <div ref={box} className={`ops-chat-md${open ? ' open' : ''}${long && !open ? ' clipped' : ''}`}>
        <ChatMarkdown text={text} project={project} live={false} onLink={onLink} answer={answer} onReply={onReply} />
      </div>
      {(long || open) && <button type="button" className="link small" onClick={() => setOpen((o) => !o)}>{open ? t('Show less') : t('Show all')}</button>}
    </>
  );
}

// The chat's message box, smaller: Enter sends, Shift+Enter a new line, files pasted, dropped or attached.
function MiniCompose({ project, placeholder, disabled, send }: { project: string } & NonNullable<ChatNow['compose']>) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const files = useAttachments(project, box);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, COMPOSE_MAX_PX)}px`;
  }, [draft]);
  const can = !disabled && !busy && !files.waiting && (draft.trim() !== '' || files.ready.length > 0);
  const go = async () => {
    if (!can) return;
    const sent = files.attachments;
    setBusy(true);
    try {
      if (await send(draft, files.ready.map((a) => a.path))) { setDraft(''); files.sent(sent); }
    } finally { setBusy(false); }
  };
  return (
    <form className={`chat-compose ops-mini-compose${files.dropping ? ' dropping' : ''}`} onSubmit={(e) => { e.preventDefault(); void go(); }} {...files.dropProps}>
      <div className="chat-compose-box">
        <AttachmentChips list={files.attachments} onRemove={files.remove} />
        <div className="chat-compose-row">
          <button type="button" className="icon-btn" title={t('Attach files')} aria-label={t('Attach files')} disabled={disabled} onClick={() => picker.current?.click()}><IconPaperclip size={16} /></button>
          <input ref={picker} type="file" multiple hidden onChange={(e) => { files.addFiles([...(e.target.files ?? [])]); e.target.value = ''; box.current?.focus(); }} />
          <textarea ref={box} rows={1} value={draft} maxLength={4000} disabled={disabled} placeholder={placeholder} aria-label={placeholder}
            title={t('Enter sends, Shift+Enter starts a new line. Paste or drop files to attach them.')} onPaste={files.onPaste}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void go(); } }} />
          <button type="submit" className="chat-send" disabled={!can} title={t('Send')} aria-label={t('Send')}><IconArrowUp size={16} /></button>
        </div>
      </div>
    </form>
  );
}

export function OperationChat({ project, run, titleOf, onOpenFile, onLink, onReply, now }: Props) {
  const end = useRef<HTMLDivElement>(null);
  const messages = run.chat ?? [];
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [messages.length]);
  const stepOf = (slot?: string) => run.visits.find((v) => v.slot === slot)?.step ?? '';
  const name = (slot?: string) => titleOf(stepOf(slot));

  const words = (m: OperationChatMessage): string => {
    const step = name(m.slot);
    switch (m.kind) {
      case 'started': return t('{step} started.', { step });
      case 'done': return m.text ? t('{step} delivered, with the result "{result}".', { step, result: m.text }) : t('{step} delivered.', { step });
      case 'waiting': return run.visits.find((v) => v.slot === m.slot)?.gate === 'files'
        ? t('{step} is waiting for files in the project inbox.', { step })
        : t('{step} is waiting for your approval to start. Check what the step before delivered.', { step });
      case 'arrived': return t('{n} file(s) arrived in the inbox: {step} starts with them.', { n: String(m.files?.length ?? 0), step });
      case 'approved': return t('Approved: {step} can start.', { step });
      case 'rejected': return t('Asked for changes: {step} runs again.', { step });
      case 'decision': return t('Choose how the operation goes on after {step}.', { step });
      case 'decided': return m.slot ? t('Go on to {step}.', { step }) : t('End the operation here.');
      case 'failed': return `${t('{step} stopped before it finished.', { step })}${m.text ? ` ${m.text === CLOSED ? t(CLOSED) : m.text}` : ''}`;
      case 'retried': return t('{step} starts again.', { step });
      case 'reopened': return t('{step} starts again in a new terminal.', { step });
      case 'accepted': return m.text ? t('Accept what {step} delivered, as "{result}".', { step, result: m.text }) : t('Accept what {step} delivered.', { step });
      case 'paused': return t('Pause the operation.');
      case 'resumed': return t('Resume the operation.');
      case 'ended': return m.files?.length ? t('The operation ended. Final deliverable:') : t('The operation ended.');
      case 'cancelled': return t('The operation was cancelled.');
      default: return m.text ?? '';
    }
  };
  const fileCards = (m: OperationChatMessage) => (m.files?.length ? <ChatFiles project={project} refs={m.files} onOpen={onOpenFile} compact /> : null);

  // Moki's lines between two messages fold into one: the latest shows, the rest opens on a click.
  const blocks: (OperationChatMessage | OperationChatMessage[])[] = [];
  for (const m of messages) {
    const own = m.kind === 'question' || yours.has(m.kind);
    const last = blocks.at(-1);
    if (own) blocks.push(m);
    else if (Array.isArray(last)) last.push(m);
    else blocks.push([m]);
  }

  return (
    <div className="ops-chat">
      <div className="ops-chat-log" role="log" aria-label={t('Conversation of the operation')}>
        {!messages.length && <p className="muted small">{t('What happens in the operation shows here.')}</p>}
        {blocks.map((b, i) => {
          if (Array.isArray(b)) {
            const latest = b[b.length - 1];
            return (
              <details key={`e${i}`} className={`chat-tools ops-chat-events ${latest.kind}`}>
                <summary><span>{words(latest)}</span>{b.length > 1 && <span className="muted"> · {t('{n} updates', { n: b.length })}</span>}</summary>
                <ul>
                  {b.map((m, j) => <li key={j}><span className="ops-chat-time">{time(m.at)}</span> {words(m)}{fileCards(m)}</li>)}
                </ul>
              </details>
            );
          }
          const m = b;
          if (m.kind === 'question') {
            const step = run.steps.find((s) => s.id === stepOf(m.slot));
            const at = messages.indexOf(m);
            const reply = messages.slice(at + 1).find((x) => x.kind === 'answer');
            const pending = !reply && messages.slice(at + 1).every((x) => x.kind !== 'question') && run.visits.at(-1)?.slot === m.slot && Boolean(run.visits.at(-1)?.question);
            // What the steps before delivered, by role: where the files the question talks about are.
            const before = messages.slice(0, at).filter((x) => (x.kind === 'done' || x.kind === 'accepted') && x.files?.length);
            return (
              <div key={`m${i}`} className="ops-chat-msg agent">
                <span className="ops-chat-avatar"><CatIcon id={avatarOf(step?.agent || step?.id || '', CATS)} size={24} /></span>
                <div className="ops-chat-bubble">
                  <p className="ops-chat-who"><strong>{name(m.slot)}</strong> <span className="muted">· {time(m.at)}</span></p>
                  <Question project={project} text={m.text ?? ''} answer={reply?.text} onLink={onLink} onReply={pending ? onReply : undefined} />
                  {before.length > 0 && (
                    <details className="chat-tools ops-chat-delivered">
                      <summary>{t('Delivered so far ({n})', { n: before.reduce((n, x) => n + (x.files?.length ?? 0), 0) })}</summary>
                      {before.map((x, j) => <div key={j}><p className="small"><strong>{name(x.slot)}</strong></p><ChatFiles project={project} refs={x.files} onOpen={onOpenFile} compact /></div>)}
                    </details>
                  )}
                </div>
              </div>
            );
          }
          return (
            <div key={`m${i}`} className="ops-chat-msg you">
              <div className="ops-chat-bubble">
                <p>{m.kind === 'answer' ? m.text : words(m)}</p>
                {m.kind === 'rejected' && m.text && <p className="ops-chat-quote">{m.text}</p>}
                {fileCards(m)}
                {(m.kind === 'answer' || m.kind === 'rejected') && m.text && (
                  <Teach project={project} agent={run.steps.find((s) => s.id === stepOf(m.slot))?.agent ?? ''} text={m.text} source={`${run.operation.name} · ${name(m.slot)}`} />
                )}
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {now && (now.hint || now.actions || now.compose) && (
        <div className="ops-chat-now">
          {now.hint && <div className="ops-chat-hint">{now.hint}</div>}
          {now.actions && <div className="ops-chat-actions">{now.actions}</div>}
          {now.compose && <MiniCompose project={project} {...now.compose} />}
        </div>
      )}
    </div>
  );
}

// What you said to a step, kept as a learning of its agent in this project: Mycroft turns it into a new version later.
function Teach({ project, agent, text, source }: { project: string; agent: string; text: string; source: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | string>('idle');
  if (!agent) return null;
  const done = state === 'done';
  const teach = () => {
    setState('busy');
    api.teach('agent', agent, text, project, source).then(() => setState('done'), (e: Error) => setState(e.message));
  };
  return (
    <div className="ops-chat-teach">
      <button type="button" className="icon-btn small" disabled={done || state === 'busy'} onClick={teach}
        title={done ? t('Taught to {agent}', { agent }) : t('Teach this to {agent} for next time', { agent })}
        aria-label={done ? t('Taught to {agent}', { agent }) : t('Teach this to {agent} for next time', { agent })}>
        {done ? <IconCheck size={14} /> : <IconMemory size={14} />}
      </button>
      {state !== 'idle' && state !== 'busy' && !done && <span className="error small" role="alert">{t(state)}</span>}
    </div>
  );
}
