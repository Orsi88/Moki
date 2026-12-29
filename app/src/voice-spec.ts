// The chat's voice, the parts that need no window (tests/voice.test.ts): what of an answer is read aloud, and the
// language Whisper is told to expect. app/src/voice.ts records, transcribes and speaks.

// An answer as it should sound: the text, without Markdown marks. Code, diagrams and the other blocks are skipped;
// a chart says its title; a table is skipped (rows read aloud are noise). Paragraphs stay apart, so they can be read one by one.
export function speakableText(markdown: string): string[] {
  const parts: string[] = [];
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  let paragraph: string[] = [];
  const flush = () => { const text = paragraph.join(' ').replace(/\s+/g, ' ').trim(); if (/[\p{L}\p{N}]/u.test(text)) parts.push(text); paragraph = []; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = line.match(/^\s*(```+|~~~+)\s*([\w-]*)/);
    if (fence) {
      flush();
      const body: string[] = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith(fence[1]); i++) body.push(lines[i]);
      if (fence[2] === 'chart') { try { const title = (JSON.parse(body.join('\n')) as { title?: unknown }).title; if (typeof title === 'string') parts.push(inline(title)); } catch { /* not a chart */ } }
      continue;
    }
    if (/^\s*\|/.test(line) || /^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line) || /^\s*\$\$\s*$/.test(line)) { flush(); continue; }
    if (!line.trim()) { flush(); continue; }
    if (/^\s*(#{1,6}\s|[-*+]\s|\d+[.)]\s)/.test(line)) flush(); // a heading or a list item is a part of its own
    paragraph.push(inline(line));
  }
  flush();
  return parts;
}

// One line without its marks: heading, quote and list markers, emphasis, inline code, links (their text), pictures,
// HTML tags and the $ of formulas.
function inline(text: string): string {
  const quoted = text.replace(/^\s*>+\s?/, '');
  const heading = /^\s*#{1,6}\s+/.test(quoted);
  return (heading ? quoted.replace(/^\s*#{1,6}\s+/, '') : quoted.replace(/^\s*([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/, '')) // "## 1. Title" keeps its number
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|[^\w*])[*_]([^*_\s][^*_]*?)[*_](?![\w*])/g, '$1$2')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/\$([^$]+)\$/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

// The language the person talks to the AI in ("Portuguese (pt-BR)", "pt-BR"…); null lets Whisper detect it.
// Forcing English on Portuguese speech makes Whisper translate it, so an unknown language is never guessed.
export const whisperLanguage = (spoken: string): string | null => /^pt|portug/i.test(spoken) ? 'portuguese'
  : /^es|spanish|espa/i.test(spoken) ? 'spanish' : /^en|english|ingl/i.test(spoken) ? 'english' : null;
// The language an answer is written in, by its most common words; null when too short to tell.
// ponytail: word counts, not a language detector; enough for pt/es/en answers.
const WORDS: Record<string, RegExp> = {
  'pt-BR': /\b(não|que|é|para|com|uma|você|está|são|isso|também|os|as|do|da|em)\b/gi,
  'es-ES': /\b(que|es|para|con|una|usted|está|son|esto|también|los|las|del|el|en|y)\b/gi,
  'en-US': /\b(the|and|is|to|of|you|that|it|for|with|this|are)\b/gi,
};
export function textLanguage(text: string): string | null {
  const [best, count] = Object.entries(WORDS).map(([l, re]) => [l, text.match(re)?.length ?? 0] as const).sort((a, b) => b[1] - a[1])[0];
  return count >= 2 ? best : null;
}
// The language of the voice that reads an answer, when the person did not choose one.
export const speechLanguage = (spoken: string): string => ({ portuguese: 'pt-BR', spanish: 'es-ES' } as Record<string, string>)[whisperLanguage(spoken) ?? ''] ?? 'en-US';

// Splits the microphone's samples into the pieces Whisper transcribes while the person is still talking: a piece ends
// at a short pause after some speech, or at maxSeconds without one. A piece with no speech is dropped: Whisper turns
// silence into invented words ("Obrigado.").
// ponytail: loudness against the room's noise, not a voice detector; a noisy room cuts at maxSeconds instead.
export function speechPieces(rate = 16_000, { pause = 0.7, minSpeech = 0.5, maxSeconds = 10 } = {}) {
  let frames: Float32Array[] = [];
  let length = 0, spoken = 0, quiet = 0;
  let floor = 0.005; // the room's noise, learned from the quiet frames
  const take = (): Float32Array | null => {
    const had = spoken >= minSpeech * rate;
    const out = new Float32Array(length);
    let at = 0;
    for (const f of frames) { out.set(f, at); at += f.length; }
    frames = []; length = 0; spoken = 0; quiet = 0;
    return had ? out : null;
  };
  return {
    // A frame of samples in; a finished piece out, or null.
    push(frame: Float32Array): Float32Array | null {
      let sum = 0;
      for (const s of frame) sum += s * s;
      const level = Math.sqrt(sum / frame.length);
      const speech = level > Math.max(0.01, floor * 3);
      if (!speech) floor = floor * 0.95 + level * 0.05;
      frames.push(frame); length += frame.length;
      if (speech) { spoken += frame.length; quiet = 0; } else quiet += frame.length;
      // Silence before the first word: only its last half second is kept, so the start of a word is not cut.
      while (spoken === 0 && frames.length > 1 && length - frames[0].length >= 0.5 * rate) { length -= frames.shift()!.length; quiet = length; }
      if ((spoken >= minSpeech * rate && quiet >= pause * rate) || length >= maxSeconds * rate) return take();
      return null;
    },
    // What is left when the recording stops.
    flush: (): Float32Array | null => (length ? take() : null),
  };
}
