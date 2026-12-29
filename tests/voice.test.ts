// The chat's voice: what of an answer is read aloud (app/src/voice-spec.ts), and the speech models (desktop/voice-models.ts):
// a file is used only when it matches its checksum, and the moki-voice: scheme serves only the runtime and the listed files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { speakableText, speechLanguage, speechPieces, textLanguage, whisperLanguage } from '../app/src/voice-spec.ts';
import { downloadModel, modelReady, serveVoice, VOICE_MODELS } from '../desktop/voice-models.ts';

test('voice: an answer is read as text, without code, diagrams, tables or Markdown marks; a chart says its title', () => {
  const answer = [
    '## 1. O que mudou', '', 'O **Watson** ficou mais curto: veja `chronicle` e o [guia](docs/x.md).', '',
    '```ts', 'const secret = 1;', '```', '', '| a | b |', '|---|---|', '| 1 | 2 |', '',
    '```chart', '{"type":"bar","title":"Defeitos por área","labels":["a"],"series":[{"name":"n","values":[1]}]}', '```', '',
    '- primeiro item', '- segundo *item*', '', '> **Note:** a fórmula $x^2$ vale.', '---', '![print](a.png)',
  ].join('\n');
  assert.deepEqual(speakableText(answer), [
    '1. O que mudou', 'O Watson ficou mais curto: veja chronicle e o guia.', 'Defeitos por área', 'primeiro item', 'segundo item', 'Note: a fórmula x^2 vale.',
  ]);
  assert.deepEqual(speakableText('```mermaid\nflowchart LR\n```\n\n|x|'), [], 'nothing to read');
  assert.equal(whisperLanguage('pt-BR'), 'portuguese');
  assert.equal(whisperLanguage('Portuguese (pt-BR)'), 'portuguese');
  assert.equal(whisperLanguage('English'), 'english');
  assert.equal(whisperLanguage('Deutsch'), null, 'an unknown language is detected, never forced to English');
  assert.equal(speechLanguage('es'), 'es-ES');
  assert.equal(speechLanguage('Portuguese (pt-BR)'), 'pt-BR');
  assert.equal(textLanguage('Não encontrei o arquivo, mas é fácil criar um para você.'), 'pt-BR');
  assert.equal(textLanguage('The file is missing, and it is easy to create one for you.'), 'en-US');
  assert.equal(textLanguage('OK'), null);
});

// Feeds seconds of sound (a tone) or silence, in the microphone's frames, and returns the pieces' lengths in seconds.
function pieces(plan: [kind: 'speech' | 'quiet', seconds: number][]): number[] {
  const split = speechPieces(16_000), out: number[] = [];
  for (const [kind, seconds] of plan) {
    for (let i = 0; i < seconds * 16_000 / 4096; i++) {
      const frame = new Float32Array(4096).map((_, j) => kind === 'speech' ? 0.3 * Math.sin(j / 5) : (j % 2 ? 0.001 : -0.001));
      const piece = split.push(frame);
      if (piece) out.push(Math.round(piece.length / 1600) / 10);
    }
  }
  const last = split.flush();
  if (last) out.push(Math.round(last.length / 1600) / 10);
  return out;
}

test('voice: speech is cut into pieces at each pause, silence is never transcribed, and a long sentence is cut at 10 s', () => {
  const two = pieces([['quiet', 2], ['speech', 1.5], ['quiet', 1], ['speech', 2]]);
  assert.equal(two.length, 2, 'one piece per sentence');
  assert.ok(two[0] < 3, 'the silence before the first word is not kept whole');
  assert.deepEqual(pieces([['quiet', 5]]), [], 'only silence: nothing for Whisper to invent words from');
  const long = pieces([['speech', 25]]);
  assert.ok(long.length === 3 && long[0] <= 10.3, `cut every 10 s without a pause, got ${long}`);
});

const body = (bytes: Buffer) => new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array(bytes)); c.close(); } });

test('voice models: a file that matches its checksum is kept; one that does not, or is larger, is thrown away', async () => {
  const root = mkdtempSync(join(tmpdir(), 'moki-voice-'));
  try {
    const good = Buffer.from('{"model":"whisper"}');
    const spec = { repo: 'x/y', revision: 'r', files: [['config.json', good.length, createHash('sha256').update(good).digest('hex')]] as [string, number, string][] };
    const asked: string[] = [];
    const progress: number[] = [];
    await downloadModel(root, 'base', (p) => progress.push(p.done), async (url) => { asked.push(url); return { ok: true, status: 200, body: body(good) }; }, spec);
    assert.deepEqual(asked, ['https://huggingface.co/x/y/resolve/r/config.json'], 'a fixed revision');
    assert.equal(progress.at(-1), good.length);
    const dir = join(root, `whisper-base-${VOICE_MODELS.base.revision.slice(0, 12)}`);
    assert.ok(existsSync(join(dir, 'config.json')) && existsSync(join(dir, 'ready.json')));
    rmSync(dir, { recursive: true });
    const tampered = Buffer.from('{"model":"whispeR"}');
    await assert.rejects(downloadModel(root, 'base', () => {}, async () => ({ ok: true, status: 200, body: body(tampered) }), spec), /checksum/);
    await assert.rejects(downloadModel(root, 'base', () => {}, async () => ({ ok: true, status: 200, body: body(Buffer.concat([good, good])) }), spec), /larger/);
    await assert.rejects(downloadModel(root, 'base', () => {}, async () => ({ ok: false, status: 404, body: null }), spec), /could not be downloaded/);
    await assert.rejects(downloadModel(root, 'base', () => {}, async () => { throw new TypeError('fetch failed'); }, spec), /could not be downloaded/);
    assert.ok(!existsSync(join(dir, 'config.json')) && !existsSync(join(dir, 'config.json.part')) && !existsSync(join(dir, 'ready.json')), 'nothing unchecked is left');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('voice models: moki-voice: serves the runtime and a ready model\'s listed files only', () => {
  const root = mkdtempSync(join(tmpdir(), 'moki-voice-serve-'));
  const runtime = join(root, 'assets');
  try {
    mkdirSync(runtime);
    writeFileSync(join(runtime, 'ort-wasm-simd-threaded-Ab12.wasm'), 'wasm');
    assert.equal(serveVoice('moki-voice://runtime/ort.wasm', root, runtime).status, 200);
    assert.equal(serveVoice('moki-voice://runtime/other.wasm', root, runtime).status, 404);
    assert.equal(serveVoice('moki-voice://model/base/config.json', root, runtime).status, 404, 'not downloaded yet');
    const dir = join(root, `whisper-base-${VOICE_MODELS.base.revision.slice(0, 12)}`);
    for (const [path, size] of VOICE_MODELS.base.files) { mkdirSync(join(dir, path, '..'), { recursive: true }); writeFileSync(join(dir, path), ''); truncateSync(join(dir, path), size); }
    assert.equal(modelReady(root, 'base'), false, 'files without the check are not ready');
    writeFileSync(join(dir, 'ready.json'), '{}');
    assert.equal(modelReady(root, 'base'), true);
    assert.equal(serveVoice('moki-voice://model/base/config.json', root, runtime).status, 200);
    writeFileSync(join(dir, 'notes.txt'), 'x');
    for (const url of ['moki-voice://model/base/notes.txt', 'moki-voice://model/base/../../secret', 'moki-voice://model/large/config.json', 'moki-voice://elsewhere/base/config.json', 'not a url']) {
      assert.notEqual(serveVoice(url, root, runtime).status, 200, url);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});
