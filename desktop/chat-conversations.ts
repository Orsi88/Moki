// Live project conversations: the process survives a hidden tab; only this project's transcript is persisted.
// `onChange`: called after each change of a live conversation (text arriving, a tool call, the end of an answer), so
// the window reads it then instead of polling.
import { join } from 'node:path';
import { chatTitle, newChat, readChat, removeChat, saveChat, type ChatRecord, type ChatToolCall } from './chat-store.ts';
import type { ChatEvent, ChatSession, ChatTool } from './chat.ts';
import { chatModel } from './chat-models.ts';

export interface ChatState { record: ChatRecord; busy: boolean; error?: string }
type Factory = (record: ChatRecord, onEvent: (event: ChatEvent) => void) => ChatSession;
interface Live { record: ChatRecord; session: ChatSession; error?: string }

export function createConversations(onChange: (dir: string, id: string) => void = () => {}) {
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
  return {
    setModel,
    state(dir: string, id: string): ChatState {
      const entry = live.get(key(dir, id));
      if (entry) return snapshot(entry);
      // An answer cut before it said or did anything (the app ended abruptly) was saved empty: it shows as stopped.
      const record = readChat(dir, id);
      const last = record.messages.at(-1);
      if (last?.role === 'assistant' && !last.text && !last.tools?.length && !last.error) last.error = 'stopped';
      return { record, busy: false };
    },
    // label: the message is a request Moki wrote (Call…), shown folded under this name, which also titles the conversation.
    // attachments: files of the project (paths in it) added to the message; kept apart from its text, and given to the
    // AI by their full paths after it. A message may be only attachments.
    send(dir: string, id: string | undefined, tool: ChatTool, text: string, create: Factory, label?: string, attachments: string[] = [], model?: string): ChatState {
      if (typeof text !== 'string' || (!text.trim() && !attachments.length)) throw new Error('Write a message first.');
      if (text.length > 1_000_000) throw new Error('This message is too long.');
      let entry = id ? live.get(key(dir, id)) : undefined;
      if (entry?.session.busy()) throw new Error('Wait for the answer, or stop it first.');
      if (entry && entry.record.tool !== tool) throw new Error('Start a new conversation to change the AI.');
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
        const session = create(record, (event) => {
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
              calls.clear();
              broke = false;
              persist(dir, current);
            }
          }
          onChange(dir, record.id);
        });
        entry = { record, session };
        live.set(key(dir, record.id), entry);
      }
      if (entry.record.tool !== tool) throw new Error('Start a new conversation to change the AI.');
      if (entry.session.busy()) throw new Error('Wait for the answer, or stop it first.');
      const at = new Date().toISOString();
      entry.record.messages.push({ role: 'user', text, at, ...(label ? { label } : {}), ...(attachments.length ? { attachments } : {}) }, { role: 'assistant', text: '', at });
      entry.record.title ||= label ? chatTitle(label) : chatTitle(text.trim() || attachments.map((a) => a.split('/').pop()).join(', '));
      const forAi = attachments.length
        ? `${text.trim() ? `${text}\n\n` : ''}Attached files (read them before answering):\n${attachments.map((a) => `- ${join(dir, ...a.split('/'))}`).join('\n')}`
        : text;
      try { entry.session.send(forAi, entry.record.model); }
      catch (e) {
        entry.record.messages.splice(-2);
        // A conversation made for this message and never started leaves nothing behind (no empty history entry).
        if (created) { entry.session.close(); live.delete(key(dir, entry.record.id)); try { removeChat(dir, entry.record.id); } catch { /* already gone */ } }
        throw e;
      }
      persist(dir, entry); // the question is kept even if the app closes before the answer ends
      return snapshot(entry);
    },
    stop(dir: string, id: string) { live.get(key(dir, id))?.session.stop(); },
    close(dir?: string, id?: string) {
      for (const [k, entry] of live) {
        if (dir && !k.startsWith(`${dir}\0`) || id && entry.record.id !== id) continue;
        if (entry.session.busy()) {
          const answer = entry.record.messages.at(-1);
          if (answer?.role === 'assistant') answer.error = 'stopped';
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
