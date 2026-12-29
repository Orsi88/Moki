// Live project conversations: the process survives a hidden tab; only this project's transcript is persisted.
// `onChange`: called after each change of a live conversation (text arriving, a tool call, the end of an answer), so
// the window reads it then instead of polling. `answered`: an answer ended and nothing queued goes next (a notice;
// not after the person's own stop).
// A message sent while an answer is coming waits in the conversation's queue and goes by itself when the answer ends;
// a stop or an error pauses the queue until the person continues it.
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { chatTitle, newChat, readChat, removeChat, saveChat, type ChatRecord, type ChatToolCall, type QueuedMessage } from './chat-store.ts';
import type { ChatEvent, ChatSession, ChatTool } from './chat.ts';
import { chatModel } from './chat-models.ts';

export interface ChatState { record: ChatRecord; busy: boolean; error?: string }
type Factory = (record: ChatRecord, onEvent: (event: ChatEvent) => void) => ChatSession;
// account: the AI account the process was started in; after a switch the next message starts it again in the new one.
interface Live { record: ChatRecord; session: ChatSession; create: Factory; handler: (event: ChatEvent) => void; account: string; error?: string }
const QUEUE_LIMIT = 50;

export function createConversations(onChange: (dir: string, id: string) => void = () => {}, account: (tool: ChatTool) => string = () => '',
  answered: (dir: string, record: ChatRecord, error: string) => void = () => {}) {
  const live = new Map<string, Live>();
  const key = (dir: string, id: string) => `${dir}\0${id}`;
  const snapshot = (entry: Live): ChatState => ({ record: entry.record, busy: entry.session.busy(), ...(entry.error ? { error: entry.error } : {}) });
  const persist = (dir: string, entry: Live) => {
    entry.record.updated = new Date().toISOString();
    try { saveChat(dir, entry.record); delete entry.error; }
    catch (e) { entry.error = e instanceof Error ? e.message : String(e); }
  };
  const setModel = (dir: string, id: string, value: unknown): ChatState => {
    const model = chatModel(value);
    const entry = live.get(key(dir, id));
    if (entry?.session.busy()) throw new Error('Wait for the answer, or stop it first.');
    const record = entry?.record ?? readChat(dir, id);
    const next = { ...record, model: model || undefined, updated: new Date().toISOString() };
    saveChat(dir, next);
    Object.assign(record, next); // Event callbacks keep this same record.
    if (entry) delete entry.error;
    onChange(dir, id);
    return entry ? snapshot(entry) : { record, busy: false };
  };
  // The question and an empty answer, then the AI is asked. Throws (with nothing added) when the session refuses.
  const start = (dir: string, entry: Live, text: string, label?: string, attachments: string[] = []) => {
    // The account changed since this process started: a new one in the account now in use (its session, kept in the
    // other account's profile, is then lost, and the conversation so far goes with the message - chat.ts).
    const now = account(entry.record.tool);
    if (entry.account !== now) { entry.session.close(); entry.session = entry.create(entry.record, entry.handler); entry.account = now; }
    const at = new Date().toISOString();
    entry.record.messages.push({ role: 'user', text, at, ...(label ? { label } : {}), ...(attachments.length ? { attachments } : {}) }, { role: 'assistant', text: '', at });
    entry.record.title ||= label ? chatTitle(label) : chatTitle(text.trim() || attachments.map((a) => a.split('/').pop()).join(', '));
    const forAi = attachments.length
      ? `${text.trim() ? `${text}\n\n` : ''}Attached files (read them before answering):\n${attachments.map((a) => `- ${join(dir, ...a.split('/'))}`).join('\n')}`
      : text;
    try { entry.session.send(forAi, entry.record.model); }
    catch (e) { entry.record.messages.splice(-2); throw e; }
    persist(dir, entry); // the question is kept even if the app closes before the answer ends
  };
  // The first queued message, when the conversation is free and its queue is not paused. A refusal pauses the queue
  // with the message back at its head, so nothing is lost.
  const next = (dir: string, id: string) => {
    const entry = live.get(key(dir, id));
    const item = entry?.record.queue?.[0];
    if (!entry || !item || entry.record.queuePaused || entry.session.busy()) return;
    entry.record.queue!.shift();
    if (!entry.record.queue!.length) delete entry.record.queue;
    try { start(dir, entry, item.text, item.label, item.attachments); }
    catch (e) {
      (entry.record.queue ??= []).unshift(item);
      entry.record.queuePaused = true;
      persist(dir, entry);
      entry.error = e instanceof Error ? e.message : String(e);
    }
    onChange(dir, id);
  };
  // Edits the queue of a conversation, live or saved (a saved one shows its queue paused: nothing sends it by itself).
  const editQueue = (dir: string, id: string, change: (record: ChatRecord) => void): ChatState => {
    const entry = live.get(key(dir, id));
    const record = entry?.record ?? readChat(dir, id);
    change(record);
    if (!record.queue?.length) { delete record.queue; delete record.queuePaused; }
    if (entry) persist(dir, entry);
    else { record.updated = new Date().toISOString(); saveChat(dir, record); }
    onChange(dir, id);
    return entry ? snapshot(entry) : { record, busy: false };
  };
  const queued = (record: ChatRecord, item: unknown): QueuedMessage => {
    const found = record.queue?.find((q) => q.id === item);
    if (!found) throw new Error('This message is not in the queue any more.');
    return found;
  };
  return {
    setModel,
    state(dir: string, id: string): ChatState {
      const entry = live.get(key(dir, id));
      if (entry) return snapshot(entry);
      // An answer cut before it said or did anything (the app ended abruptly) was saved empty: it shows as stopped.
      const record = readChat(dir, id);
      const last = record.messages.at(-1);
      if (last?.role === 'assistant' && !last.text && !last.tools?.length && !last.error) last.error = 'stopped';
      if (record.queue?.length) record.queuePaused = true;
      return { record, busy: false };
    },
    // label: the message is a request Moki wrote (Call…), shown folded under this name, which also titles the conversation.
    // attachments: files of the project (paths in it) added to the message; kept apart from its text, and given to the
    // AI by their full paths after it. A message may be only attachments.
    send(dir: string, id: string | undefined, tool: ChatTool, text: string, create: Factory, label?: string, attachments: string[] = [], model?: string): ChatState {
      if (typeof text !== 'string' || (!text.trim() && !attachments.length)) throw new Error('Write a message first.');
      if (text.length > 1_000_000) throw new Error('This message is too long.');
      let entry = id ? live.get(key(dir, id)) : undefined;
      if (entry && entry.record.tool !== tool) throw new Error('Start a new conversation to change the AI.');
      // An answer is coming: the message waits its turn (the model in use then is the conversation's).
      if (entry?.session.busy()) {
        if ((entry.record.queue?.length ?? 0) >= QUEUE_LIMIT) throw new Error('The queue is full. Wait for the answers, or remove a message from it.');
        (entry.record.queue ??= []).push({ id: randomUUID(), text, at: new Date().toISOString(), ...(label ? { label } : {}), ...(attachments.length ? { attachments } : {}) });
        persist(dir, entry);
        onChange(dir, entry.record.id);
        return snapshot(entry);
      }
      if (model !== undefined) {
        chatModel(model);
        if (id) {
          const record = entry?.record ?? readChat(dir, id);
          if (record.tool !== tool) throw new Error('Start a new conversation to change the AI.');
          if ((record.model ?? '') !== model) setModel(dir, id, model);
        }
      }
      const created = !id;
      if (!entry) {
        const record = id ? readChat(dir, id) : newChat(tool);
        if (!id && model) record.model = model;
        if (record.tool !== tool) throw new Error('Start a new conversation to change the AI.');
        if (!id) saveChat(dir, record);
        const calls = new Map<string, ChatToolCall>();
        let broke = false; // a tool ran since the last text: the next text starts a paragraph of its own
        const handler = (event: ChatEvent) => {
          const current = live.get(key(dir, record.id));
          if (!current) return;
          const answer = record.messages.at(-1);
          if (event.kind === 'session') record.sessionId = event.id;
          else if (answer?.role === 'assistant') {
            if (event.kind === 'text') { answer.text += (event.whole || broke) && answer.text.trim() ? `\n\n${event.delta}` : event.delta; broke = false; }
            if (event.kind === 'tool') broke = true;
            if (event.kind === 'tool' && !calls.has(event.id)) {
              const call: ChatToolCall = { name: event.name, summary: event.summary };
              calls.set(event.id, call);
              (answer.tools ??= []).push(call);
            }
            if (event.kind === 'tool-done') { const call = calls.get(event.id); if (call) call.ok = event.ok; }
            if (event.kind === 'turn-end') {
              if (!event.ok) answer.error = event.error || 'The AI tool stopped.';
              if (!event.ok && record.queue?.length) record.queuePaused = true; // after a stop or an error the person decides
              calls.clear();
              broke = false;
              persist(dir, current);
              if (event.ok && record.queue?.length && !record.queuePaused) setImmediate(() => next(dir, record.id));
              else if (event.error !== 'stopped') answered(dir, record, event.ok ? '' : answer.error ?? '');
            }
          }
          onChange(dir, record.id);
        };
        entry = { record, session: create(record, handler), create, handler, account: account(tool) };
        live.set(key(dir, record.id), entry);
      }
      if (entry.record.tool !== tool) throw new Error('Start a new conversation to change the AI.');
      if (entry.session.busy()) throw new Error('Wait for the answer, or stop it first.');
      try { start(dir, entry, text, label, attachments); }
      catch (e) {
        // A conversation made for this message and never started leaves nothing behind (no empty history entry).
        if (created) { entry.session.close(); live.delete(key(dir, entry.record.id)); try { removeChat(dir, entry.record.id); } catch { /* already gone */ } }
        throw e;
      }
      return snapshot(entry);
    },
    queueEdit(dir: string, id: string, item: unknown, text: unknown) {
      if (typeof text !== 'string' || !text.trim()) throw new Error('Write a message first.');
      if (text.length > 1_000_000) throw new Error('This message is too long.');
      return editQueue(dir, id, (record) => { queued(record, item).text = text; });
    },
    queueRemove(dir: string, id: string, item: unknown) {
      return editQueue(dir, id, (record) => { queued(record, item); record.queue = record.queue!.filter((q) => q.id !== item); });
    },
    // Continue: the queue goes on. A live, free conversation sends its first message now; for one not live (the app was
    // closed) that message is taken out and returned, for the caller to send it as a new message (which starts the AI).
    queueResume(dir: string, id: string): { state: ChatState; take?: QueuedMessage } {
      const entry = live.get(key(dir, id));
      if (entry) {
        delete entry.record.queuePaused;
        persist(dir, entry);
        next(dir, id);
        return { state: snapshot(entry) };
      }
      let take: QueuedMessage | undefined;
      const state = editQueue(dir, id, (record) => { delete record.queuePaused; take = record.queue?.shift(); });
      return { state, take };
    },
    // A taken message that could not be sent goes back to the head of a paused queue.
    queueReturn(dir: string, id: string, item: QueuedMessage) {
      return editQueue(dir, id, (record) => { (record.queue ??= []).unshift(item); record.queuePaused = true; });
    },
    stop(dir: string, id: string) { live.get(key(dir, id))?.session.stop(); },
    close(dir?: string, id?: string) {
      for (const [k, entry] of live) {
        if (dir && !k.startsWith(`${dir}\0`) || id && entry.record.id !== id) continue;
        if (entry.session.busy() || entry.record.queue?.length) {
          const answer = entry.record.messages.at(-1);
          if (entry.session.busy() && answer?.role === 'assistant') answer.error = 'stopped';
          if (entry.record.queue?.length) entry.record.queuePaused = true;
          persist(k.slice(0, k.indexOf('\0')), entry);
        }
        entry.session.close();
        live.delete(k);
      }
    },
    busy(dir: string) { return [...live].some(([k, entry]) => k.startsWith(`${dir}\0`) && entry.session.busy()); },
    // Leaving a workspace: the conversations waiting for a message end; one still answering goes on and is saved in
    // its own project (each one keeps the folder it started in), so switching workspace never cuts an answer.
    closeIdle() { for (const [k, entry] of live) if (!entry.session.busy()) { entry.session.close(); live.delete(k); } },
    // The project folders with an answer still coming, for "running" next to their workspace.
    busyDirs(): string[] { return [...new Set([...live].filter(([, e]) => e.session.busy()).map(([k]) => k.slice(0, k.indexOf('\0'))))]; },
  };
}
