import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { confined, validateOp, wordCall, wordDocuments, wordEdit, wordRead, WordLiveError } from '../scripts/lib/word-live.ts';

// No Word here: a runner stands in for PowerShell, answering as the script does and recording what it was sent.
const base = realpathSync(mkdtempSync(join(tmpdir(), 'moki-word-')));
const project = join(base, 'acme');
const elsewhere = join(base, 'elsewhere');
mkdirSync(join(project, 'inbox'), { recursive: true });
mkdirSync(elsewhere, { recursive: true });
writeFileSync(join(project, 'inbox', 'evidence.docx'), 'x');
writeFileSync(join(project, 'inbox', 'print.png'), 'x');
writeFileSync(join(project, 'inbox', 'notes.txt'), 'x');
writeFileSync(join(elsewhere, 'other.docx'), 'x');
writeFileSync(join(elsewhere, 'print.png'), 'x');
const bases = { read: [project], write: [project] };
const doc = join(project, 'inbox', 'evidence.docx');
const fake = (reply: object, sent: Record<string, unknown>[] = []) => async (_script: string, input: string) => { sent.push(JSON.parse(input)); return JSON.stringify(reply); };

test('Word documents and pictures are reached only inside the project', () => {
  assert.equal(confined([project], doc), doc);
  assert.equal(confined([project], join(elsewhere, 'other.docx')), null);
  assert.equal(confined([project], join(project, '..', 'elsewhere', 'other.docx')), null);
  assert.equal(confined([project], join(project, 'inbox', 'missing.docx')), null);
  assert.equal(confined([project], project), null); // the folder itself is not a file in it
  assert.deepEqual(validateOp({ op: 'insertImage', after: 2, expect: 'Step', file: 'inbox/print.png', width: 300 }, [project], project),
    { op: 'insertImage', after: 2, expect: 'Step', file: join(project, 'inbox', 'print.png'), width: 300 });
  assert.throws(() => validateOp({ op: 'insertImage', after: 1, file: join(elsewhere, 'print.png') }, [project], project), /not a picture .* of this project/);
  assert.throws(() => validateOp({ op: 'insertImage', after: 1, file: 'inbox/notes.txt' }, [project], project), /not a picture/);
  assert.throws(() => validateOp({ op: 'insertImage', after: 1, file: '../elsewhere/print.png' }, [project], project), /not a picture/);
});

test('operations are checked before Word sees them', () => {
  assert.deepEqual(validateOp({ op: 'insertParagraph', after: 0, text: 'a\r\nb' }, [project], project), { op: 'insertParagraph', after: 0, expect: undefined, text: 'a b', style: undefined });
  assert.deepEqual(validateOp({ op: 'insertTable', after: 3, expect: 'Results', rows: [['Case', 'Result'], ['CT-01']] }, [project], project),
    { op: 'insertTable', after: 3, expect: 'Results', rows: [['Case', 'Result'], ['CT-01', '']], style: undefined });
  for (const bad of [null, { op: 'run' }, { op: 'replaceText', paragraph: 0, expect: 'a', text: 'b' }, { op: 'replaceText', paragraph: 1, text: 'b' },
    { op: 'deleteParagraph', paragraph: 1.5, expect: 'a' }, { op: 'setStyle', paragraph: 1, expect: 'a', style: ' ' }, { op: 'insertParagraph', after: -1, text: 'x' },
    { op: 'insertTable', after: 1, rows: [] }, { op: 'insertTable', after: 1, rows: [Array(31).fill('x')] }, { op: 'insertParagraph', after: 1, text: 'x'.repeat(20_001) }]) {
    assert.throws(() => validateOp(bad, [project], project), WordLiveError, JSON.stringify(bad)?.slice(0, 60));
  }
});

test('the open documents listed are the project\'s; reading and changing name the real file', async () => {
  const listed = await wordDocuments(bases, fake({ documents: [{ path: doc, name: 'evidence.docx' }, { path: join(elsewhere, 'other.docx'), name: 'other.docx' }, { path: 'Document1', name: 'Document1' }] }));
  assert.deepEqual(listed, [{ path: doc, name: 'evidence.docx' }]);
  const sent: Record<string, unknown>[] = [];
  const read = await wordRead(bases, doc, 2, 1000, fake({ total: 3, paragraphs: [{ n: 2, style: 'Normal', text: '/', table: false, pictures: 1 }, { n: 3, style: 'Título 1', text: 'Ação', table: false, pictures: 0 }] }, sent));
  assert.deepEqual(read.paragraphs.map((p) => p.text), ['[picture]', 'Ação']);
  assert.deepEqual(sent[0], { action: 'read', doc, from: 2, count: 400 }); // at most 400 at a time
  const edits: Record<string, unknown>[] = [];
  assert.deepEqual(await wordEdit(bases, doc, [{ op: 'insertImage', after: 1, expect: 'Step', file: 'inbox/print.png' }], project, fake({ total: 4 }, edits)), { applied: 1, total: 4 });
  assert.deepEqual((edits[0].ops as Record<string, unknown>[])[0].file, join(project, 'inbox', 'print.png'));
  await assert.rejects(wordRead(bases, join(elsewhere, 'other.docx'), 1, 10, fake({})), /inside this project's folders/);
  await assert.rejects(wordRead(bases, join(project, 'inbox', 'notes.txt'), 1, 10, fake({})), /inside this project's folders/);
  await assert.rejects(wordEdit({ read: [project], write: [] }, doc, [{ op: 'deleteParagraph', paragraph: 1, expect: 'a' }], project, fake({})), /inside this project's folders/);
  await assert.rejects(wordEdit(bases, doc, [], project, fake({})), /Send 1 to 200 operations/);
});

test('Word\'s refusals say what to do, and that nothing changed', async () => {
  const fails = async (error: string, pattern: RegExp) => assert.rejects(wordRead(bases, doc, 1, 10, fake({ error })), pattern);
  await fails('no-word', /Word is not open/);
  await fails('not-open', /not open in Word/);
  await fails('conflict:7', /Paragraph 7 no longer starts with the text you read.*Nothing was changed/);
  await fails('range:9', /no paragraph 9 now/);
  await fails('Call was rejected by callee. (Exception from HRESULT: 0x80010001 (RPC_E_CALL_REJECTED))', /Word is busy/);
  await fails('Style not found', /refused the change, and nothing was changed: Style not found/);
  await assert.rejects(wordRead(bases, doc, 1, 10, async () => 'not json'), /could not read/);
});

test('one script for every call, with the data apart from it', () => {
  const { script, input } = wordCall({ action: 'edit', doc, ops: [{ op: 'replaceText', paragraph: 1, expect: 'a', text: 'ção "x"' }] });
  assert.match(script, /GetActiveObject\('Word\.Application'\)/);
  assert.match(script, /UndoRecord\.StartCustomRecord\('Moki'\)/);
  assert.match(script, /if \(\$changed\) \{ \$doc\.Undo\(1\)/); // a failed call takes back what it did, and only that
  assert.doesNotMatch(script, /ção/); // the text travels as data, never inside the script
  assert.equal(JSON.parse(input).ops[0].text, 'ção "x"');
});
