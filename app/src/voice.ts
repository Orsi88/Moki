// The chat's voice: the microphone (text through Whisper on this computer, piece by piece while the person talks,
// app/src/voice-transcribe.ts)
// and reading an answer aloud with the system's voices. The audio stays in memory and is never written or sent.
import { confirmDialog } from './dialogs';
import { lang, t } from './i18n';
import { recall } from './prefs';
import { speakableText, speechLanguage, speechPieces, textLanguage, whisperLanguage } from './voice-spec';

export type VoiceModel = 'base' | 'small';

// The graphics card runs Whisper about three times faster than the processor; it needs WebGPU with 16-bit shaders.
let gpu: Promise<boolean> | null = null;
const hasGpu = () => gpu ??= (async () => {
  try {
    const adapter = await (navigator as unknown as { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu?.requestAdapter();
    return !!adapter?.features.has('shader-f16');
  } catch { return false; }
})();
// The files to use for the model the person chose: its graphics card version when this computer can run it.
export const modelFor = async (model: VoiceModel): Promise<string> => (await hasGpu() ? `${model}-gpu` : model);
export const MAX_RECORDING_MS = 5 * 60_000;

// ---- the microphone

export interface Recording { stop(): void; cancel(): void }
// Records from the default microphone (Moki grants the microphone, and only it, to its own window) and hands each
// piece of speech to onPiece as soon as the person pauses (speechPieces), at 16 kHz, one channel, as Whisper reads it.
export async function startRecording(onPiece: (audio: Float32Array) => void): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  const context = new AudioContext({ sampleRate: 16_000 });
  const source = context.createMediaStreamSource(stream);
  // ponytail: ScriptProcessorNode is deprecated but needs no extra module; an AudioWorklet if Chromium drops it.
  const tap = context.createScriptProcessor(4096, 1, 1);
  const pieces = speechPieces(context.sampleRate);
  tap.onaudioprocess = (e) => { const piece = pieces.push(new Float32Array(e.inputBuffer.getChannelData(0))); if (piece) onPiece(piece); };
  source.connect(tap);
  tap.connect(context.destination); // silent: the tap writes nothing to its output
  const release = () => { tap.onaudioprocess = null; source.disconnect(); tap.disconnect(); stream.getTracks().forEach((track) => track.stop()); void context.close(); };
  return {
    stop: () => { release(); const last = pieces.flush(); if (last) onPiece(last); },
    cancel: release,
  };
}

// The model is on this computer, or the person agreed and it was downloaded (progress 0..1). False: they said no.
export async function ensureModel(model: string, onProgress: (share: number) => void): Promise<boolean> {
  const bridge = window.qa;
  if (!bridge?.voiceModel) throw new Error(t('The microphone works in the Moki desktop app.'));
  const status = await bridge.voiceModel('status', model);
  if (!status.ok) throw new Error(status.error);
  if (status.value.ready) return true;
  const agreed = await confirmDialog(t('To turn your speech into text on this computer, Moki downloads the speech recognition model once ({size} MB, from Hugging Face). After that it works offline, and the audio never leaves your computer.', { size: Math.round(status.value.size / 1e6) }),
    { title: t('Download the speech model?'), confirmLabel: t('Download') });
  if (!agreed) return false;
  const off = bridge.onVoiceProgress?.((p) => { if (p.model === model) onProgress(p.done / p.total); });
  try {
    const done = await bridge.voiceModel('download', model);
    if (!done.ok) throw new Error(t(done.error));
    return true;
  } finally { off?.(); }
}

// The language the person speaks: the one picked for the conversation, else the interface's; an English interface with
// nothing picked leaves it to Whisper, which would otherwise translate Portuguese speech into English.
const spokenLanguage = () => recall('qa-language') || (lang === 'en' ? '' : lang);

// Text from a recording. The worker (and its WebAssembly runtime) loads on first use.
export async function transcribe(audio: Float32Array, model: string): Promise<string> {
  const { transcribeAudio } = await import('./voice-transcribe');
  return transcribeAudio(audio, model, whisperLanguage(spokenLanguage()));
}

// ---- reading aloud

let speaking: string | null = null; // the id of what is being read
let token = 0;
const listeners = new Set<(id: string | null) => void>();
const setSpeaking = (id: string | null) => { speaking = id; for (const l of listeners) l(id); };
export const speakingNow = () => speaking;
export const onSpeaking = (listener: (id: string | null) => void): (() => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

// The voices of this computer (they can arrive a moment after the window opens).
export function systemVoices(): Promise<SpeechSynthesisVoice[]> {
  const now = speechSynthesis.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => { speechSynthesis.removeEventListener('voiceschanged', done); resolve(speechSynthesis.getVoices()); };
    speechSynthesis.addEventListener('voiceschanged', done);
    window.setTimeout(done, 1500);
  });
}

// Reads an answer aloud, paragraph by paragraph; what was being read stops. voiceName '' = the app language's voice.
export async function speak(id: string, markdown: string, voiceName: string, rate: number): Promise<void> {
  speechSynthesis.cancel();
  const mine = ++token;
  const parts = speakableText(markdown);
  if (!parts.length) { setSpeaking(null); return; }
  const voices = await systemVoices();
  if (mine !== token) return;
  // The answer's own language: a voice of another language reads it letter by letter.
  const wanted = textLanguage(parts.join(' ')) ?? speechLanguage(spokenLanguage() || lang);
  const chosen = voices.find((v) => v.name === voiceName);
  const voice = (chosen?.lang.startsWith(wanted.slice(0, 2)) ? chosen : undefined) ?? voices.find((v) => v.lang === wanted) ?? voices.find((v) => v.lang.startsWith(wanted.slice(0, 2)));
  setSpeaking(id);
  parts.forEach((text, i) => {
    const utterance = new SpeechSynthesisUtterance(text);
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang ?? wanted;
    utterance.rate = rate;
    if (i === parts.length - 1) utterance.onend = utterance.onerror = () => { if (mine === token) setSpeaking(null); };
    speechSynthesis.speak(utterance);
  });
}

export function stopSpeaking(): void { token++; speechSynthesis.cancel(); setSpeaking(null); }
