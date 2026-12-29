// Notices from the main process (desktop/notify.ts): shown as a system notification, with the kind's sound played here
// (Windows does not let a notification choose its sound), unless the person is looking at that very chat or run.
import type { NotifySound } from './api';
import { t } from './i18n';
import { noticeText, shouldShow, type Notice, type Viewing } from './notice-spec';

export type { Notice, Viewing };
let viewing: Viewing | null = null;
export const setViewing = (next: Viewing | null) => { viewing = next; };

// Each sound is a few short tones made here: no audio files. [frequency Hz, start s, length s]
const TONES: Record<Exclude<NotifySound, 'off' | 'silent'>, { wave: OscillatorType; notes: [number, number, number][] }> = {
  chime: { wave: 'sine', notes: [[880, 0, 0.18], [1320, 0.12, 0.32]] },
  bell: { wave: 'triangle', notes: [[660, 0, 0.5], [990, 0.02, 0.45], [1320, 0.04, 0.35]] },
  pop: { wave: 'sine', notes: [[520, 0, 0.09]] },
  double: { wave: 'square', notes: [[740, 0, 0.08], [740, 0.14, 0.08]] },
};
let audio: AudioContext | null = null;
export function playSound(sound: NotifySound): void {
  if (sound === 'off' || sound === 'silent') return;
  try {
    audio ??= new AudioContext();
    const { wave, notes } = TONES[sound];
    const at = audio.currentTime + 0.01;
    for (const [freq, start, length] of notes) {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = wave;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(wave === 'square' ? 0.05 : 0.15, at + start);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + start + length);
      osc.connect(gain).connect(audio.destination);
      osc.start(at + start);
      osc.stop(at + start + length + 0.02);
    }
  } catch { /* no audio device: the notification still shows */ }
}

// Listens for notices for the life of the window; `open` takes the person to what a clicked notice is about.
export function listenForNotices(open: (n: Notice) => void): () => void {
  const off = window.qa?.onNotice?.((raw) => {
    const n = raw as Notice;
    if (!n || typeof n.project !== 'string' || !shouldShow(n, viewing, document.hasFocus())) return;
    const { title, body } = noticeText(n, t);
    try {
      const shown = new Notification(title, { body, silent: true, icon: new URL('notify-cup.png', document.baseURI).href, tag: `${n.project}:${n.chat?.id ?? n.run ?? ''}` });
      shown.onclick = () => { window.qa?.showMain?.(); if (n.here) open(n); };
    } catch { /* notifications unavailable: the sound still tells */ }
    playSound(n.sound);
  });
  return off ?? (() => {});
}
