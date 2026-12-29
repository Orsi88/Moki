// The desktop service: files, rendering, PDF, notes and "open with". The fixture is tests/desktop-fixture.ts; this file has a folder of its own.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, cpSync, symlinkSync, linkSync, existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pptx, SAMPLE_DECK } from './pptx-fixture.ts';
import { CHANGED_OUTSIDE, createService, ServiceError, servedFile, servedImages, type FileContent } from '../desktop/service.ts';
import { IMAGE_LIMIT, PathError, resolveInside, isEditable, isOpenable } from '../desktop/fs-guard.ts';
import { parseGioMime } from '../desktop/open-with.ts';
import { parsePdfChange, pdfcraftCandidates, pdfScript, toComments, type PdfChange, type PdfStep } from '../desktop/pdfcraft.ts';
import { selectionMarks, selectionNote, stackCards } from '../app/src/pdf-quads.ts';
import { docxToMarkdown, readableInputs } from '../scripts/lib/docx.ts';
import { noteKey, noteQuery, parseNoteRequest } from '../desktop/notes.ts';
import { remapPdfNotes, type PdfNote } from '../desktop/pdf-notes.ts';
import { markdownToHtml } from '../scripts/lib/markdown.mjs';
import { formatNumber } from '../scripts/lib/numfmt.mjs';
import { zip } from '../scripts/lib/zip.mjs';
import { ROOT } from '../scripts/lib/repo.mjs';
import { isProject, slugify } from '../scripts/lib/core.ts';
import { desktopFixture, type DesktopService, RUN, makeDocx } from './desktop-fixture.ts';

const fx = desktopFixture();
const { root, folders, opened } = fx;
let service: DesktopService;
before(() => { service = fx.service; }); // after the fixture's own before()

test('tree: a large folder keeps its subfolders and the number of its files, and never hides what comes after it', () => {
  const project = join(root, 'workspace', 'projects', 'acme');
  const big = join(project, 'big data'), deep = join(big, 'set'), after = join(project, 'zeta');
  mkdirSync(deep, { recursive: true }); mkdirSync(after, { recursive: true });
  try {
    for (let i = 0; i < 25; i++) writeFileSync(join(big, `paper-${i}.pdf`), 'x');
    for (let i = 0; i < 6000; i++) writeFileSync(join(deep, `sample-${i}.csv`), 'x'); // more than the tree's whole budget
    writeFileSync(join(after, 'notes.md'), '# z'); writeFileSync(join(after, 'plan.md'), '# p');
    const tree = service.tree('acme');
    const node = tree.find((n) => n.path === 'big data');
    assert.equal(node?.files, 25);
    assert.deepEqual(node?.children?.map((c) => c.path), ['big data/set'], 'only its subfolders are in the tree');
    assert.equal(node?.children?.[0].files, 6000);
    assert.deepEqual(tree.find((n) => n.path === 'zeta')?.children?.map((c) => c.name), ['notes.md', 'plan.md'], 'a folder after it keeps its files');
    for (const fixed of ['context', 'inbox', 'runs', 'temporary']) assert.ok(tree.some((n) => n.path === fixed), fixed);
    // The folder view lists what the tree leaves out.
    const listed = service.folderEntries('acme', 'big data');
    assert.equal(listed.entries.length, 26);
    assert.equal(listed.more, 0);
    assert.ok(listed.entries.some((e) => e.path === 'big data/set' && e.type === 'dir'));
    assert.ok(listed.entries.filter((e) => e.type === 'file').every((e) => typeof e.size === 'number' && typeof e.mtime === 'number'));
    assert.equal(service.folderEntries('acme', 'big data/set').entries.length, 6000);
    for (const bad of ['', '..', '../other', 'runs', `runs/${RUN}`, '.chats', 'missing']) assert.throws(() => service.folderEntries('acme', bad), Error, bad);
  } finally {
    rmSync(big, { recursive: true, force: true }); rmSync(after, { recursive: true, force: true });
  }
});

test('tree: a budget spent deep down marks that folder partial and keeps the shallow levels', () => {
  const project = join(root, 'workspace', 'projects', 'acme');
  const wide = join(project, 'wide');
  mkdirSync(wide, { recursive: true });
  try {
    // 300 folders of 20 files each (small enough to be listed, 6000 in all): the budget runs out inside them.
    for (let f = 0; f < 300; f++) { const dir = join(wide, `f${String(f).padStart(3, '0')}`); mkdirSync(dir); for (let i = 0; i < 20; i++) writeFileSync(join(dir, `${i}.txt`), 'x'); }
    const tree = service.tree('acme');
    const node = tree.find((n) => n.path === 'wide');
    assert.equal(node?.children?.length, 300, 'every folder of the level is there');
    assert.ok(node?.children?.some((c) => c.partial), 'what the budget did not reach says so');
    assert.ok(tree.some((n) => n.path === 'temporary'));
  } finally {
    rmSync(wide, { recursive: true, force: true });
  }
});

test('a video reads as a video (played in the app through moki-file); a picture can be copied, other files cannot', () => {
  const project = join(root, 'workspace', 'projects', 'acme');
  writeFileSync(join(project, 'inbox', 'clip.mp4'), Buffer.from('00000018667479706d703432', 'hex'));
  const video = service.readFile('acme', 'inbox/clip.mp4') as Extract<FileContent, { kind: 'video' }>;
  assert.deepEqual([video.kind, video.path], ['video', 'inbox/clip.mp4']);
  writeFileSync(join(project, 'inbox', 'shot.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
  assert.throws(() => service.copyImageFile('acme', 'inbox/clip.mp4'), /Only PNG and JPEG/);
  assert.throws(() => service.copyImageFile('acme', '../../outside.png'));
  assert.throws(() => service.copyImageFile('acme', 'inbox/missing.png'), /not available/);
  rmSync(join(project, 'inbox', 'clip.mp4')); rmSync(join(project, 'inbox', 'shot.png'));
});

test('readFile renders each kind of file', async () => {
  const md = service.readFile('acme', `runs/${RUN}/outputs/report.md`) as Extract<FileContent, { kind: 'markdown' }>;
  assert.equal(md.kind, 'markdown');
  assert.match(md.html, /<h1 id="report">Report<\/h1>/);
  assert.equal((await service.readFile('acme', 'project.json')).kind, 'code'); // JSON shows as code, as written
  const docx = service.readFile('acme', 'inbox/us-2.docx') as Extract<FileContent, { kind: 'docx' }>;
  assert.match(docx.html, /US-1 Renovação/);
  const xlsx = service.readFile('acme', 'inbox/cases.xlsx') as Extract<FileContent, { kind: 'xlsx' }>;
  assert.deepEqual(xlsx.sheets, [
    { name: 'Cases', hidden: false, drawing: true, merges: [[0, 0, 1, 1]], truncated: false,
      widths: [64, 140, 63, 64, 64, 64, 64, 64], hiddenRows: [1], hiddenCols: [2], align: { '0:0': { h: 'center', v: 'middle', wrap: true } }, rows: [['Id'], [], ['', 'Renova&ção\r', { n: '42' }, 'TRUE', '00123', { n: '24/10/2026' }, { n: formatNumber(0.875, '0.00%') }, '=SUM(C3:C3)']] }, // the app uses the system locale
    { name: 'Empty', hidden: true, drawing: false, merges: [], truncated: false, widths: [], hiddenRows: [], hiddenCols: [], align: {}, rows: [] },
  ]);
  // PDF and image carry no bytes: the main process adds the moki-file:// URL the UI loads them from (desktop/file-protocol.ts).
  const pdf = service.readFile('acme', 'inbox/report.pdf') as Extract<FileContent, { kind: 'pdf' }>;
  assert.deepEqual({ ...pdf }, { kind: 'pdf', path: 'inbox/report.pdf', size: Buffer.byteLength('%PDF-1.4'), mtime: pdf.mtime });
  assert.equal(servedFile(pdf), realpathSync(join(root, 'workspace', 'projects', 'acme', 'inbox', 'report.pdf')));
  assert.equal(servedFile({ kind: 'pdf' }), undefined, 'only what readFile returned names a file');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
  const pixel = join(root, 'workspace', 'projects', 'acme', 'inbox', 'pixel.png');
  writeFileSync(pixel, png);
  try {
    const img = service.readFile('acme', 'inbox/pixel.png') as Extract<FileContent, { kind: 'image' }>;
    assert.equal(img.kind, 'image');
    assert.equal(img.size, png.length);
    // The tree reports what the app compares to know whether an open PDF/image changed.
    const node = service.tree('acme').find((n) => n.name === 'inbox')?.children?.find((n) => n.name === 'pixel.png');
    assert.equal(node?.size, png.length);
    assert.equal(node?.mtime, img.mtime);
  } finally { rmSync(pixel, { force: true }); }
  assert.deepEqual(service.readFile('acme', 'inbox/page.html'), { kind: 'html', path: 'inbox/page.html', text: '<h1>Page</h1>' });
  const inbox = join(root, 'workspace', 'projects', 'acme', 'inbox');
  // An exported prototype carries its fonts, pictures and scripts inside: past the text limit it still opens, from its URL.
  writeFileSync(join(inbox, 'export.html'), `<h1>Export</h1><script>/*${'x'.repeat(3 * 1024 * 1024)}*/</script>`);
  writeFileSync(join(inbox, 'huge.html'), Buffer.alloc(31 * 1024 * 1024, 32));
  writeFileSync(join(inbox, 'deck.pptx'), pptx(SAMPLE_DECK));
  writeFileSync(join(inbox, 'locked.pptx'), Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(512)]));
  try {
    const big = service.readFile('acme', 'inbox/export.html') as Extract<FileContent, { kind: 'html' }>;
    assert.deepEqual({ ...big }, { kind: 'html', path: 'inbox/export.html', text: '' });
    assert.equal(servedFile(big), realpathSync(join(inbox, 'export.html')));
    const huge = service.readFile('acme', 'inbox/huge.html') as Extract<FileContent, { kind: 'binary' }>;
    assert.deepEqual([huge.kind, huge.reason], ['binary', 'Page too large to preview.']);
    const deck = service.readFile('acme', 'inbox/deck.pptx') as Extract<FileContent, { kind: 'slides' }>;
    assert.deepEqual({ ...deck }, { kind: 'slides', path: 'inbox/deck.pptx', size: pptx(SAMPLE_DECK).length, mtime: deck.mtime });
    assert.equal(servedFile(deck), realpathSync(join(inbox, 'deck.pptx')), 'the presentation itself is served: nothing is converted');
    const locked = service.readFile('acme', 'inbox/locked.pptx') as Extract<FileContent, { kind: 'binary' }>;
    assert.deepEqual([locked.kind, locked.openable, locked.reason], ['binary', true, 'Password-protected presentation: open it in your program.']);
  } finally { for (const name of ['export.html', 'huge.html', 'deck.pptx', 'locked.pptx']) rmSync(join(inbox, name), { force: true }); }
  const exe = service.readFile('acme', 'inbox/tool.exe') as Extract<FileContent, { kind: 'binary' }>;
  assert.equal(exe.kind, 'binary');
  assert.equal(exe.openable, false);
});

test('file access never leaves the project folder', () => {
  for (const p of ['../../../secret.txt', '..\\..\\..\\secret.txt', 'C:\\Windows\\win.ini', '/etc/passwd', 'a\0b']) {
    assert.throws(() => service.readFile('acme', p), ServiceError, p);
  }
  assert.throws(() => service.readFile('ghost', 'project.json'), /Unknown project/);
});

test('editing is limited to existing Markdown/text files', () => {
  const saved = service.writeFile('acme', 'context/glossary.md', '# Glossary\n\n| Term | Meaning |') as Extract<FileContent, { kind: 'markdown' }>;
  assert.match(saved.text, /Term/);
  assert.throws(() => service.writeFile('acme', 'project.json', '{}'), /Only Markdown and text/);
  assert.throws(() => service.writeFile('acme', 'context/new.md', 'x'), /not found/);
  assert.throws(() => service.writeFile('acme', '../../../secret.txt', 'x'), ServiceError);
});

test('a save from the text it started from never overwrites a change made meanwhile (the AI writing the file)', () => {
  const file = join(root, 'workspace', 'projects', 'acme', 'context', 'glossary.md');
  const opened = readFileSync(file, 'utf8');
  // Still the text it started from: saved.
  assert.match((service.writeFile('acme', 'context/glossary.md', `${opened}\nmine`, opened) as Extract<FileContent, { kind: 'markdown' }>).text, /mine$/);
  // Someone else wrote the file meanwhile: refused, and their text stays.
  writeFileSync(file, '# Glossary\n\nwritten by the AI\n');
  assert.throws(() => service.writeFile('acme', 'context/glossary.md', 'my old view', `${opened}\nmine`), (e: unknown) => e instanceof ServiceError && e.message === CHANGED_OUTSIDE);
  assert.equal(readFileSync(file, 'utf8'), '# Glossary\n\nwritten by the AI\n');
  // Without a base (Keep mine), it is written.
  service.writeFile('acme', 'context/glossary.md', opened);
  assert.equal(readFileSync(file, 'utf8'), opened);
});

test('notes: the section is always listed and new notes get unique names', () => {
  assert.ok(service.tree('acme').some((n) => n.path === 'notes' && n.type === 'dir'));
  assert.equal(service.createNote('acme', 'Ideias de teste', 'a'), 'notes/ideias-de-teste.md');
  assert.equal(service.createNote('acme', 'Ideias de teste', 'b'), 'notes/ideias-de-teste-2.md');
  assert.equal((service.readFile('acme', 'notes/ideias-de-teste-2.md') as Extract<FileContent, { kind: 'markdown' }>).text, 'b');
  assert.throws(() => service.createNote('acme', '../..', 'x'), /title/);
});

test('PDF note associations stay in the project, follow pages and reject invalid paths', () => {
  const note = service.createNote('acme', 'Nota intercalada', 'original');
  const entry: PdfNote = { id: 'a1111111-1111-4111-8111-111111111111', after: 2, note: { path: note } };
  assert.deepEqual(service.pdfNotes('acme', 'inbox/report.pdf'), []);
  service.setPdfNotes('acme', 'inbox/report.pdf', [entry]);
  assert.deepEqual(service.pdfNotes('acme', 'inbox/report.pdf'), [entry]);
  const colored = { ...entry, color: 'green' };
  service.setPdfNotes('acme', 'inbox/report.pdf', [colored]);
  assert.deepEqual(service.pdfNotes('acme', 'inbox/report.pdf'), [colored]);
  assert.equal(remapPdfNotes([colored], { op: 'move-page', page: 2, to: 1 })[0].color, 'green');
  assert.throws(() => service.setPdfNotes('acme', 'inbox/report.pdf', [{ ...entry, color: 'invalid' }]), /Invalid/);
  assert.equal(remapPdfNotes([entry], { op: 'insert-blank', at: 1 })[0].after, 3);
  assert.equal(remapPdfNotes([entry], { op: 'move-page', page: 2, to: 1 })[0].after, 1);
  assert.equal(remapPdfNotes([entry], { op: 'delete-pages', pages: [1, 2] })[0].after, 0);
  assert.throws(() => service.setPdfNotes('acme', 'inbox/report.pdf', [{ ...entry, note: { path: 'notes/../../secret.md' } }]), /Invalid/);
  assert.throws(() => service.pdfNotes('acme', '../../secret.txt'), ServiceError);
  assert.equal(service.writeNoteIfUnchanged('acme', note, 'first editor', 'original'), true);
  assert.equal(service.writeNoteIfUnchanged('acme', note, 'stale editor', 'original'), false);
  assert.equal((service.readFile('acme', note) as Extract<FileContent, { kind: 'markdown' }>).text, 'first editor');
  assert.equal(service.setNoteTitle('acme', note, 'Nota revisada'), true);
  assert.deepEqual(service.noteTitles('acme').find((item) => item.path === note), { path: note, title: 'Nota revisada' });
  assert.equal((service.readFile('acme', note) as Extract<FileContent, { kind: 'markdown' }>).text, 'first editor');
  assert.throws(() => service.setNoteTitle('acme', '../secret.txt', 'bad'), ServiceError);
  assert.throws(() => service.writeNoteIfUnchanged('acme', '../secret.txt', 'x', 'y'), ServiceError);
});

test('notes: one is deleted from the start screen; nothing outside notes/ is', async () => {
  const rel = service.createNote('acme', 'Para apagar', 'x');
  assert.equal(await service.deleteNote('acme', rel), true);
  assert.ok(!existsSync(join(root, 'workspace', 'projects', 'acme', rel)));
  await assert.rejects(service.deleteNote('acme', rel), /no longer exists/);
  await assert.rejects(service.deleteNote('acme', 'project.json'), /Only notes/);
  await assert.rejects(service.deleteNote('acme', 'notes/../project.json'), /Only notes|outside/i);
});

test('notes: a selection of a PDF becomes a note titled by file and page, with its source', () => {
  const n = selectionNote('inbox/Relatório final.pdf', [{ page: 3, quads: [[10, 20, 50, 20, 10, 30, 50, 30], [12, 32, 40, 32, 12, 42, 40, 42]] }, { page: 4, quads: [[1, 1, 2, 1, 1, 2, 2, 2]] }], 'linha um\nlinha dois');
  assert.equal(n.title, 'Relatório final p3');
  assert.equal(slugify(n.title), 'relatorio-final-p3');
  assert.equal(n.text, '> linha um\n> linha dois\n\nSource: [@Relatório final.pdf](inbox/Relatório final.pdf) · page 3 · rect [10, 20, 50, 42] pt\n');
  assert.equal(service.createNote('acme', n.title, n.text), 'notes/relatorio-final-p3.md');
});

test('files: exported as a byte-for-byte copy, comments included, to the place the save dialog returns', async (t) => {
  const dir = join(root, 'workspace', 'projects', 'acme', 'inbox');
  mkdirSync(dir, { recursive: true });
  const text = 'Um <!--c:k1-->trecho<!--/c:k1--> comentado.\n\n<!-- moki-comments\n[{"id":"k1","author":"ana","at":"2026-11-13T10:00:00Z","text":"Revisar","replies":[]}]\n-->\n';
  writeFileSync(join(dir, 'comentado.md'), text);
  const out = mkdtempSync(join(tmpdir(), 'moki-export-file-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  let asked = '', answer: string | null = join(out, 'copia.md');
  const exporter = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {}, saveFile: async (n, e, title) => { asked = `${n}|${e}|${title}`; return answer; } });
  assert.equal(await exporter.exportFile('acme', 'inbox/comentado.md'), join(out, 'copia.md'));
  assert.equal(asked, 'comentado|md|Export a copy');
  assert.equal(readFileSync(join(out, 'copia.md'), 'utf8'), text);
  assert.deepEqual(readdirSync(out), ['copia.md'], 'no temporary file is left behind');
  answer = null;
  assert.equal(await exporter.exportFile('acme', 'inbox/comentado.md'), null, 'cancelled dialog');
  answer = join(dir, 'comentado.md');
  await assert.rejects(exporter.exportFile('acme', 'inbox/comentado.md'), /different place/);
  assert.equal(readFileSync(join(dir, 'comentado.md'), 'utf8'), text);
  await assert.rejects(exporter.exportFile('acme', '../other/project.json'));
  await assert.rejects(exporter.exportFile('acme', 'inbox'), /not found/);
  await assert.rejects(service.exportFile('acme', 'inbox/comentado.md'), /not available here/);
});

test('notes: exported as md, txt and pdf to the file the save dialog returns; nothing else is exported', async (t) => {
  const rel = service.createNote('acme', 'Exportar', '# Exportar\n\n![foto](data:image/png;base64,AAAA) fim');
  const out = mkdtempSync(join(tmpdir(), 'moki-export-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  let name = '', ext = '', answer: string | null = null;
  const exporter = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {}, saveFile: async (n, e) => { name = n; ext = e; return answer; } });
  answer = join(out, 'a');
  assert.equal(await exporter.exportNote('acme', rel, 'md'), join(out, 'a.md'));
  assert.deepEqual([name, ext], ['exportar', 'md']);
  assert.match(readFileSync(join(out, 'a.md'), 'utf8'), /data:image\/png/);
  answer = join(out, 'b.txt');
  await exporter.exportNote('acme', rel, 'txt');
  assert.equal(readFileSync(join(out, 'b.txt'), 'utf8'), '# Exportar\n\n[foto] fim');
  answer = null;
  assert.equal(await exporter.exportNote('acme', rel, 'md'), null, 'cancelled dialog');
  await assert.rejects(exporter.exportNote('acme', 'project.json', 'md'), /Only notes/);
  await assert.rejects(exporter.exportNote('acme', 'notes/../project.json', 'md'), /Only notes/);
  await assert.rejects(exporter.exportNote('acme', 'notes/a/b.md', 'md'), /Only notes/);
  await assert.rejects(exporter.exportNote('acme', rel, 'docx'), /PDF, Markdown/);
  await assert.rejects(service.exportNote('acme', rel, 'md'), /not available here/);
  assert.deepEqual(readdirSync(join(root, 'workspace', 'projects', 'acme', 'notes')).filter((f) => !f.endsWith('.md')), [], 'no export lands in notes/');
  if (process.platform === 'win32') return;
  // pdf: a fake browser writes the file --print-to-pdf asks for; without a browser the error says so
  const saved = process.env.QA_AGENTS_BROWSER, path = process.env.PATH;
  t.after(() => { if (saved === undefined) delete process.env.QA_AGENTS_BROWSER; else process.env.QA_AGENTS_BROWSER = saved; process.env.PATH = path; });
  if (!existsSync(join(root, 'scripts'))) cpSync(join(ROOT, 'scripts'), join(root, 'scripts'), { recursive: true }); // the framework folder has scripts/pdf.mjs
  // ...and the packages it imports (katex), as an installed framework has them
  if (!existsSync(join(root, 'node_modules'))) symlinkSync(join(ROOT, 'node_modules'), join(root, 'node_modules'), 'junction');
  const fake = join(out, 'fake-browser.sh');
  writeFileSync(fake, '#!/bin/sh\nfor a in "$@"; do case "$a" in --print-to-pdf=*) printf %s %PDF-fake > "${a#--print-to-pdf=}";; esac; done\n');
  chmodSync(fake, 0o755);
  process.env.QA_AGENTS_BROWSER = fake;
  answer = join(out, 'c.pdf');
  assert.equal(await exporter.exportNote('acme', rel, 'pdf'), join(out, 'c.pdf'));
  assert.equal(readFileSync(join(out, 'c.pdf'), 'utf8'), '%PDF-fake');
  assert.deepEqual(readdirSync(out).filter((f) => f.endsWith('.html')), [], 'no html next to the pdf');
  delete process.env.QA_AGENTS_BROWSER;
  process.env.PATH = '';
  if (!existsSync('/Applications/Google Chrome.app')) await assert.rejects(exporter.exportNote('acme', rel, 'pdf'), /No Edge, Chrome or Chromium/);
});

test('files dropped on the workspace are copied into the inbox and stay there', () => {
  const outside = join(root, 'dropped-story.md');
  writeFileSync(outside, '# dropped');
  const folder = join(root, 'dropped-folder');
  mkdirSync(folder, { recursive: true });
  const first = service.importFiles('acme', [outside, folder, 'relative.md', join(root, 'missing.txt')]);
  assert.deepEqual(first.saved, ['inbox/dropped-story.md']);
  assert.deepEqual(first.skipped.sort(), ['dropped-folder', 'missing.txt', 'relative.md']);
  assert.equal(readFileSync(join(root, 'workspace', 'projects', 'acme', 'inbox', 'dropped-story.md'), 'utf8'), '# dropped');
  assert.ok(service.tree('acme').some((n) => n.path === 'inbox' && n.children?.some((c) => c.path === 'inbox/dropped-story.md')));
  const again = service.importFiles('acme', [outside]);
  assert.deepEqual(again.saved, ['inbox/dropped-story-1.md']);
  assert.equal(readFileSync(join(root, 'workspace', 'projects', 'acme', 'inbox', 'dropped-story-1.md'), 'utf8'), '# dropped');
  assert.throws(() => service.importFiles('acme', []), /Drop files/);
  assert.throws(() => service.importFiles('nope', [outside]), /Unknown project/);
  assert.throws(() => service.importFiles('acme', [outside, 1]), /Drop files/);
});

test('a file moves between folders, and a drop can land in one; execution files stay out', () => {
  const project = join(root, 'workspace', 'projects', 'acme');
  writeFileSync(join(project, 'inbox', 'historia.md'), '# story');
  assert.equal(service.moveEntry('acme', 'inbox/historia.md', 'context'), 'context/historia.md');
  assert.equal(existsSync(join(project, 'inbox', 'historia.md')), false);
  assert.equal(readFileSync(join(project, 'context', 'historia.md'), 'utf8'), '# story');
  assert.equal(service.moveEntry('acme', 'context/historia.md', 'context'), 'context/historia.md');
  writeFileSync(join(project, 'inbox', 'historia.md'), 'other');
  assert.equal(service.moveEntry('acme', 'context/historia.md', 'inbox'), 'inbox/historia-1.md');
  assert.throws(() => service.moveEntry('acme', 'runs/qualquer.md', 'inbox'), /structure/);
  assert.throws(() => service.moveEntry('acme', 'inbox/historia-1.md', 'runs'), /structure/);
  assert.throws(() => service.moveEntry('acme', 'project.json', 'context'), /stays/);
  assert.throws(() => service.moveEntry('acme', '../fora.md', 'inbox'), ServiceError);
  const outside = join(root, 'solto.md');
  writeFileSync(outside, 'novo');
  assert.deepEqual(service.importFiles('acme', [outside], 'context').saved, ['context/solto.md']);
  assert.equal(readFileSync(join(project, 'context', 'solto.md'), 'utf8'), 'novo');
  assert.ok(service.importFiles('acme', [outside]).saved[0]?.startsWith('inbox/'));
  assert.throws(() => service.importFiles('acme', [outside], 'runs'), /structure/);
  rmSync(join(project, 'inbox', 'historia.md'));
  rmSync(join(project, 'inbox', 'historia-1.md'));
  rmSync(join(project, 'inbox', 'solto.md'));
  rmSync(join(project, 'context', 'solto.md'));
});

test('a file or folder is renamed in place, keeps its extension, tags and PDF notes; Moki’s own items keep their names', () => {
  const project = join(root, 'workspace', 'projects', 'acme');
  const tag = service.saveTag({ name: 'Renomear' });
  const note = service.createNote('acme', 'Nota do PDF', 'n');
  const entry: PdfNote = { id: 'b2222222-2222-4222-8222-222222222222', after: 1, note: { path: note } };

  // A file: the name given is the new stem, the extension stays.
  writeFileSync(join(project, 'inbox', 'rascunho.md'), '# rascunho');
  service.setFileTags('acme', 'inbox/rascunho.md', [tag.id]);
  assert.equal(service.renameEntry('acme', 'inbox/rascunho.md', 'cenarios de login'), 'inbox/cenarios de login.md');
  assert.equal(existsSync(join(project, 'inbox', 'rascunho.md')), false);
  assert.equal(readFileSync(join(project, 'inbox', 'cenarios de login.md'), 'utf8'), '# rascunho');
  assert.deepEqual(service.fileTags('acme')['inbox/cenarios de login.md'], [tag.id]);
  assert.equal(service.fileTags('acme')['inbox/rascunho.md'], undefined);
  assert.equal(service.renameEntry('acme', 'inbox/cenarios de login.md', 'cenarios de login'), 'inbox/cenarios de login.md', 'same name: nothing to do');

  // Only the letter case changes: allowed, even where the file system ignores case.
  assert.equal(service.renameEntry('acme', 'inbox/cenarios de login.md', 'Cenarios de login'), 'inbox/Cenarios de login.md');
  assert.ok(readdirSync(join(project, 'inbox')).includes('Cenarios de login.md'));

  // A name already taken is refused and nothing moves.
  writeFileSync(join(project, 'inbox', 'outro.md'), 'outro');
  assert.throws(() => service.renameEntry('acme', 'inbox/outro.md', 'Cenarios de login'), /already exists/);
  assert.equal(readFileSync(join(project, 'inbox', 'outro.md'), 'utf8'), 'outro');

  // Names no system accepts, and paths outside the project.
  for (const bad of ['', '  ', 'a/b', 'a\\b', 'x:y', 'nome?', '.oculto', 'ponto.', 'CON', 'x'.repeat(121)]) {
    assert.throws(() => service.renameEntry('acme', 'inbox/outro.md', bad), /Use a name/, JSON.stringify(bad));
  }
  assert.throws(() => service.renameEntry('acme', '../fora.md', 'x'), ServiceError);
  assert.throws(() => service.renameEntry('acme', 'inbox/nao-existe.md', 'x'), /not found/);

  // A PDF keeps its page notes.
  service.setPdfNotes('acme', 'inbox/report.pdf', [entry]);
  assert.equal(service.renameEntry('acme', 'inbox/report.pdf', 'relatorio'), 'inbox/relatorio.pdf');
  assert.deepEqual(service.pdfNotes('acme', 'inbox/relatorio.pdf'), [entry]);

  // A folder: what is inside keeps its tags and PDF notes under the new path.
  mkdirSync(join(project, 'context', 'fluxos'));
  writeFileSync(join(project, 'context', 'fluxos', 'login.md'), 'login');
  service.setFileTags('acme', 'context/fluxos/login.md', [tag.id]);
  assert.equal(service.moveEntry('acme', 'inbox/relatorio.pdf', 'context/fluxos'), 'context/fluxos/relatorio.pdf');
  assert.deepEqual(service.pdfNotes('acme', 'context/fluxos/relatorio.pdf'), [entry], 'moving a PDF also keeps its notes');
  assert.equal(service.renameEntry('acme', 'context/fluxos', 'jornadas'), 'context/jornadas');
  assert.equal(readFileSync(join(project, 'context', 'jornadas', 'login.md'), 'utf8'), 'login');
  assert.deepEqual(service.fileTags('acme')['context/jornadas/login.md'], [tag.id]);
  assert.deepEqual(service.pdfNotes('acme', 'context/jornadas/relatorio.pdf'), [entry]);

  // Moki's own items keep their names; a note is renamed through its title (setNoteTitle), not its file.
  for (const kept of ['project.json', 'README.md', 'activity-log.md', 'proposed-updates.md', 'context', 'inbox', 'notes', 'temporary', 'runs', note]) {
    assert.throws(() => service.renameEntry('acme', kept, 'outro-nome'), /keeps its name/, kept);
  }
  mkdirSync(join(project, 'runs', 'r1'), { recursive: true });
  writeFileSync(join(project, 'runs', 'r1', 'state.json'), '{}');
  assert.throws(() => service.renameEntry('acme', 'runs/r1/state.json', 'x'), /keeps its name/);

  rmSync(join(project, 'runs', 'r1'), { recursive: true });
  rmSync(join(project, 'context', 'jornadas'), { recursive: true });
  rmSync(join(project, 'inbox', 'Cenarios de login.md'));
  rmSync(join(project, 'inbox', 'outro.md'));
  rmSync(join(project, note));
  writeFileSync(join(project, 'inbox', 'report.pdf'), '%PDF-1.4'); // later tests read it back
  service.setPdfNotes('acme', 'inbox/report.pdf', []);
  service.removeTag(tag.id);
});

test('open folder / open with default program are confined and filtered', () => {
  service.openFolder('acme', 'inbox');
  assert.ok(folders[0].endsWith(join('acme', 'inbox')));
  assert.throws(() => service.openFolder('acme', '../..'), ServiceError);
  service.openExternal('acme', 'inbox/us-1.md');
  assert.equal(opened.length, 1);
  assert.throws(() => service.openExternal('acme', 'inbox/tool.exe'), /not opened from the app/);
});

test('delete sends a file to the trash, empties a fixed folder and keeps project.json', async () => {
  const project = join(root, 'workspace', 'projects', 'acme');
  writeFileSync(join(project, 'inbox', 'apagar.md'), 'x');
  assert.equal(await service.deleteEntry('acme', 'inbox/apagar.md'), true);
  assert.equal(existsSync(join(project, 'inbox', 'apagar.md')), false);
  mkdirSync(join(project, 'temporary'), { recursive: true });
  writeFileSync(join(project, 'temporary', 'rascunho.md'), 'g');
  assert.equal(await service.deleteEntry('acme', 'temporary'), true);
  assert.equal(existsSync(join(project, 'temporary')), true);
  assert.equal(existsSync(join(project, 'temporary', 'rascunho.md')), false);
  rmSync(join(project, 'temporary'), { recursive: true, force: true });
  service.tree('acme');
  assert.equal(existsSync(join(project, 'temporary')), true);
  await assert.rejects(() => service.deleteEntry('acme', 'project.json'), /project list/);
  await assert.rejects(() => service.deleteEntry('acme', 'inbox/sumiu.md'), /not found/i);
  await assert.rejects(() => service.deleteEntry('acme', '../..'), ServiceError);
});

test('new files and folders: Markdown, text, empty spreadsheet and Word files, safe names, never inside activities', async () => {
  const project = join(root, 'workspace', 'projects', 'acme');
  assert.equal(service.createEntry('acme', 'inbox', 'cenarios login', 'file'), 'inbox/cenarios login.md');
  assert.equal(readFileSync(join(project, 'inbox', 'cenarios login.md'), 'utf8'), '');
  assert.equal(service.createEntry('acme', 'inbox', 'notas.txt', 'file'), 'inbox/notas.txt');
  assert.equal(service.createEntry('acme', '', 'sprint-12', 'folder'), 'sprint-12');
  assert.equal(service.createEntry('acme', 'sprint-12', 'casos', 'file'), 'sprint-12/casos.md');
  assert.ok(existsSync(join(project, 'sprint-12', 'casos.md')));
  assert.throws(() => service.createEntry('acme', 'inbox', 'cenarios login.md', 'file'), /already exists/);
  // Spreadsheets and Word documents are created empty and valid: the app reads them back.
  assert.equal(service.createEntry('acme', 'inbox', 'planilha.xlsx', 'file'), 'inbox/planilha.xlsx');
  const sheet = await service.readFile('acme', 'inbox/planilha.xlsx');
  assert.equal(sheet.kind, 'xlsx');
  if (sheet.kind === 'xlsx') assert.deepEqual(sheet.sheets.map((x) => [x.name, x.rows.length]), [['Sheet1', 0]]);
  assert.equal(service.createEntry('acme', 'inbox', 'relatorio.docx', 'file'), 'inbox/relatorio.docx');
  assert.equal((await service.readFile('acme', 'inbox/relatorio.docx')).kind, 'docx');
  rmSync(join(project, 'inbox', 'planilha.xlsx')); rmSync(join(project, 'inbox', 'relatorio.docx'));
  assert.throws(() => service.createEntry('acme', 'inbox', 'imagem.png', 'file'), /Only Markdown/);
  for (const bad of ['', '../fora', 'a/b', 'a\\b', '.oculto', 'nome.', 'con', 'x:y', 'a*b']) {
    assert.throws(() => service.createEntry('acme', 'inbox', bad, 'file'), ServiceError, bad);
  }
  assert.throws(() => service.createEntry('acme', 'runs', 'x', 'folder'), /Activities/);
  assert.throws(() => service.createEntry('acme', `runs/${RUN}`, 'x', 'file'), /Activities/);
  assert.throws(() => service.createEntry('acme', '../..', 'x', 'folder'), ServiceError);
  assert.throws(() => service.createEntry('acme', 'inbox/us-1.md', 'x', 'folder'), /Folder not found/);
  assert.throws(() => service.createEntry('acme', 'inbox', 'x', 'link'), /Unknown kind/);
  rmSync(join(project, 'sprint-12'), { recursive: true });
  rmSync(join(project, 'inbox', 'cenarios login.md'));
  rmSync(join(project, 'inbox', 'notas.txt'));
});

test('where an item is on this computer: shown in its folder or its full path, inside the project only', () => {
  const project = join(root, 'workspace', 'projects', 'acme');
  const copied: string[] = [];
  const svc = createService(root, { ...noLaunch, copy: (text) => { copied.push(text); } });
  assert.equal(svc.copyPath('acme', 'inbox/us-1.md'), join(project, 'inbox', 'us-1.md'));
  assert.equal(svc.copyPath('acme', 'runs'), join(project, 'runs'));
  assert.deepEqual(copied, [join(project, 'inbox', 'us-1.md'), join(project, 'runs')]);
  assert.throws(() => service.copyPath('acme', 'runs'), /not available/);
  service.revealPath('acme', 'inbox/us-1.md');
  assert.equal(folders.at(-1), join(project, 'inbox'), 'without a file manager it opens the folder that holds the file');
  service.revealPath('acme', 'context');
  assert.equal(folders.at(-1), join(project, 'context'));
  for (const bad of ['../../secret.txt', 'inbox/missing.md']) {
    assert.throws(() => svc.copyPath('acme', bad), ServiceError);
    assert.throws(() => service.revealPath('acme', bad), ServiceError);
  }
  assert.throws(() => svc.copyPath('nope', 'inbox'), /Unknown project/);
});

test('"open with" lists the system programs and opens only with one of them', async () => {
  const opened: string[] = [];
  const calc = { id: 'calc.desktop', name: 'Calc', isDefault: true };
  const svc = createService(root, {
    launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {},
    appChooser: { dialog: false, apps: async () => [calc], open: async (_file, app) => { opened.push(app); } },
  });
  writeFileSync(join(root, 'workspace', 'projects', 'acme', 'inbox', 'sheet.xlsx'), 'x');
  assert.deepEqual(await svc.openWithApps('acme', 'inbox/sheet.xlsx'), { dialog: false, apps: [calc] });
  assert.equal(await svc.openWith('acme', 'inbox/sheet.xlsx', 'calc.desktop'), true);
  assert.deepEqual(opened, ['calc.desktop']);
  await assert.rejects(svc.openWith('acme', 'inbox/sheet.xlsx', '/usr/bin/sh'), /not offered/);
  await assert.rejects(svc.openWith('acme', 'inbox/sheet.xlsx', ''), /not offered/, 'no system dialog here');
  await assert.rejects(svc.openWithApps('acme', 'inbox/us-1.md'), /only for Excel, Word and PDF/);
  await assert.rejects(svc.openWithApps('acme', '../../sheet.xlsx'), ServiceError);
  await assert.rejects(service.openWithApps('acme', 'inbox/sheet.xlsx'), /not available/, 'no chooser given');
  assert.deepEqual(opened, ['calc.desktop']);
});

test('gio mime output: the default program, then the recommended ones', () => {
  const out = 'Default application for “application/vnd.ms-excel”: calc.desktop\nRegistered applications:\n\tcalc.desktop\n\torg.gnome.Nautilus.desktop\nRecommended applications:\n\tgrid.desktop\n\tcalc.desktop\n';
  assert.deepEqual(parseGioMime(out), { def: 'calc.desktop', ids: ['calc.desktop', 'grid.desktop'] });
  assert.deepEqual(parseGioMime('No default applications for “x”\nNo registered applications\nNo recommended applications\n'), { def: '', ids: [] });
  // Nothing recommended (seen for application/pdf): the registered ones.
  const pdf = 'Default application for “application/pdf”: papers.desktop\nRegistered applications:\n\tpdfcraft.desktop\n\tpapers.desktop\nRecommended applications:\n';
  assert.deepEqual(parseGioMime(pdf), { def: 'papers.desktop', ids: ['papers.desktop', 'pdfcraft.desktop'] });
});

test('PdfCraft scripts: open, change, save in place or to a copy, list', () => {
  const quad = [1, 2, 3, 2, 1, 4, 3, 4];
  assert.deepEqual(pdfScript('a.pdf', null, 'ana').map((s) => s.tool), ['doc_open', 'comment_list']);
  const find = pdfScript('a.pdf', { op: 'highlight', page: 2, find: 'prazo', all: true, contents: 'ver', color: 'green' }, 'ana');
  assert.deepEqual(find.map((s) => s.tool), ['doc_open', 'comment_add', 'doc_save', 'comment_list']);
  assert.deepEqual(find[1].args, { doc: 1, type: 'highlight', color: 'green', author: 'ana', contents: 'ver', page: 2, find: 'prazo', all: true });
  assert.deepEqual(find[2].args, { doc: 1 }, 'in place');
  const marks = pdfScript('a.pdf', { op: 'highlight', marks: [{ page: 1, quads: [quad] }, { page: 3, quads: [quad, quad] }], color: 'yellow' }, 'ana', 'inbox/a-edited.pdf');
  assert.deepEqual(marks.filter((s) => s.tool === 'comment_add').map((s) => [s.args.page, (s.args.quads as number[][]).length, 'contents' in s.args]), [[1, 1, false], [3, 2, false]]);
  assert.deepEqual(marks.at(-2)?.args, { doc: 1, path: 'inbox/a-edited.pdf' });
  assert.deepEqual(pdfScript('a.pdf', { op: 'reply', id: 'x', text: 'ok' }, 'ana')[1], { tool: 'comment_reply', args: { doc: 1, id: 'x', text: 'ok', author: 'ana' } });
  assert.deepEqual(pdfScript('a.pdf', { op: 'edit', id: 'x', contents: '' }, 'ana')[1], { tool: 'comment_edit', args: { doc: 1, id: 'x', contents: '' } });
  assert.deepEqual(pdfScript('a.pdf', { op: 'delete', id: 'x' }, 'ana')[1], { tool: 'comment_delete', args: { doc: 1, id: 'x' } });
  // Page edits: the same open → change → save → list.
  const edits: [PdfChange, PdfStep[]][] = [
    [{ op: 'rotate-pages', pages: [2], degrees: 90 }, [{ tool: 'page_rotate', args: { doc: 1, pages: [2], degrees: 90 } }]],
    [{ op: 'delete-pages', pages: [1, 3] }, [{ tool: 'page_delete', args: { doc: 1, pages: [1, 3] } }]],
    [{ op: 'move-page', page: 2, to: 1 }, [{ tool: 'page_move', args: { doc: 1, pages: [2], to: 1 } }]],
    [{ op: 'insert-blank', at: 4 }, [{ tool: 'page_insert_blank', args: { doc: 1, at: 4 } }]],
    [{ op: 'set-info', title: 'Título', author: '' }, [{ tool: 'doc_set_info', args: { doc: 1, key: 'Title', value: 'Título' } }, { tool: 'doc_set_info', args: { doc: 1, key: 'Author', value: '' } }]],
  ];
  for (const [change, middle] of edits) {
    const steps = pdfScript('a.pdf', change, 'ana');
    assert.deepEqual(steps.slice(1, -2), middle, change.op);
    assert.deepEqual(steps.slice(-2).map((x) => x.tool), ['doc_save', 'comment_list']);
  }
});

test('pdfcraft-cli off PATH: install folders on Windows, usual bin folders elsewhere', () => {
  const win = pdfcraftCandidates('win32', { LOCALAPPDATA: 'L', ProgramFiles: 'P' }, 'H');
  assert.deepEqual(win, [join('L', 'Programs', 'ArtCraft', 'PdfCraft', 'pdfcraft-cli.exe'), join('L', 'Programs', 'PdfCraft', 'pdfcraft-cli.exe'),
    join('P', 'ArtCraft', 'PdfCraft', 'pdfcraft-cli.exe'), join('P', 'PdfCraft', 'pdfcraft-cli.exe')]);
  assert.ok(pdfcraftCandidates('darwin', {}, 'H').includes(join('/opt/homebrew/bin', 'pdfcraft-cli')));
  assert.ok(pdfcraftCandidates('linux', {}, 'H').includes(join('H', '.local', 'bin', 'pdfcraft-cli')));
});

test('PDF changes from the UI are checked', () => {
  const quad = [1, 2, 3, 2, 1, 4, 3, 4];
  assert.deepEqual(parsePdfChange({ op: 'highlight', page: 1, find: 'a', color: 'teal' }), { op: 'highlight', page: 1, find: 'a', all: false, contents: undefined, color: 'yellow' });
  assert.equal((parsePdfChange({ op: 'highlight', marks: [{ page: 1, quads: [quad] }] }) as { marks: unknown[] }).marks.length, 1);
  for (const bad of [
    { op: 'highlight', page: 0, find: 'a' }, { op: 'highlight', page: 1.5, find: 'a' }, { op: 'highlight', page: 1, find: '  ' },
    { op: 'highlight', page: 1, find: 'x'.repeat(501) }, { op: 'highlight', marks: [{ page: 1, quads: [quad.slice(1)] }] },
    { op: 'highlight', marks: [{ page: 1, quads: [[...quad.slice(1), Number.NaN]] }] }, { op: 'highlight', marks: [] },
    { op: 'reply', id: 'x', text: '' }, { op: 'edit', id: '', contents: 'a' }, { op: 'delete' }, { op: 'render' }, null,
    { op: 'rotate-pages', pages: [1], degrees: 45 }, { op: 'rotate-pages', pages: [1], degrees: -90 }, { op: 'rotate-pages', pages: [], degrees: 90 },
    { op: 'delete-pages', pages: [1, 1] }, { op: 'delete-pages', pages: [0] }, { op: 'delete-pages', pages: Array.from({ length: 1001 }, (_, i) => i + 1) },
    { op: 'move-page', page: 1, to: 0 }, { op: 'insert-blank', at: 1.5 }, { op: 'set-info', title: 1, author: '' }, { op: 'set-info', title: 'x'.repeat(1001), author: '' },
  ]) assert.throws(() => parsePdfChange(bad), Error, JSON.stringify(bad));
  assert.deepEqual(parsePdfChange({ op: 'rotate-pages', pages: [3, 1], degrees: 270 }), { op: 'rotate-pages', pages: [3, 1], degrees: 270 });
  // A drawing: known kinds, the right number of points, colour and width kept to the palette, text for a text.
  assert.deepEqual(parsePdfChange({ op: 'draw', shapes: [{ kind: 'arrow', page: 2, points: [[1, 2], [3, 4]], color: 'teal', width: 9, extra: 1 }] }),
    { op: 'draw', shapes: [{ kind: 'arrow', page: 2, points: [[1, 2], [3, 4]], color: 'red', width: 2 }] });
  for (const bad of [{ op: 'draw', shapes: [] }, { op: 'draw', shapes: Array(201).fill({ kind: 'pen', page: 1, points: [[0, 0], [1, 1]] }) },
    { op: 'draw', shapes: [{ kind: 'spray', page: 1, points: [[0, 0], [1, 1]] }] }, { op: 'draw', shapes: [{ kind: 'line', page: 1, points: [[0, 0]] }] },
    { op: 'draw', shapes: [{ kind: 'pen', page: 1, points: [[0, 0], [1, Number.NaN]] }] }, { op: 'draw', shapes: [{ kind: 'text', page: 1, points: [[0, 0]], text: ' ' }] },
    { op: 'draw', shapes: [{ kind: 'pen', page: 1, points: Array(5001).fill([0, 0]) }] }]) assert.throws(() => parsePdfChange(bad), Error, JSON.stringify(bad).slice(0, 80));
  assert.deepEqual(parsePdfChange({ op: 'set-info', title: '', author: 'Ana' }), { op: 'set-info', title: '', author: 'Ana' });
  assert.deepEqual(toComments({ comments: [{ id: 'c', page: 2, type: 'highlight', author: 'ana', contents: 'x', color: '#ff0', rect: [10, 20, 110, 32], extra: 1, replies: [{ id: 'r', page: 2, contents: 'ok', rect: [1, 'x'] }] }, { no: 'id' }] }),
    [{ id: 'c', page: 2, type: 'highlight', author: 'ana', contents: 'x', color: '#ff0', rect: [10, 20, 110, 32], replies: [{ id: 'r', page: 2, type: '', author: null, contents: 'ok', color: null, rect: null, replies: [] }] }]);
});

test('the comment cards beside a PDF: each at its place, pushed down when it would overlap the one above', () => {
  assert.deepEqual(stackCards([{ id: 'b', top: 100, height: 80 }, { id: 'a', top: 40, height: 50 }, { id: 'c', top: 150, height: 30 }], 8),
    { a: 40, b: 100, c: 188 });
  assert.deepEqual(stackCards([{ id: 'a', top: 10, height: 100 }, { id: 'b', top: 20, height: 10 }], 8), { a: 10, b: 118 });
});

test('a selection on drawn pages becomes quads in points', () => {
  // Two pages 612pt wide drawn at 918px (zoom 1.5), the second 1200px lower.
  const pages = [{ page: 1, box: { left: 100, top: 0, right: 1018, bottom: 1188 }, widthPt: 612 }, { page: 2, box: { left: 100, top: 1200, right: 1018, bottom: 2388 }, widthPt: 612 }];
  const line = { left: 250, top: 150, right: 400, bottom: 165 };
  assert.deepEqual(selectionMarks([line, line, { left: 100, top: 1230, right: 160, bottom: 1245 }, { left: 0, top: 0, right: 50, bottom: 20 }, { left: 300, top: 300, right: 300.5, bottom: 310 }, pages[0].box], pages), [
    { page: 1, quads: [[100, 100, 200, 100, 100, 110, 200, 110]] },
    { page: 2, quads: [[0, 20, 40, 20, 0, 30, 40, 30]] },
  ]);
});

test('PDF comments go through PdfCraft, inside the project, never changing the inbox file', async () => {
  const project = join(root, 'workspace', 'projects', 'acme');
  writeFileSync(join(project, 'inbox', 'doc.pdf'), '%PDF-1.7\n');
  mkdirSync(join(project, 'runs', 'out'), { recursive: true });
  writeFileSync(join(project, 'runs', 'out', 'r.pdf'), '%PDF-1.7\n');
  const calls: { steps: PdfStep[]; root: string }[] = [];
  let failWith = '';
  const svc = createService(root, { ...noLaunch, pdfcraft: { available: () => true, run: async (steps, dir) => {
    calls.push({ steps, root: dir });
    if (failWith) throw new Error(failWith);
    return steps.map((s) => (s.tool === 'comment_list' ? { comments: [{ id: 'c1', page: 1, replies: [] }] } : {}));
  } } });
  assert.deepEqual(svc.pdfcraftStatus(), { available: true, platform: process.platform });
  assert.deepEqual(service.pdfcraftStatus(), { available: false, platform: process.platform });
  assert.deepEqual((await svc.pdfComments('acme', 'inbox/doc.pdf')).map((c) => c.id), ['c1']);
  assert.equal(calls[0].root, realpathSync(project));
  assert.equal(calls[0].steps[0].args.path, 'inbox/doc.pdf');
  const linked = { id: 'b1111111-1111-4111-8111-111111111111', after: 1, note: { path: svc.createNote('acme', 'PDF linked note', 'content') } };
  svc.setPdfNotes('acme', 'inbox/doc.pdf', [linked]);
  svc.setPdfNotes('acme', 'runs/out/r.pdf', [linked]);
  const change = { op: 'highlight', page: 1, find: 'a', color: 'yellow' };
  assert.equal((await svc.pdfChange('acme', 'inbox/doc.pdf', change)).path, 'inbox/doc-edited.pdf');
  assert.deepEqual(calls.at(-1)?.steps.find((s) => s.tool === 'doc_save')?.args, { doc: 1, path: 'inbox/doc-edited.pdf' });
  writeFileSync(join(project, 'inbox', 'doc-edited.pdf'), '%PDF-1.7\n');
  assert.deepEqual(svc.pdfNotes('acme', 'inbox/doc-edited.pdf'), [linked]);
  assert.equal((await svc.pdfChange('acme', 'inbox/doc.pdf', change)).path, 'inbox/doc-edited-2.pdf');
  assert.equal((await svc.pdfChange('acme', 'inbox/doc-edited.pdf', change)).path, 'inbox/doc-edited.pdf', 'the copy saves in place');
  assert.equal((await svc.pdfChange('acme', 'runs/out/r.pdf', change)).path, 'runs/out/r.pdf');
  assert.deepEqual(calls.at(-1)?.steps.find((s) => s.tool === 'doc_save')?.args, { doc: 1 });
  // Page edits never save over the file, inside the inbox or not; the -edited copy then saves in place.
  const del = { op: 'delete-pages', pages: [1] };
  assert.equal((await svc.pdfChange('acme', 'runs/out/r.pdf', del)).path, 'runs/out/r-edited.pdf');
  assert.deepEqual(calls.at(-1)?.steps.find((s) => s.tool === 'page_delete')?.args, { doc: 1, pages: [1] });
  writeFileSync(join(project, 'runs', 'out', 'r-edited.pdf'), '%PDF-1.7\n');
  assert.equal(svc.pdfNotes('acme', 'runs/out/r-edited.pdf')[0].after, 0);
  assert.equal((await svc.pdfChange('acme', 'runs/out/r-edited.pdf', del)).path, 'runs/out/r-edited.pdf');
  await assert.rejects(svc.pdfChange('acme', 'inbox/doc.pdf', { op: 'render' }), ServiceError);
  await assert.rejects(svc.pdfComments('acme', 'inbox/us-1.md'), /PDF not found/);
  await assert.rejects(svc.pdfComments('acme', '../../x.pdf'), ServiceError);
  await assert.rejects(svc.pdfComments('nope', 'inbox/doc.pdf'), /Unknown project/);
  await assert.rejects(service.pdfComments('acme', 'inbox/doc.pdf'), /not available/);
  failWith = '"zzz" was not found on page 1';
  await assert.rejects(svc.pdfChange('acme', 'runs/out/r.pdf', change), (e: Error) => e instanceof ServiceError && /not found on page 1/.test(e.message));
  for (const f of ['doc.pdf', 'doc-edited.pdf']) rmSync(join(project, 'inbox', f));
  rmSync(join(project, 'runs', 'out'), { recursive: true });
});

test('markers: the set is written once in the language of the person and every request points the AI to it', () => {
  const file = join(root, 'workspace', 'markers.json');
  rmSync(file, { force: true });
  const base = { project: 'acme', activity: 'review', tool: 'print', files: ['us-1.md'], language: 'English', note: '' };
  assert.doesNotMatch(service.launch(base).prompt, /markers\.json/, 'no file yet: nothing to point to');
  const pt = [{ id: 'review', icon: '🔍', name: 'Revisar', meaning: 'Conferir.' }];
  assert.deepEqual(service.markers(pt), pt);
  assert.deepEqual(service.markers([{ id: 'x', icon: '🔥', name: 'Other', meaning: '' }]), pt, 'written once');
  assert.match(service.launch(base).prompt, /listed with their meaning in workspace\/markers\.json/);
  assert.deepEqual(service.saveMarkers([...pt, { id: 'done', icon: '✅', name: 'Pronto', meaning: '' }]).map((m: { id: string }) => m.id), ['review', 'done']);
  rmSync(file, { force: true });
});

test('source code opens read-only with its language; configuration formats stay editable text', async () => {
  const inbox = join(root, 'workspace', 'projects', 'acme', 'inbox');
  const files: Record<string, string> = { 'app.ts': 'const a: number = 1;\n', 'main.py': 'print(1)\n', 'Dockerfile': 'FROM node\n', 'config.yaml': 'a: 1\n', 'Service.cs': 'class A {}\n' };
  try {
    for (const [name, text] of Object.entries(files)) writeFileSync(join(inbox, name), text);
    assert.deepEqual(await service.readFile('acme', 'inbox/app.ts'), { kind: 'code', path: 'inbox/app.ts', text: files['app.ts'], language: 'typescript' });
    assert.equal((await service.readFile('acme', 'inbox/main.py') as { language: string }).language, 'python');
    assert.equal((await service.readFile('acme', 'inbox/Service.cs') as { language: string }).language, 'csharp');
    assert.equal((await service.readFile('acme', 'inbox/Dockerfile') as { language: string }).language, 'dockerfile');
    assert.equal((await service.readFile('acme', 'inbox/config.yaml')).kind, 'text');
    await assert.rejects(async () => service.openFileInIde('acme', 'inbox/nope.ts', 3), /File not found/);
  } finally {
    for (const name of Object.keys(files)) rmSync(join(inbox, name), { force: true });
  }
});

test('code comments: on lines of a source file, kept apart from it; a marker is the prefix of the text', () => {
  const inbox = join(root, 'workspace', 'projects', 'acme', 'inbox');
  const file = join(inbox, 'login.ts'), code = 'export function login() {\n  return 1;\n}\n';
  writeFileSync(file, code);
  try {
    const anchor = { kind: 'code', line: 1, endLine: 3, first: 'export function login() {' };
    const [c] = service.addCodeComment('acme', 'inbox/login.ts', anchor, '[🔍 To review] check the return', 'blue');
    assert.deepEqual([c.anchor, c.text, c.color], [anchor, '[🔍 To review] check the return', 'blue']);
    assert.equal(service.changeCodeComment('acme', 'inbox/login.ts', { op: 'reply', id: c.id, text: 'Done.' })[0].replies?.[0].text, 'Done.');
    assert.equal(service.changeCodeComment('acme', 'inbox/login.ts', { op: 'resolve', id: c.id, resolved: true })[0].resolved, true);
    assert.equal(readFileSync(file, 'utf8'), code, 'the code never changes');
    assert.equal(service.codeComments('acme', 'inbox/login.ts').length, 1);
    assert.deepEqual(service.removeCodeComment('acme', 'inbox/login.ts', c.id), []);
    // A note of the project tied to lines; it follows the file when it is renamed, and is untied without being deleted.
    mkdirSync(join(root, 'workspace', 'projects', 'acme', 'notes'), { recursive: true });
    writeFileSync(join(root, 'workspace', 'projects', 'acme', 'notes', 'login-l1.md'), '# login');
    const [n] = service.addCodeNote('acme', 'inbox/login.ts', anchor, 'notes/login-l1.md');
    assert.equal(n.note, 'notes/login-l1.md');
    assert.throws(() => service.addCodeNote('acme', 'inbox/login.ts', anchor, 'notes/missing.md'), /choose a note of this project/);
    assert.equal(service.renameEntry('acme', 'inbox/login.ts', 'auth'), 'inbox/auth.ts');
    assert.deepEqual(service.codeNotes('acme', 'inbox/auth.ts').map((x: { id: string }) => x.id), [n.id]);
    assert.deepEqual(service.removeCodeNote('acme', 'inbox/auth.ts', n.id), []);
    assert.ok(existsSync(join(root, 'workspace', 'projects', 'acme', 'notes', 'login-l1.md')), 'the note itself stays');
    rmSync(join(inbox, 'auth.ts'), { force: true }); rmSync(join(root, 'workspace', 'projects', 'acme', 'notes', 'login-l1.md'), { force: true });
    writeFileSync(file, code);
    assert.throws(() => service.addCodeComment('acme', 'inbox/login.ts', { kind: 'code', line: 3, endLine: 1, first: '' }, 'x'), /Select lines/);
    writeFileSync(join(inbox, 'notes.txt'), 'x');
    assert.throws(() => service.codeComments('acme', 'inbox/notes.txt'), /Choose a source file/);
  } finally {
    rmSync(file, { force: true }); rmSync(join(inbox, 'notes.txt'), { force: true });
  }
});

// ------------------------------------------------------------- Skills & agents dialog


const noLaunch = { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {} };

test('markdown tables draw merged cells (<< and ^^) as one cell', () => {
  const html = markdownToHtml('| Wide | << | << |\n| --- | --- | --- |\n| Tall | b | c |\n| ^^ | e | f |\n| 2x2 | << | g |\n| ^^ | << | h |\n| \\<< | \\^^ | x |');
  assert.equal(html, '<table><thead><tr><th colspan="3">Wide</th></tr></thead><tbody><tr><td rowspan="2">Tall</td><td>b</td><td>c</td></tr><tr><td>e</td><td>f</td></tr>'
    + '<tr><td colspan="2" rowspan="2">2x2</td><td>g</td></tr><tr><td>h</td></tr><tr><td>&lt;&lt;</td><td>^^</td><td>x</td></tr></tbody></table>');
});

test('markdown rendering escapes HTML and attribute injection', () => {
  const html = markdownToHtml('[x](a"onmouseover="alert(1)) <img src=x onerror=alert(1)> **ok**');
  assert.doesNotMatch(html, /<img|"onmouseover|" onmouseover/);
  // Only embedded raster images become <img>: no remote images, no attribute injection.
  assert.doesNotMatch(markdownToHtml('![a](https://x/y.png) ![b](data:image/png;base64,AA" onerror="x) ![c](data:image/svg+xml;base64,AA)'), /<img/);
  assert.match(html, /<strong>ok<\/strong>/);
});

test('markdown relative images are drawn from their files, inside the project only', () => {
  const project = join(root, 'workspace', 'projects', 'acme');
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  mkdirSync(join(project, 'inbox', 'img'), { recursive: true });
  writeFileSync(join(project, 'inbox', 'img', 'shot one.png'), png);
  writeFileSync(join(project, 'inbox', 'logo.svg'), '<svg onload="alert(1)"/>');
  writeFileSync(join(root, 'outside.png'), png);
  const text = '![shot](img/shot%20one.png) ![up](../../../../outside.png) ![svg](logo.svg) ![web](https://x/y.png) ![none](img/missing.png)';
  writeFileSync(join(project, 'inbox', 'images.md'), text);
  const md = service.readFile('acme', 'inbox/images.md') as Extract<FileContent, { kind: 'markdown' }>;
  const imgs = md.html.match(/<img [^>]*>/g) ?? [];
  // No bytes in the page: a ref (project and path) the app turns into a moki-file:// URL; data-ref is the path as written.
  const ref = Buffer.from('acme\ninbox/img/shot one.png').toString('hex');
  assert.deepEqual(imgs, [`<img alt="shot" data-moki-img="${ref}" loading="lazy" decoding="async" data-ref="${Buffer.from('img/shot%20one.png').toString('hex')}">`]);
  // The preview of unsaved edits draws them the same way, only when told the project and the file.
  assert.match(service.renderMarkdown(`x ${text}`, 'acme', 'inbox/images.md'), new RegExp(`<img alt="shot" data-moki-img="${ref}"`));
  assert.doesNotMatch(service.renderMarkdown(text), /<img/);
  assert.doesNotMatch(service.renderMarkdown(text, '../..', 'inbox/images.md'), /<img/);
  // docImages gives main.ts the file of each ref of this project that is still an image inside it; nothing else.
  const other = Buffer.from('beta\ninbox/img/shot one.png').toString('hex');
  const out = Buffer.from('acme\n../../outside.png').toString('hex');
  const value = service.docImages('acme', [ref, other, out, 'zz', 42, Buffer.from('acme\ninbox/logo.svg').toString('hex')]);
  assert.deepEqual(value, { refs: [ref] });
  assert.equal(servedImages(value)?.get(ref), join(project, 'inbox', 'img', 'shot one.png'));
  assert.throws(() => service.docImages('acme', 'x'), /Invalid images/);
});

test('a pasted picture is a file beside its document, and older documents give theirs up to files', () => {
  const project = join(root, 'workspace', 'projects', 'acme');
  mkdirSync(join(project, 'inbox', 'ev'), { recursive: true });
  writeFileSync(join(project, 'inbox', 'ev', 'evidence.md'), '# Evidence\n');
  const png = new Uint8Array(Buffer.from('89504e470d0a1a0a', 'hex'));
  const first = service.saveDocImage('acme', 'inbox/ev/evidence.md', png, 'image/png');
  const second = service.saveDocImage('acme', 'inbox/ev/evidence.md', png, 'image/png');
  assert.match(first, /^images\/print-\d{14}\.png$/);
  assert.notEqual(first, second); // never overwritten
  assert.deepEqual(readFileSync(join(project, 'inbox', 'ev', first)), Buffer.from(png));
  assert.throws(() => service.saveDocImage('acme', 'inbox/ev/evidence.md', png, 'image/svg+xml'), /Paste an image/);
  assert.throws(() => service.saveDocImage('acme', 'inbox/ev/missing.md', png, 'image/png'), /File not found/);
  assert.throws(() => service.saveDocImage('acme', 'inbox/ev/notes.txt', png, 'image/png'), /File not found/);
  assert.throws(() => service.saveDocImage('acme', '../../outside.md', png, 'image/png'));
  assert.throws(() => service.saveDocImage('acme', 'inbox/ev/evidence.md', new Uint8Array(0), 'image/png'), /Paste an image/);
  assert.throws(() => service.saveDocImage('acme', 'inbox/ev/evidence.md', new Uint8Array(IMAGE_LIMIT + 1), 'image/png'), /too large/);

  const b64 = Buffer.from(png).toString('base64');
  const jpg = Buffer.from('ffd8ffe0', 'hex').toString('base64');
  writeFileSync(join(project, 'inbox', 'ev', 'old.md'), `a ![one](data:image/png;base64,${b64}) b\n\n![two](data:image/jpeg;base64,${jpg} "w=320 center")\n![svg](data:image/svg+xml;base64,AA==)\n`);
  linkSync(join(project, 'inbox', 'ev', 'old.md'), join(project, 'inbox', 'ev', 'before-extract.md'));
  assert.deepEqual(service.extractDocImages('acme', 'inbox/ev/old.md'), { extracted: 2 });
  assert.match(readFileSync(join(project, 'inbox', 'ev', 'before-extract.md'), 'utf8'), /data:image\/png/, 'replaced whole, not written in place');
  const text = readFileSync(join(project, 'inbox', 'ev', 'old.md'), 'utf8');
  const [one, two] = [...text.matchAll(/\]\((images\/[^) ]+)/g)].map((m) => m[1]);
  assert.match(text, /^a !\[one\]\(images\/print-[\d-]+\.png\) b\n\n!\[two\]\(images\/print-[\d-]+\.jpg "w=320 center"\)\n!\[svg\]\(data:image\/svg\+xml;base64,AA==\)\n$/);
  assert.deepEqual(readFileSync(join(project, 'inbox', 'ev', one)), Buffer.from(png));
  assert.deepEqual(readFileSync(join(project, 'inbox', 'ev', two)), Buffer.from(jpg, 'base64'));
  assert.deepEqual(service.extractDocImages('acme', 'inbox/ev/old.md'), { extracted: 0 });
  // A picture past the image limit stays inside the document, untouched (the app could not draw it from a file).
  const huge = `![big](data:image/png;base64,${Buffer.alloc(IMAGE_LIMIT + 3).toString('base64')})\n`;
  writeFileSync(join(project, 'inbox', 'ev', 'huge.md'), huge);
  assert.deepEqual(service.extractDocImages('acme', 'inbox/ev/huge.md'), { extracted: 0 });
  assert.equal(readFileSync(join(project, 'inbox', 'ev', 'huge.md'), 'utf8'), huge);
  // Saving goes through a temporary file that does not stay behind: the document is replaced whole, never written in
  // place (a hard link to the old file keeps the old text, which a write in place would have changed too).
  linkSync(join(project, 'inbox', 'ev', 'old.md'), join(project, 'inbox', 'ev', 'old-link.md'));
  service.writeFile('acme', 'inbox/ev/old.md', 'new text\n');
  assert.equal(readFileSync(join(project, 'inbox', 'ev', 'old-link.md'), 'utf8'), text);
  assert.equal(readFileSync(join(project, 'inbox', 'ev', 'old.md'), 'utf8'), 'new text\n');
  assert.deepEqual(readdirSync(join(project, 'inbox', 'ev')).filter((name) => name.endsWith('.tmp')), []);
});

test('docx extraction keeps headings, lists and tables', () => {
  const md = docxToMarkdown(makeDocx());
  assert.match(md, /^## US-1 Renovação$/m);
  assert.match(md, /^- Item A$/m);
  assert.match(md, /^\| AC1 \| a \\\| b & c \|$/m);
  assert.match(md, /^A B na caixa depois$/m); // tab, text box kept once, text after the box
  assert.match(markdownToHtml(md), /<td>a \| b &amp; c<\/td>/);
  assert.deepEqual(readableInputs(['workspace/x/inbox/a.md'], root), ['workspace/x/inbox/a.md']);
  assert.throws(() => docxToMarkdown(zip([['other.xml', '<x/>']])), /Not a Word document/);
});

test('docx extraction keeps formatting, numbered lists, links, notes, comments and images', () => {
  const W = (body: string) => `<w:document><w:body>${body}</w:body></w:document>`;
  const rels = (items: string) => `<Relationships>${items}</Relationships>`;
  const docx = zip([
    ['word/document.xml', W('<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>bold</w:t></w:r><w:r><w:t xml:space="preserve"> and </w:t></w:r><w:r><w:rPr><w:i/><w:strike/></w:rPr><w:t>gone</w:t></w:r>'
      + '<w:r><w:t xml:space="preserve"> *literal* </w:t></w:r><w:hyperlink r:id="rIdL"><w:r><w:t>site</w:t></w:r></w:hyperlink><w:r><w:footnoteReference w:id="2"/></w:r><w:r><w:commentReference w:id="0"/></w:r></w:p>'
      + '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr></w:pPr><w:r><w:t>first</w:t></w:r></w:p>'
      + '<w:p><w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="3"/></w:numPr></w:pPr><w:r><w:t>nested</w:t></w:r></w:p>'
      + '<w:p><w:r><w:t>1. not a list</w:t></w:r><w:r><w:br/><w:t>second line</w:t></w:r><w:r><w:rPr><w:vanish/></w:rPr><w:t>hidden</w:t></w:r></w:p>'
      + '<w:tbl><w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p><w:r><w:t>wide</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>c</w:t></w:r></w:p></w:tc></w:tr><w:tr><w:tc><w:p/></w:tc><w:tc><w:p/></w:tc><w:tc><w:p><w:r><w:t>z</w:t></w:r></w:p></w:tc></w:tr></w:tbl>'
      + '<w:p><w:r><w:drawing><wp:docPr id="1" name="Shot" descr="Login screen"/><a:blip r:embed="rIdI"/></w:drawing></w:r></w:p>')],
    ['word/_rels/document.xml.rels', rels('<Relationship Id="rIdL" Type="x/hyperlink" Target="https://example.com/a b" TargetMode="External"/><Relationship Id="rIdI" Type="x/image" Target="media/i.png"/>'
      + '<Relationship Id="rN" Type="x/numbering" Target="numbering.xml"/><Relationship Id="rF" Type="x/footnotes" Target="footnotes.xml"/><Relationship Id="rC" Type="x/comments" Target="comments.xml"/>')],
    ['word/numbering.xml', '<w:numbering><w:abstractNum w:abstractNumId="7"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum><w:num w:numId="3"><w:abstractNumId w:val="7"/></w:num></w:numbering>'],
    ['word/footnotes.xml', '<w:footnotes><w:footnote w:id="2"><w:p><w:r><w:t>The note.</w:t></w:r></w:p></w:footnote></w:footnotes>'],
    ['word/comments.xml', '<w:comments><w:comment w:id="0" w:author="Ana"><w:p><w:r><w:t>Check this.</w:t></w:r></w:p></w:comment></w:comments>'],
    ['word/media/i.png', Buffer.from('iVBORw0KGgo=', 'base64')],
  ]);
  const md = docxToMarkdown(docx);
  assert.match(md, /^\*\*bold\*\* and \*~~gone~~\* \\\*literal\\\* \[site\]\(https:\/\/example\.com\/a%20b\)¹\[comment 1\]$/m);
  assert.match(md, /^1\. first\n  - nested$/m);
  assert.match(md, /^1\\\. not a list {2}\nsecond line$/m);
  assert.match(md, /^\| wide \|  \| c \|$/m);
  assert.match(md, /\[image: Login screen\]/);
  assert.match(md, /^¹ The note\.$/m);
  assert.match(md, /^\*\*Comment 1\*\* — Ana: Check this\.$/m);
  const html = markdownToHtml(docxToMarkdown(docx, { preview: true }));
  assert.match(html, /<img alt="Login screen" src="data:image\/png;base64,iVBORw0KGgo=">/);
  assert.match(html, /<strong>bold<\/strong> and <em><del>gone<\/del><\/em> \*literal\*/);
  assert.match(html, /<p>1\. not a list<br>second line<\/p>/);
  assert.match(html, /<thead><tr><th colspan="2">wide<\/th><th>c<\/th><\/tr><\/thead>/, 'the preview draws a merged cell once');
  assert.match(md, /^\| wide \|  \| c \|$/m, 'the AI text keeps the columns with empty cells');
});

test('spreadsheet number formats show values as the spreadsheet programs do', () => {
  const f = (v: number, code: string) => formatNumber(v, code, { locale: 'en-US' });
  assert.equal(f(0.1 + 0.2, 'General'), '0.3');
  assert.equal(f(1234567.891, '#,##0.00'), '1,234,567.89');
  assert.equal(f(1999.9, '[$R$-416] #,##0.00'), 'R$ 1,999.90');
  assert.equal(f(-1234.5, '#,##0.00;(#,##0.00)'), '(1,234.50)');
  assert.equal(f(0, '_-* #,##0.00_-;-* #,##0.00_-;_-* "-"??_-;_-@_-'), ' - ');
  assert.equal(f(0.875, '0.0%'), '87.5%');
  assert.equal(f(1.75, '# ?/?'), '1 3/4');
  assert.equal(f(0.000123, '0.00E+00'), '1.23E-04');
  assert.equal(f(1234, '00000'), '01234');
  assert.equal(f(1310100, '00000-000'), '01310-100');
  assert.equal(f(12345678909, '000\\.000\\.000-00'), '123.456.789-09');
  assert.equal(f(1500000, '#,##0.0,," M"'), '1.5 M');
  assert.equal(f(46319.6041666667, 'dd/mm/yyyy hh:mm'), '24/10/2026 14:30');
  assert.equal(f(46319, 'd-mmm-yy'), '24-Oct-26');
  assert.equal(f(0.604166666666666, 'h:mm AM/PM'), '2:30 PM');
  assert.equal(f(1.5, '[h]:mm:ss'), '36:00:00');
  assert.equal(formatNumber(44857, 'dd/mm/yyyy', { locale: 'en-US', date1904: true }), '24/10/2026');
  assert.equal(formatNumber(1234.5, '#,##0.00', { locale: 'pt-BR' }), '1.234,50');
});

test('note windows: only notes/<file>.md of a listed project or a loose note id, one window per note', () => {
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const file = parseNoteRequest({ project: 'acme', path: 'notes/a.md', theme: 'light' }, root);
  assert.ok(file);
  assert.deepEqual(file, { project: 'acme', path: 'notes/a.md', loose: null, theme: 'light' });
  assert.equal(noteKey(file), 'file:acme:notes/a.md');
  assert.deepEqual(noteQuery(file), { view: 'note', project: 'acme', path: 'notes/a.md' });
  const loose = parseNoteRequest({ loose: id }, root);
  assert.ok(loose);
  assert.equal(noteKey(loose), `loose:${id}`);
  assert.deepEqual(noteQuery(loose), { view: 'note', loose: id });
  const fresh = parseNoteRequest({ loose: 'new' }, root);
  assert.ok(fresh);
  assert.equal(noteKey(fresh), '', 'a new note always gets its own window');
  const bad = [null, 'x', {}, { path: 'notes/a.md' }, { project: 'nope', path: 'notes/a.md' }, { project: 'acme', path: '../secret.md' },
    { project: 'acme', path: 'notes/../../x.md' }, { project: 'acme', path: 'inbox/us-1.md' }, { project: 'acme', loose: id }, { loose: 'abc' }];
  for (const raw of bad) assert.equal(parseNoteRequest(raw, root), null, JSON.stringify(raw));
});

test('fs-guard sandbox and file type rules', () => {
  const base = mkdtempSync(join(tmpdir(), 'qa-sandbox-'));
  try {
    mkdirSync(join(base, 'inbox'));
    writeFileSync(join(base, 'inbox', 'us.md'), 'x');
    assert.ok(resolveInside(base, 'inbox/us.md').endsWith('us.md'));
    assert.throws(() => resolveInside(base, 'inbox/../../outside.txt'), PathError);
    // an absolute path is refused even when it points inside the folder: callers always send paths relative to it
    assert.throws(() => resolveInside(base, join(base, 'inbox', 'us.md')), /Absolute paths/);
    try {
      symlinkSync(tmpdir(), join(base, 'link'), 'junction');
      assert.throws(() => resolveInside(base, 'link'), PathError);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EPERM') throw e;
    }
  } finally { rmSync(base, { recursive: true, force: true }); }
  assert.equal(isEditable('a.md'), true);
  assert.equal(isEditable('state.json'), false);
  assert.equal(isOpenable('report.xlsx'), true);
  assert.equal(isOpenable('run.bat'), false);
});

// A project id from the UI is checked with one stat (isProject), not by listing every project.
test('project ids: only a plain folder name with a project.json is a project', () => {
  mkdirSync(join(root, 'workspace', 'projects', 'no-json'), { recursive: true }); // a folder is not a project without project.json
  for (const id of ['', '.', '..', '../acme', 'acme/..', '../../acme', 'a/b', 'a\\b', 'acme/', '/acme', 'acme\0', 'nope', 'no-json', 'ACME-missing', 42, null, undefined, {}, ['acme']]) {
    assert.equal(isProject(id, root), false, JSON.stringify(id));
    assert.throws(() => service.tree(id as string), /Unknown project/, JSON.stringify(id));
  }
  assert.equal(isProject('acme', root), true);
  assert.ok(service.tree('acme').length > 0);
  const other = mkdtempSync(join(tmpdir(), 'qa-other-'));
  try { assert.equal(isProject('acme', other), false, 'another workspace does not know it'); } finally { rmSync(other, { recursive: true, force: true }); }
});
