// Speech recognition models for the chat's microphone (app/src/voice.ts): Whisper, run inside Moki, downloaded once
// after the person agrees. Each model is a fixed list of files at a fixed revision of its Hugging Face repository,
// each file with its size and SHA-256: a file that does not match is thrown away, never used. The files are kept in
// Moki's user data folder and served to the window by the moki-voice: scheme (with the WebAssembly runtime the
// window needs), so the window itself never reaches the network. The audio never comes here: it stays in the window.

import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const VOICE_SCHEME = 'moki-voice';
// base and small run on the processor (8-bit files); their -gpu versions on the graphics card (16-bit files, about
// three times faster), when the window has a WebGPU adapter with 16-bit shaders (app/src/voice.ts).
export type VoiceModel = 'base' | 'small' | 'base-gpu' | 'small-gpu';
type ModelFile = [path: string, size: number, sha256: string];
const CPU_MODELS: Record<'base' | 'small', { repo: string; revision: string; files: ModelFile[] }> = {
  base: {
    repo: 'onnx-community/whisper-base', revision: '27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c',
    files: [
      ['config.json', 2243, 'f4d0608f7d918166da7edb3e188de5ef1bfe70d9802e785d271fd88111e9cf4b'],
      ['generation_config.json', 3832, '61070cf8de25b1e9256e8e102ded49d8d24a8369ed36ef84fdf21549e68125a0'],
      ['preprocessor_config.json', 339, 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d'],
      ['tokenizer.json', 2480466, '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566'],
      ['tokenizer_config.json', 282682, '2e036e4dbacfdeb7242c7d4ec4149f4a16e86026048f94d1637e3a8ee9c6a573'],
      ['onnx/encoder_model_quantized.onnx', 23201314, '5862993336bf33acd23736071aae2b32261d3b1b2f37780194460d4ef974dd46'],
      ['onnx/decoder_model_merged_quantized.onnx', 53693315, 'fa3ef9902734ce5ae6f9ef2bdb2ba9a6c4b5785b09f4f420ce036573dc9d090b'],
    ],
  },
  small: {
    repo: 'onnx-community/whisper-small', revision: '36050c46d777d46dc4b5f43f6d90574fc38f8732',
    files: [
      ['config.json', 2227, '457854d452f17661e197d74aee12b8e74fb75ba30ebfaa7426d0d61ea1e08a18'],
      ['generation_config.json', 3893, 'f538b28220c6a6d6f1af1458d4141cacb4ef4963df3de98a19490440c412ddf0'],
      ['preprocessor_config.json', 339, 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d'],
      ['tokenizer.json', 2480466, '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566'],
      ['tokenizer_config.json', 282683, '2a4c4281cf9f51ac6ccc406fdc711a087afe6530f671fa7b80953edc498275ce'],
      ['onnx/encoder_model_quantized.onnx', 92326160, 'a43a83f3c5361cd591cfa7c36f14b43cf7cb22f47a415cc14a8d557be800fa92'],
      ['onnx/decoder_model_merged_quantized.onnx', 156750845, 'ec07c3cbb64172c39791e26ee870a65ac22b458c36722bfe2776b3dbf741e0c9'],
    ],
  },
};
// The same repository and revision; only the encoder and decoder files differ.
const onGpu = (cpu: { repo: string; revision: string; files: ModelFile[] }, encoder: ModelFile, decoder: ModelFile) =>
  ({ ...cpu, files: [...cpu.files.filter(([p]) => !p.startsWith('onnx/')), encoder, decoder] });
export const VOICE_MODELS: Record<VoiceModel, { repo: string; revision: string; files: ModelFile[] }> = {
  ...CPU_MODELS,
  'base-gpu': onGpu(CPU_MODELS.base,
    ['onnx/encoder_model_fp16.onnx', 41332612, 'ffba51b20185377c1b89362b1128148d0132de936a32b200af973da2a11a5369'],
    ['onnx/decoder_model_merged_fp16.onnx', 104727818, '2078fb08b753e3a74120e6a52446eef1b98f6152d1da43658731367a93fd71a4']),
  'small-gpu': onGpu(CPU_MODELS.small,
    ['onnx/encoder_model_fp16.onnx', 176607756, '5549cd8666ff4b694ceb128bfa48b95bdcceec29075cf2c2212f90002cc058de'],
    ['onnx/decoder_model_merged_fp16.onnx', 308583076, '22aba6c7f5193701cbe1519051b6ef097eb530ad6887b7093065ec59b830f61d']),
};
export const isVoiceModel = (v: unknown): v is VoiceModel => typeof v === 'string' && Object.hasOwn(VOICE_MODELS, v);
export const modelSize = (model: VoiceModel) => VOICE_MODELS[model].files.reduce((sum, [, size]) => sum + size, 0);

const folderOf = (root: string, model: VoiceModel) => join(root, `whisper-${model}-${VOICE_MODELS[model].revision.slice(0, 12)}`);
const READY = 'ready.json'; // written after every file was checked

export function modelReady(root: string, model: VoiceModel): boolean {
  const dir = folderOf(root, model);
  return existsSync(join(dir, READY)) && VOICE_MODELS[model].files.every(([path, size]) => statSync(join(dir, path), { throwIfNoEntry: false })?.size === size);
}

export interface Progress { model: VoiceModel; done: number; total: number }
type Fetch = (url: string, init: object) => Promise<{ ok: boolean; status: number; body: ReadableStream<Uint8Array> | null }>;

// Downloads the model's files that are not there yet, each checked before it takes its name. Throws on the first
// file that fails or does not match; what was checked stays for the next try.
// spec: the model's list (tests give their own files).
export async function downloadModel(root: string, model: VoiceModel, onProgress: (p: Progress) => void, fetchFile: Fetch = fetch,
  spec = VOICE_MODELS[model]): Promise<void> {
  const { repo, revision, files } = spec;
  const dir = folderOf(root, model);
  const total = files.reduce((sum, [, size]) => sum + size, 0);
  let done = 0;
  for (const [path, size, sha256] of files) {
    const file = join(dir, path);
    if (statSync(file, { throwIfNoEntry: false })?.size === size) { done += size; onProgress({ model, done, total }); continue; }
    mkdirSync(dirname(file), { recursive: true });
    const part = `${file}.part`;
    const unreachable = 'The model could not be downloaded. Check the internet connection and try again.';
    const response = await fetchFile(`https://huggingface.co/${repo}/resolve/${revision}/${path}`, {}).catch(() => { throw new Error(unreachable); });
    if (!response.ok || !response.body) throw new Error(unreachable);
    const hash = createHash('sha256');
    const out = createWriteStream(part);
    let failed: Error | null = null;
    out.on('error', (e) => { failed = e; }); // seen at the end (or on close after a stop), never as an uncaught error
    let got = 0;
    try {
      const reader = response.body.getReader();
      for (;;) {
        const { done: end, value } = await reader.read();
        if (end) break;
        got += value.length;
        if (got > size) throw new Error('The model file is larger than expected.');
        hash.update(value);
        if (!out.write(value)) await new Promise<void>((ok) => out.once('drain', () => ok()));
        onProgress({ model, done: done + got, total });
      }
      await new Promise<void>((ok, fail) => out.end((e?: Error | null) => (e ? fail(e) : ok())));
      if (failed) throw failed;
    } catch (e) {
      if (!out.closed) await new Promise<void>((ok) => { out.once('close', () => ok()); out.destroy(); }); // closed before it is removed
      rmSync(part, { force: true });
      throw e;
    }
    if (got !== size || hash.digest('hex') !== sha256) { rmSync(part, { force: true }); throw new Error('The downloaded model did not match its checksum and was discarded.'); }
    renameSync(part, file);
    done += size;
  }
  writeFileSync(join(dir, READY), JSON.stringify({ repo, revision, at: new Date().toISOString() }));
}

export function removeModel(root: string, model: VoiceModel): void { rmSync(folderOf(root, model), { recursive: true, force: true }); }

// moki-voice://runtime/ort.wasm (the WebAssembly runtime Vite puts in app/dist/assets, its name with a hash) and
// moki-voice://model/<model>/<file of its list>, only when the model is ready. Anything else is not found.
export function serveVoice(url: string, root: string, runtimeDir: string): { status: number; body: Buffer | null; type: string } {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return { status: 400, body: null, type: 'text/plain' }; }
  const path = decodeURIComponent(parsed.pathname).replace(/^\/+/, '');
  if (parsed.host === 'runtime' && path === 'ort.wasm') {
    const name = existsSync(runtimeDir) ? readdirSync(runtimeDir).find((f) => /^ort-wasm-simd-threaded(\.asyncify)?(-[\w-]+)?\.wasm$/.test(f)) : undefined;
    return name ? { status: 200, body: readFileSync(join(runtimeDir, name)), type: 'application/wasm' } : { status: 404, body: null, type: 'text/plain' };
  }
  const [model, ...rest] = path.split('/');
  const name = rest.join('/');
  if (parsed.host !== 'model' || !isVoiceModel(model) || !VOICE_MODELS[model].files.some(([p]) => p === name) || !modelReady(root, model)) return { status: 404, body: null, type: 'text/plain' };
  return { status: 200, body: readFileSync(join(folderOf(root, model), name)), type: name.endsWith('.json') ? 'application/json' : 'application/octet-stream' };
}
