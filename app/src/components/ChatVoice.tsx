// The chat's voice controls (app/src/voice.ts): the microphone beside Send, and the speaker on each answer.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api } from '../api';
import { t } from '../i18n';
import { ensureModel, MAX_RECORDING_MS, modelFor, onSpeaking, speak, speakingNow, startRecording, stopSpeaking, transcribe, type Recording } from '../voice';
import { IconMic, IconSpeaker, IconStop } from './Icons';

type Phase = 'idle' | 'preparing' | 'recording' | 'transcribing';

// Speaking into the chat: start (the model downloads once, after the person agrees), and the text of each piece of
// speech goes to `insert` while the person keeps talking; stop waits for the last piece; cancel drops what was not
// written yet. Nothing is sent.
export function useDictation(insert: (text: string) => void, onError: (message: string) => void) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  const recording = useRef<Recording | null>(null);
  const model = useRef('base'); // the files in use: the chosen model, on the graphics card when it can
  const timer = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve()); // the pieces, one at a time and in order
  const session = useRef(0); // a piece of an earlier or cancelled recording is not written
  const heard = useRef(false);
  const clear = () => { window.clearInterval(timer.current); recording.current = null; };

  const piece = useCallback((audio: Float32Array) => {
    const mine = session.current;
    queue.current = queue.current.then(async () => {
      if (mine !== session.current) return;
      try {
        const text = await transcribe(audio, model.current);
        if (text && mine === session.current) { heard.current = true; insert(text); }
      } catch (e) {
        if (mine === session.current) { session.current++; recording.current?.cancel(); clear(); setPhase('idle'); onError(t('The speech could not be turned into text: {reason}', { reason: e instanceof Error ? e.message : String(e) })); }
      }
    });
  }, [insert, onError]);

  const finish = useCallback(async () => {
    const rec = recording.current;
    if (!rec) return;
    clear();
    setPhase('transcribing');
    const mine = session.current;
    rec.stop();
    await queue.current;
    if (mine !== session.current) return;
    if (!heard.current) onError(t('No speech was heard.'));
    setPhase('idle');
  }, [onError]);

  const start = useCallback(async () => {
    setPhase('preparing');
    try {
      model.current = await modelFor((await api.preferences()).voiceModel);
      const ready = await ensureModel(model.current, (share) => setProgress(share));
      setProgress(null);
      if (!ready) { setPhase('idle'); return; }
      session.current++;
      heard.current = false;
      void transcribe(new Float32Array(0), model.current).catch(() => {}); // loads the model while the person talks; the first piece reports a failure
      recording.current = await startRecording(piece);
      const began = Date.now();
      setSeconds(0);
      timer.current = window.setInterval(() => {
        const ms = Date.now() - began;
        setSeconds(Math.floor(ms / 1000));
        if (ms >= MAX_RECORDING_MS) void finish();
      }, 250);
      setPhase('recording');
    } catch (e) {
      setProgress(null);
      setPhase('idle');
      const denied = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'NotFoundError');
      onError(denied ? t('No microphone could be used. Check that one is connected and allowed in the system settings.') : e instanceof Error ? t(e.message) : String(e));
    }
  }, [finish, piece, onError]);

  const cancel = useCallback(() => { session.current++; recording.current?.cancel(); clear(); setPhase('idle'); }, []);
  const toggle = useCallback(() => { if (phase === 'idle') void start(); else if (phase === 'recording') void finish(); }, [phase, start, finish]);
  useEffect(() => () => { session.current++; recording.current?.cancel(); window.clearInterval(timer.current); }, []);
  return { phase, progress, seconds, toggle, cancel };
}

export function MicButton({ dictation, disabled }: { dictation: ReturnType<typeof useDictation>; disabled?: boolean }) {
  const { phase, progress, seconds, toggle } = dictation;
  const label = phase === 'recording' ? t('Stop and turn into text (Esc cancels)')
    : phase === 'transcribing' ? t('Turning your speech into text…')
    : phase === 'preparing' ? (progress === null ? t('Getting the microphone ready…') : t('Downloading the speech model: {percent}%', { percent: Math.round(progress * 100) }))
    : t('Speak instead of typing (Ctrl+Space)');
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return <button type="button" className={`icon-btn chat-mic ${phase}`} title={label} aria-label={label} aria-pressed={phase === 'recording'}
    disabled={disabled || phase === 'preparing' || phase === 'transcribing'} onClick={toggle}>
    {phase === 'recording' ? <><IconStop size={15} /><span className="chat-mic-time" aria-hidden="true">{clock}</span></> : <IconMic size={17} />}
    {phase === 'preparing' && progress !== null && <span className="chat-mic-time" aria-hidden="true">{Math.round(progress * 100)}%</span>}
  </button>;
}

const subscribe = (listener: () => void) => onSpeaking(listener);
// Reads the answer aloud; while it reads, the same button stops it.
export function SpeakButton({ id, text }: { id: string; text: string }) {
  const reading = useSyncExternalStore(subscribe, speakingNow) === id;
  const label = reading ? t('Stop reading') : t('Read aloud');
  return <button type="button" className="icon-btn" title={label} aria-label={label} aria-pressed={reading}
    onClick={() => { if (reading) stopSpeaking(); else void api.preferences().then((p) => speak(id, text, p.voiceName, p.voiceRate)).catch(() => speak(id, text, '', 1)); }}>
    {reading ? <IconStop size={14} /> : <IconSpeaker size={14} />}
  </button>;
}
