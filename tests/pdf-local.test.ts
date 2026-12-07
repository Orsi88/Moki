import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { runPdfLocal } from '../desktop/pdf-local.ts';
import { pdfScript, toComments, type PdfChange } from '../desktop/pdfcraft.ts';

// A small PDF with one line of text per page (Helvetica 18pt at 72, 700), its xref offsets computed.
function smallPdf(lines: string[]): Buffer {
  const objs: string[] = [];
  const pageIds = lines.map((_, i) => 3 + i * 2);
  objs.push('<< /Type /Catalog /Pages 2 0 R >>');
  objs.push(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${lines.length} >>`);
  const font = 3 + lines.length * 2;
  lines.forEach((line, i) => {
    const stream = `BT /F1 18 Tf 72 700 Td (${line}) Tj ET`;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${pageIds[i] + 1} 0 R >>`);
    objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

test('without PdfCraft, Moki highlights, comments, replies, edits and deletes in the PDF itself', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'moki-pdf-local-'));
  try {
    writeFileSync(join(dir, 'doc.pdf'), smallPdf(['Requisito de login', 'Segunda pagina']));
    const apply = async (change: PdfChange | null, saveAs?: string) => toComments((await runPdfLocal(pdfScript('doc.pdf', change, 'ana', saveAs), dir)).at(-1));

    assert.deepEqual(await apply(null), []);
    // A selection: one quad in points from the top-left of the page (the line is 92pt from the top).
    let list = await apply({ op: 'highlight', marks: [{ page: 1, quads: [[72, 76, 230, 76, 72, 96, 230, 96]] }], contents: 'Falta senha expirada', color: 'green' });
    assert.equal(list.length, 1);
    const [first] = list;
    assert.equal(first.type, 'Highlight');
    assert.equal(first.author, 'ana');
    assert.equal(first.contents, 'Falta senha expirada');
    assert.equal(first.color, '#45c46b');
    assert.deepEqual(first.rect, [72, 76, 230, 96]); // the same coordinates PdfCraft reports

    // By search: the word's place on the page, from its text.
    list = await apply({ op: 'highlight', page: 1, find: 'login', all: false, color: 'yellow' });
    assert.equal(list.length, 2);
    const found = list[1].rect ?? [];
    assert.ok(found[0] > 150 && found[2] < 260 && found[1] > 70 && found[3] < 100, JSON.stringify(found));
    await assert.rejects(apply({ op: 'highlight', page: 2, find: 'login', all: false, color: 'yellow' }), /was not found on page 2/);

    list = await apply({ op: 'reply', id: first.id, text: 'Vou incluir' });
    assert.deepEqual(list[0].replies.map((r) => [r.author, r.contents]), [['ana', 'Vou incluir']]);
    list = await apply({ op: 'edit', id: first.id, contents: 'Falta o caso de senha expirada' });
    assert.equal(list[0].contents, 'Falta o caso de senha expirada');
    const second = list[1].id;
    list = await apply({ op: 'delete', id: first.id });
    assert.deepEqual(list.map((c) => c.id), [second]); // the comment and its reply are gone

    // Page edits go to the copy; the highlight keeps its appearance (every viewer draws it).
    await apply({ op: 'rotate-pages', pages: [2], degrees: 90 }, 'doc-edited.pdf');
    await runPdfLocal(pdfScript('doc-edited.pdf', { op: 'insert-blank', at: 3 }, 'ana'), dir);
    await runPdfLocal(pdfScript('doc-edited.pdf', { op: 'move-page', page: 3, to: 1 }, 'ana'), dir);
    await runPdfLocal(pdfScript('doc-edited.pdf', { op: 'set-info', title: 'Revisão', author: 'Ana' }, 'ana'), dir);
    const edited = await PDFDocument.load(readFileSync(join(dir, 'doc-edited.pdf')));
    assert.equal(edited.getPageCount(), 3);
    assert.equal(edited.getPage(2).getRotation().angle, 90);
    assert.equal(edited.getTitle(), 'Revisão');
    const saved = (await PDFDocument.load(readFileSync(join(dir, 'doc.pdf')))).getPage(0).node.Annots();
    const mark = saved?.lookup(0, PDFDict);
    assert.equal(mark?.lookup(PDFName.of('Subtype'))?.toString(), '/Highlight');
    assert.ok(mark?.lookup(PDFName.of('AP')), 'it carries its appearance');
    await runPdfLocal(pdfScript('doc-edited.pdf', { op: 'delete-pages', pages: [1] }, 'ana'), dir);
    assert.equal((await PDFDocument.load(readFileSync(join(dir, 'doc-edited.pdf')))).getPageCount(), 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('an area (a dragged rectangle) is drawn light with a border, so the text under it still reads', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'moki-pdf-area-'));
  try {
    writeFileSync(join(dir, 'doc.pdf'), smallPdf(['Requisito de login']));
    const run = async (change: PdfChange) => toComments((await runPdfLocal(pdfScript('doc.pdf', change, 'ana'), dir)).at(-1));
    await run({ op: 'highlight', marks: [{ page: 1, quads: [[60, 60, 300, 60, 60, 200, 300, 200]] }], contents: '[🔍 To review]', color: 'yellow', area: true });
    await run({ op: 'highlight', marks: [{ page: 1, quads: [[72, 76, 230, 76, 72, 96, 230, 96]] }], color: 'yellow' });
    const doc = await PDFDocument.load(readFileSync(join(dir, 'doc.pdf')));
    const annots = doc.getPages()[0].node.Annots()!;
    const appearance = (i: number) => {
      const annot = doc.context.lookup(annots.get(i), PDFDict);
      const stream = doc.context.lookup((annot.lookup(PDFName.of('AP'), PDFDict)).get(PDFName.of('N'))) as unknown as { getContents(): Uint8Array };
      return Buffer.from(stream.getContents()).toString('latin1');
    };
    assert.match(appearance(0), / rg .* f .* RG 1\.2 w .* S$/); // a light fill, then the border
    assert.doesNotMatch(appearance(0), /^\/GS0 gs 1 0\.85 0\.04 rg/); // not the full colour
    assert.doesNotMatch(appearance(1), / S$/); // a text highlight stays as it was
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a drawing is written as standard annotations with their appearance, where it was drawn, and the eraser takes one', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'moki-pdf-draw-'));
  try {
    writeFileSync(join(dir, 'doc.pdf'), smallPdf(['Requisito de login', 'Segunda pagina']));
    const apply = async (change: PdfChange | null) => toComments((await runPdfLocal(pdfScript('doc.pdf', change, 'ana'), dir)).at(-1));
    const list = await apply({ op: 'draw', shapes: [
      { kind: 'pen', page: 1, points: [[100, 100], [120, 110], [140, 100]], color: 'blue', width: 2 },
      { kind: 'marker', page: 1, points: [[72, 92], [230, 92]], color: 'yellow', width: 2 },
      { kind: 'arrow', page: 1, points: [[300, 300], [400, 200]], color: 'red', width: 3 },
      { kind: 'rect', page: 2, points: [[50, 60], [150, 120]], color: 'green', width: 1 },
      { kind: 'ellipse', page: 2, points: [[200, 200], [260, 240]], color: 'purple', width: 2 },
      { kind: 'text', page: 2, points: [[60, 300]], color: 'red', width: 2, text: 'Revisar ação\nsegunda linha' },
    ] });
    assert.deepEqual(list.map((c) => [c.page, c.type]), [[1, 'Ink'], [1, 'Ink'], [1, 'Line'], [2, 'Square'], [2, 'Circle'], [2, 'FreeText']]);
    // Where it was drawn (points from the top-left), the stroke around it.
    const [pen, , arrow, rect, , text] = list;
    assert.ok(pen.rect && pen.rect[0] < 100 && pen.rect[1] < 100 && pen.rect[2] > 140 && pen.rect[3] > 110 && pen.rect[3] < 120, JSON.stringify(pen.rect));
    assert.ok(rect.rect && Math.abs(rect.rect[0] - 47) < 1 && Math.abs(rect.rect[3] - 123) < 1, JSON.stringify(rect.rect));
    assert.ok(arrow.rect && arrow.rect[2] > 400, 'the arrow head is inside its box');
    assert.equal(text.contents, 'Revisar ação\nsegunda linha');
    assert.equal(pen.color, '#4a8ff0');
    // Every drawing carries an appearance, so every viewer draws it.
    const doc = await PDFDocument.load(readFileSync(join(dir, 'doc.pdf')));
    const annots = doc.getPages().flatMap((p) => p.node.Annots()?.asArray().map((r) => doc.context.lookup(r) as PDFDict) ?? []);
    assert.equal(annots.length, 6);
    assert.ok(annots.every((a) => a.lookup(PDFName.of('AP')) instanceof PDFDict));
    const after = await apply({ op: 'delete', id: arrow.id });
    assert.deepEqual(after.map((c) => c.type), ['Ink', 'Ink', 'Square', 'Circle', 'FreeText']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
