// Speech to text for the chat's microphone, off the window's thread (started by app/src/voice.ts as an inline worker).
// Whisper through transformers.js on ONNX WebAssembly: the runtime and the model files come from moki-voice://
// (desktop/voice-models.ts), never from the network; the audio arrives here as samples and never leaves.
import { env, pipeline } from '@huggingface/transformers';

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = 'moki-voice://model/';
env.useBrowserCache = false; // the files are already on disk: no second copy in the browser's cache
env.useWasmCache = false;
const onnx = env.backends.onnx as unknown as { wasm: { wasmPaths?: unknown; wasmBinary?: ArrayBuffer; numThreads?: number } };
delete onnx.wasm.wasmPaths; // the loader is built in (vite.config.ts); only the binary is fetched, from moki-voice://
onnx.wasm.numThreads = 1; // no SharedArrayBuffer in this window

type Transcriber = (audio: Float32Array, options: Record<string, unknown>) => Promise<{ text: string } | { text: string }[]>;
const loaded = new Map<string, Promise<Transcriber>>();
const transcriber = (model: string): Promise<Transcriber> => {
  let p = loaded.get(model);
  if (!p) {
    p = (async () => {
      onnx.wasm.wasmBinary ??= await (await fetch('moki-voice://runtime/ort.wasm')).arrayBuffer();
      return await pipeline('automatic-speech-recognition', model, model.endsWith('-gpu') ? { dtype: 'fp16', device: 'webgpu' } : { dtype: 'q8', device: 'wasm' }) as unknown as Transcriber;
    })();
    p.catch(() => loaded.delete(model)); // a failed start can be tried again
    loaded.set(model, p);
  }
  return p;
};

self.onmessage = async (event: MessageEvent<{ id: number; model: string; audio: Float32Array; language: string | null }>) => {
  const { id, model, audio, language } = event.data;
  try {
    const run = await transcriber(model);
    if (!audio.length) { self.postMessage({ id, text: '' }); return; } // only loading the model, while the person talks
    const out = await run(audio, { ...(language ? { language } : {}), task: 'transcribe', chunk_length_s: 30, stride_length_s: 5 });
    const text = (Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text).replace(/\s+/g, ' ').trim();
    self.postMessage({ id, text });
  } catch (e) {
    self.postMessage({ id, error: e instanceof Error ? e.message : String(e) });
  }
};
