// Live editing of a Word document the person has open (Windows, Microsoft Word): the AI of a Moki chat reads and changes
// it through Moki's MCP server (ide/mcp/server.ts) and the person watches each change happen in Word. Word is driven by
// its own automation (COM) from one Windows PowerShell process per call; Node's standard library only.
// Guards: only documents inside the project's folders are read or changed, pictures come only from those folders, every
// operation on a paragraph names the start of the text it read (a paragraph changed meanwhile refuses the whole call),
// and a call is one entry of Word's undo list: all its operations apply, or none, and Ctrl+Z takes them back together.
// Data crosses the process boundary as base64 of UTF-8 JSON, so accents survive any console code page.
// ponytail: one PowerShell per call (about a second); a long-lived one if the AI ever needs many small calls.

import { spawn } from 'node:child_process';
import { existsSync, realpathSync, statSync } from 'node:fs';
import { extname, isAbsolute, join, relative, resolve } from 'node:path';

export class WordLiveError extends Error {}

export interface WordParagraph { n: number; style: string; text: string; table: boolean; pictures: number }
export interface WordReading { path: string; total: number; paragraphs: WordParagraph[] }
export type WordOp =
  | { op: 'insertParagraph'; after: number; expect?: string; text: string; style?: string }
  | { op: 'replaceText'; paragraph: number; expect: string; text: string }
  | { op: 'setStyle'; paragraph: number; expect: string; style: string }
  | { op: 'deleteParagraph'; paragraph: number; expect: string }
  | { op: 'insertImage'; after: number; expect?: string; file: string; width?: number }
  | { op: 'insertTable'; after: number; expect?: string; rows: string[][]; style?: string };

const OPS = ['insertParagraph', 'replaceText', 'setStyle', 'deleteParagraph', 'insertImage', 'insertTable'];
const PICTURES = new Set(['.png', '.jpg', '.jpeg', '.gif', '.bmp']);
const WORD_FILES = new Set(['.docx', '.docm', '.doc', '.dotx', '.rtf']);
const MAX_OPS = 200;
const MAX_TEXT = 20_000;
const MAX_READ = 400; // paragraphs per read

// Folders the project's files live in; `write` leaves out those whose writing is blocked.
export interface WordBases { read: string[]; write: string[] }

const real = (path: string): string | null => { try { return realpathSync(path); } catch { return null; } };
const within = (base: string, file: string): boolean => {
  const rel = relative(base, file);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
};
// The real path of `file` when it is inside one of `bases`, else null (symlinks followed, as everywhere in Moki).
export function confined(bases: string[], file: string): string | null {
  const target = real(file);
  if (!target) return null;
  const fold = (path: string) => (process.platform === 'win32' ? path.toLowerCase() : path); // Windows paths ignore case
  return bases.some((base) => { const b = real(base); return Boolean(b && within(fold(b), fold(target))); }) ? target : null;
}

const count = (value: unknown, name: string, min: number): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > 1_000_000) throw new WordLiveError(`${name} must be a whole number from ${min}.`);
  return value;
};
const text = (value: unknown, name: string, allowEmpty = true): string => {
  if (typeof value !== 'string' || value.length > MAX_TEXT || (!allowEmpty && !value.trim())) throw new WordLiveError(`${name} must be text (up to ${MAX_TEXT} characters).`);
  return value.replace(/\r\n?/g, '\n');
};
const optional = (value: unknown, name: string) => (value === undefined ? undefined : text(value, name, false));

// One operation as the AI sent it, checked; a picture becomes the real path of a file inside the project.
export function validateOp(raw: unknown, bases: string[], projectDir: string): WordOp {
  if (!raw || typeof raw !== 'object') throw new WordLiveError('Each operation is an object with "op".');
  const o = raw as Record<string, unknown>;
  const op = String(o.op);
  if (!OPS.includes(op)) throw new WordLiveError(`Unknown operation "${op}". Use ${OPS.join(', ')}.`);
  switch (op) {
    case 'insertParagraph': return { op, after: count(o.after, 'after', 0), expect: optional(o.expect, 'expect'), text: text(o.text, 'text').replace(/\n/g, ' '), style: optional(o.style, 'style') };
    case 'replaceText': return { op, paragraph: count(o.paragraph, 'paragraph', 1), expect: text(o.expect, 'expect'), text: text(o.text, 'text').replace(/\n/g, ' ') };
    case 'setStyle': return { op, paragraph: count(o.paragraph, 'paragraph', 1), expect: text(o.expect, 'expect'), style: text(o.style, 'style', false) };
    case 'deleteParagraph': return { op, paragraph: count(o.paragraph, 'paragraph', 1), expect: text(o.expect, 'expect') };
    case 'insertImage': {
      const name = text(o.file, 'file', false);
      const file = confined(bases, isAbsolute(name) ? name : resolve(projectDir, name));
      if (!file || !PICTURES.has(extname(file).toLowerCase()) || !statSync(file).isFile()) throw new WordLiveError(`"${name}" is not a picture (PNG, JPEG, GIF or BMP) of this project.`);
      const width = o.width === undefined ? undefined : count(o.width, 'width', 16);
      return { op, after: count(o.after, 'after', 0), expect: optional(o.expect, 'expect'), file, width };
    }
    default: {
      const rows = o.rows;
      if (!Array.isArray(rows) || !rows.length || rows.length > 200) throw new WordLiveError('rows must be a list of 1 to 200 rows, each a list of cell texts.');
      const width = Math.max(...rows.map((r) => (Array.isArray(r) ? r.length : 0)));
      if (width < 1 || width > 30) throw new WordLiveError('A table has 1 to 30 columns.');
      const cells = rows.map((r) => Array.from({ length: width }, (_, i) => (Array.isArray(r) && r[i] !== undefined ? text(String(r[i]), 'cell').replace(/\n/g, ' ') : '')));
      return { op: 'insertTable', after: count(o.after, 'after', 0), expect: optional(o.expect, 'expect'), rows: cells, style: optional(o.style, 'style') };
    }
  }
}

// The document to work on: one open in Word whose file is inside the project.
function documentPath(bases: string[], doc: unknown): string {
  if (typeof doc !== 'string' || !doc.trim()) throw new WordLiveError('Name the document (its path, as moki_word_open lists it).');
  const file = confined(bases, doc);
  if (!file || !WORD_FILES.has(extname(file).toLowerCase())) throw new WordLiveError('Only Word documents inside this project\'s folders can be read or changed. Save it in the project first.');
  return file;
}

// The script Word runs: shared helpers, then the action. Paragraph text is read without its mark (\r) and cell marks.
const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$in = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())) | ConvertFrom-Json
function Reply($value) { [Console]::Out.Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(($value | ConvertTo-Json -Depth 6 -Compress)))) }
try { $word = [Runtime.InteropServices.Marshal]::GetActiveObject('Word.Application') } catch { Reply @{ error = 'no-word' }; exit 0 }
function Clean($t) { return ($t -replace "[\r\a\x0b\x0c]+$", '') -replace "[\r\a]", ' ' }
function Body($p) { $r = $p.Range.Duplicate; if ($r.End -gt $r.Start) { $last = $r.Text.Substring($r.Text.Length - 1); if ($last -eq [string][char]13 -or $last -eq [string][char]7) { $r.MoveEnd(1, -1) | Out-Null } }; return $r }
function Docs() { $all = @(); foreach ($d in $word.Documents) { $all += $d }; return $all }
if ($in.action -eq 'list') { Reply @{ documents = @(Docs | ForEach-Object { @{ path = $_.FullName; name = $_.Name } }) }; exit 0 }
$doc = $null; foreach ($d in (Docs)) { if ($d.FullName -ieq $in.doc) { $doc = $d } }
if (-not $doc) { Reply @{ error = 'not-open' }; exit 0 }
if ($in.action -eq 'read') {
  $total = $doc.Paragraphs.Count; $list = @()
  $last = [Math]::Min($total, $in.from + $in.count - 1)
  for ($i = $in.from; $i -le $last; $i++) {
    $p = $doc.Paragraphs.Item($i)
    $list += @{ n = $i; style = [string]$p.Range.Style.NameLocal; text = (Clean $p.Range.Text); table = [bool]$p.Range.Information(12); pictures = [int]$p.Range.InlineShapes.Count }
  }
  Reply @{ total = $total; paragraphs = $list }; exit 0
}
function Para($n) { if ($n -lt 1 -or $n -gt $doc.Paragraphs.Count) { throw "range:$n" }; return $doc.Paragraphs.Item($n) }
function Check($n, $expect) {
  if ($null -eq $expect) { return }
  $now = (Clean (Para $n).Range.Text) -replace '\s+', ' '
  $want = ([string]$expect) -replace '\s+', ' '
  if (-not $now.Trim().StartsWith($want.Trim())) { throw "conflict:$n" }
}
# A new empty paragraph after paragraph $after (0: at the start). It takes the style Word gives the line after that one
# (a heading's next style is body text), as pressing Enter there would.
function NewAfter($after) {
  if ($after -eq 0) { $doc.Range(0, 0).InsertParagraphBefore(); return $doc.Paragraphs.Item(1) }
  $before = Para $after; $before.Range.InsertParagraphAfter(); $p = $doc.Paragraphs.Item($after + 1)
  try { $p.Style = $before.Range.Style.NextParagraphStyle.NameLocal } catch { }
  return $p
}
$changed = $false
$word.UndoRecord.StartCustomRecord('Moki')
try {
  foreach ($o in $in.ops) {
    switch ($o.op) {
      'insertParagraph' { if ($o.after -gt 0) { Check $o.after $o.expect }; $changed = $true; $p = NewAfter $o.after; (Body $p).Text = $o.text; if ($o.style) { $p.Style = $o.style } }
      'replaceText' { Check $o.paragraph $o.expect; $changed = $true; (Body (Para $o.paragraph)).Text = $o.text }
      'setStyle' { Check $o.paragraph $o.expect; $changed = $true; (Para $o.paragraph).Style = $o.style }
      'deleteParagraph' { Check $o.paragraph $o.expect; $changed = $true; (Para $o.paragraph).Range.Delete() | Out-Null }
      'insertImage' {
        if ($o.after -gt 0) { Check $o.after $o.expect }; $changed = $true
        $p = NewAfter $o.after; $r = Body $p; $r.Collapse(1)
        $shape = $doc.InlineShapes.AddPicture($o.file, $false, $true, $r)
        $shape.LockAspectRatio = -1
        $max = $doc.PageSetup.PageWidth - $doc.PageSetup.LeftMargin - $doc.PageSetup.RightMargin
        if ($o.width) { $shape.Width = [Math]::Min($max, $o.width * 0.75) } elseif ($shape.Width -gt $max) { $shape.Width = $max }
      }
      'insertTable' {
        if ($o.after -gt 0) { Check $o.after $o.expect }; $changed = $true
        $p = NewAfter $o.after; $rows = @($o.rows); $cols = @($rows[0]).Count
        $t = $doc.Tables.Add($p.Range, $rows.Count, $cols)
        if ($o.style) { $t.Style = $o.style } else { $t.Borders.Enable = $true }
        for ($i = 0; $i -lt $rows.Count; $i++) { $row = @($rows[$i]); for ($j = 0; $j -lt $cols; $j++) { $t.Cell($i + 1, $j + 1).Range.Text = [string]$row[$j] } }
      }
    }
  }
  $word.UndoRecord.EndCustomRecord()
  Reply @{ total = $doc.Paragraphs.Count }
} catch {
  $word.UndoRecord.EndCustomRecord()
  if ($changed) { $doc.Undo(1) | Out-Null }
  Reply @{ error = [string]$_.Exception.Message }
}
`;

// What Word answered, or why it could not. The messages tell the AI (and the person) what to do.
function answer(raw: Record<string, unknown>): Record<string, unknown> {
  const error = typeof raw.error === 'string' ? raw.error : '';
  if (!error) return raw;
  if (error === 'no-word') throw new WordLiveError('Microsoft Word is not open. Ask the person to open the document in Word.');
  if (error === 'not-open') throw new WordLiveError('This document is not open in Word. Ask the person to open it, then list the documents again.');
  const conflict = /conflict:(\d+)/.exec(error);
  if (conflict) throw new WordLiveError(`Paragraph ${conflict[1]} no longer starts with the text you read (the person may have changed it). Nothing was changed: read again.`);
  const range = /range:(\d+)/.exec(error);
  if (range) throw new WordLiveError(`There is no paragraph ${range[1]} now. Nothing was changed: read again.`);
  if (/0x80010001|RPC_E_CALL_REJECTED|rejected/i.test(error)) throw new WordLiveError('Word is busy (a dialog may be open in it). Ask the person to close it, then try again.');
  throw new WordLiveError(`Word refused the change, and nothing was changed: ${error}`);
}

type Runner = (script: string, input: string) => Promise<string>;
// Windows PowerShell (5.1) has GetActiveObject; PowerShell 7 does not. The script goes encoded, the data on stdin.
export const runPowerShell: Runner = (script, input) => new Promise((done, fail) => {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const exe = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const child = spawn(existsSync(exe) ? exe : 'powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], { windowsHide: true });
  let out = '';
  let err = '';
  const timer = setTimeout(() => { child.kill(); fail(new WordLiveError('Word did not answer in time. Ask the person whether a dialog is open in Word.')); }, 90_000);
  child.stdout.on('data', (d: Buffer) => { out += d.toString('ascii'); });
  child.stderr.on('data', (d: Buffer) => { err += d.toString(); });
  child.on('error', (e) => { clearTimeout(timer); fail(new WordLiveError(`PowerShell could not start: ${e.message}`)); });
  child.on('close', () => {
    clearTimeout(timer);
    const line = out.trim().split(/\s+/).pop() ?? '';
    if (!line) { fail(new WordLiveError(`Word automation failed${err.trim() ? `: ${err.trim().split('\n')[0]}` : '.'}`)); return; }
    done(Buffer.from(line, 'base64').toString('utf8'));
  });
  child.stdin.end(Buffer.from(input, 'utf8').toString('base64'));
});

// The script and the data of one call, for runPowerShell (and for the tests, which have no Word).
export const wordCall = (data: Record<string, unknown>) => ({ script: SCRIPT, input: JSON.stringify(data) });

async function call(data: Record<string, unknown>, run: Runner): Promise<Record<string, unknown>> {
  if (process.platform !== 'win32' && run === runPowerShell) throw new WordLiveError('Live Word editing works on Windows, with Microsoft Word.');
  const { script, input } = wordCall(data);
  let parsed: unknown;
  try { parsed = JSON.parse(await run(script, input)); } catch (e) { if (e instanceof WordLiveError) throw e; throw new WordLiveError('Word answered something Moki could not read.'); }
  return answer(parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {});
}

// The documents open in Word that belong to the project.
export async function wordDocuments(bases: WordBases, run: Runner = runPowerShell): Promise<{ path: string; name: string }[]> {
  const listed = (await call({ action: 'list' }, run)).documents;
  const all = (Array.isArray(listed) ? listed : listed ? [listed] : []) as { path: string; name: string }[];
  return all.filter((d) => typeof d.path === 'string' && confined(bases.read, d.path)).map((d) => ({ path: d.path, name: String(d.name ?? '') }));
}

// Word gives a picture's place in the text as "/": a paragraph that is only pictures reads as [picture].
const pictureText = (text: string, pictures: number) => (pictures > 0 && !text.replace(/\//g, '').trim() ? Array(pictures).fill('[picture]').join(' ') : text);

// Paragraphs `from`..`from + count - 1` (numbered from 1, tables included cell by cell), with their style and text.
export async function wordRead(bases: WordBases, doc: unknown, from: unknown = 1, many: unknown = 120, run: Runner = runPowerShell): Promise<WordReading> {
  const path = documentPath(bases.read, doc);
  const start = from === undefined ? 1 : count(from, 'from', 1);
  const size = Math.min(MAX_READ, many === undefined ? 120 : count(many, 'count', 1));
  const got = await call({ action: 'read', doc: path, from: start, count: size }, run);
  const list = (Array.isArray(got.paragraphs) ? got.paragraphs : got.paragraphs ? [got.paragraphs] : []) as WordParagraph[];
  return { path, total: Number(got.total) || 0, paragraphs: list.map((p) => ({ n: Number(p.n), style: String(p.style ?? ''), text: pictureText(String(p.text ?? ''), Number(p.pictures) || 0), table: Boolean(p.table), pictures: Number(p.pictures) || 0 })) };
}

// The operations, in order, as one change of the document (each one's numbers are the document after the ones before).
export async function wordEdit(bases: WordBases, doc: unknown, ops: unknown, projectDir: string, run: Runner = runPowerShell): Promise<{ applied: number; total: number }> {
  if (!Array.isArray(ops) || !ops.length || ops.length > MAX_OPS) throw new WordLiveError(`Send 1 to ${MAX_OPS} operations.`);
  const path = documentPath(bases.write, doc);
  const plan = ops.map((o) => validateOp(o, bases.read, projectDir));
  const got = await call({ action: 'edit', doc: path, ops: plan }, run);
  return { applied: plan.length, total: Number(got.total) || 0 };
}
