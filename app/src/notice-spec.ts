// What a notice is (desktop/notify.ts sends it), when the window keeps it to itself, and its words. Pure: tested
// without the window (tests/notify.test.ts); app/src/notices.ts shows it.
// sound: one of api.ts NOTIFY_SOUNDS, never 'off' (an off kind sends nothing).
export interface Notice {
  kind: 'chat' | 'activity' | 'operation'; sound: 'silent' | 'chime' | 'bell' | 'pop' | 'double'; project: string; projectName: string; here: boolean;
  state: string; label: string; detail: string; chat?: { id: string; tool: string }; run?: string;
}
// What the window shows now: the project, and the chat or run open in front ('' for none). Null: no project open.
export interface Viewing { project: string; chat: string; run: string }

// A notice is shown unless the window has the focus and shows that chat (or run) of that project.
export function shouldShow(n: Notice, now: Viewing | null, focused: boolean): boolean {
  if (!focused || !now || now.project !== n.project) return true;
  return n.chat ? now.chat !== n.chat.id : now.run !== n.run;
}

const HEADLINE: Record<string, string> = {
  'chat:answered': 'The AI answered', 'chat:failed': 'The AI stopped with an error',
  'activity:completed': 'Activity finished', 'activity:awaiting-approval': 'Activity waiting for your approval',
  'activity:awaiting-input': 'Activity waiting for your answer', 'activity:blocked': 'Activity blocked',
  'operation:done': 'Step delivered', 'operation:awaiting-approval': 'Step waiting for your approval', 'operation:failed': 'Step failed',
};

// The words of a notice; `translate` is the window's t (kept out so this file runs without the window).
export function noticeText(n: Notice, translate: (text: string) => string = (x) => x): { title: string; body: string } {
  const headline = HEADLINE[`${n.kind}:${n.state}`] ?? n.state;
  return { title: `${n.projectName} · ${translate(headline)}`, body: n.detail ? `${n.label}: ${n.detail}` : n.label };
}

