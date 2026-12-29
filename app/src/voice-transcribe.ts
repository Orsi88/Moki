// The worker that turns speech into text (app/src/voice-worker.ts), started on the first transcription and kept for
// the next ones (the model stays loaded). Its own module, so the window loads it only when the microphone is used.
import VoiceWorker from './voice-worker.ts?worker&inline';

let worker: Worker | null = null;
let next = 0;
const waiting = new Map<number, { resolve: (text: string) => void; reject: (e: Error) => void }>();

export function transcribeAudio(audio: Float32Array, model: string, language: string | null): Promise<string> {
  if (!worker) {
    worker = new VoiceWorker();
    worker.onmessage = (event: MessageEvent<{ id: number; text?: string; error?: string }>) => {
      const job = waiting.get(event.data.id);
      waiting.delete(event.data.id);
      if (event.data.error !== undefined) job?.reject(new Error(event.data.error)); else job?.resolve(event.data.text ?? '');
    };
    worker.onerror = (e) => { for (const job of waiting.values()) job.reject(new Error(e.message || 'Speech recognition stopped.')); waiting.clear(); worker?.terminate(); worker = null; };
  }
  const id = ++next;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker!.postMessage({ id, model, audio, language }, [audio.buffer]);
  });
}
