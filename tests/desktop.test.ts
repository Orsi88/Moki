import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, cpSync, symlinkSync, existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import { spawn, spawnSync } from 'node:child_process';
import { pptx, SAMPLE_DECK } from './pptx-fixture.ts';
import { CHANGED_OUTSIDE, callService, createService, ServiceError, servedFile, servedImages, type FileContent, type TreeNode } from '../desktop/service.ts';
import { PathError, resolveInside, isEditable, isOpenable } from '../desktop/fs-guard.ts';
import { launchInTerminal, pluginArgs, scriptFor, windowsStartArgs, type LaunchResult } from '../desktop/launcher.ts';
import type { TermSpec } from '../desktop/terminals.ts';
import { parseGioMime } from '../desktop/open-with.ts';
import { parsePdfChange, pdfcraftCandidates, pdfScript, toComments, type PdfChange, type PdfStep } from '../desktop/pdfcraft.ts';
import { selectionMarks, selectionNote, stackCards } from '../app/src/pdf-quads.ts';
import { allMarked, toggleMarked } from '../app/src/upload-select.ts';
import { acceptsItem, droppedItem, ITEM_DRAG, itemPayload, parseItem } from '../app/src/item-drag.ts';
import { docxToMarkdown, readableInputs } from '../scripts/lib/docx.ts';
import { frameworkId, frameworkTarget, syncFramework } from '../desktop/framework.ts';
import { folderArg } from '../desktop/shell-folder.ts';
import { noteKey, noteQuery, parseNoteRequest } from '../desktop/notes.ts';
import { remapPdfNotes, type PdfNote } from '../desktop/pdf-notes.ts';
import { listActivities } from '../scripts/lib/activities.ts';
import { markdownToHtml } from '../scripts/lib/markdown.mjs';
import { formatNumber } from '../scripts/lib/numfmt.mjs';
import { zip } from '../scripts/lib/zip.mjs';
import { buildXlsx } from '../scripts/xlsx.mjs';
import { ROOT } from '../scripts/lib/repo.mjs';
import { CRAFT_APPS, craftAssetEndings, createProject, installPlan, machineName, nodeInstallPlan, projectSummary, isProject, linuxPackageFamily, pickCraftAssets, slugify, TOOLS, windowsSafePrompt, type ToolKey } from '../scripts/lib/core.ts';

// Fixture: a framework root with a few skills, the project template and one project.
const root = mkdtempSync(join(tmpdir(), 'qa-desktop-'));
const RUN = '20261020-0900-failure-analysis-x';
const launched: { tool: ToolKey; prompt: string; plugins?: string[] }[] = [];
const folders: string[] = [];
const opened: string[] = [];
let service: ReturnType<typeof createService>;

function makeDocx(): Buffer {
  const p = (text: string, style = '') => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:t>${text}</w:t></w:r></w:p>`;
  const cell = (text: string) => `<w:tc>${p(text)}</w:tc>`;
  const xml = `<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${p('US-1 Renovação', 'Heading1')}${p('Item A', 'ListBullet')}`
    + `<w:tbl><w:tr>${cell('AC')}${cell('Rule')}</w:tr><w:tr>${cell('AC1')}${cell('a | b &amp; c')}</w:tr></w:tbl>${p('Fim')}`
    + '<w:p><w:r><w:t>A</w:t><w:tab/><w:t>B</w:t></w:r><w:r><w:drawing><w:txbxContent><w:p><w:r><w:t>na caixa</w:t></w:r></w:p></w:txbxContent></w:drawing></w:r>'
    + '<mc:Fallback><w:pict><w:txbxContent><w:p><w:r><w:t>na caixa</w:t></w:r></w:p></w:txbxContent></w:pict></mc:Fallback><w:r><w:t>depois</w:t></w:r></w:p></w:body></w:document>';
  return zip([['word/document.xml', xml]]);
}

before(() => {
  for (const s of ['failure-analysis', 'automation', 'project-context', 'requirements-review', 'dispatch']) {
    cpSync(join(ROOT, 'skills', s), join(root, 'skills', s), { recursive: true });
  }
  cpSync(join(ROOT, 'templates'), join(root, 'templates'), { recursive: true });
  cpSync(join(ROOT, 'agents'), join(root, 'agents'), { recursive: true });
  cpSync(join(ROOT, 'activities'), join(root, 'activities'), { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify({ version: '9.9.9' }));
  createProject('acme', 'Acme', root);
  const project = join(root, 'workspace', 'projects', 'acme');
  mkdirSync(join(project, 'runs', RUN, 'outputs'), { recursive: true });
  writeFileSync(join(project, 'runs', RUN, 'state.json'), JSON.stringify({ status: 'awaiting-approval', currentStep: 'interview', skill: 'failure-analysis' }));
  writeFileSync(join(project, 'runs', RUN, 'outputs', 'report.md'), '# Report\n\nSee [the story](../../../inbox/us-1.md).');
  writeFileSync(join(project, 'inbox', 'us-1.md'), '# US-1');
  writeFileSync(join(project, 'inbox', 'report.pdf'), '%PDF-1.4');
  writeFileSync(join(project, 'inbox', 'page.html'), '<h1>Page</h1>');
  writeFileSync(join(project, 'inbox', 'us-2.docx'), makeDocx());
  writeFileSync(join(project, 'inbox', 'cases.xlsx'), zip([
    ['xl/workbook.xml', '<workbook><sheets><sheet name="Cases" r:id="rId1"/><sheet name="Empty" state="hidden" r:id="rId2"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/></Relationships>'],
    // Prefixed elements (as some .NET tools write), a phonetic guide and an escaped line break.
    ['xl/sharedStrings.xml', '<x:sst><x:si><x:t>Id</x:t><x:rPh><x:t>ID</x:t></x:rPh></x:si><x:si><x:r><x:t>Renova</x:t></x:r><x:r><x:t>&amp;ção_x000D_</x:t></x:r></x:si></x:sst>'],
    ['xl/styles.xml', '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="10"/><xf numFmtId="0"><alignment horizontal="centerContinuous" vertical="center" wrapText="1"/></xf></cellXfs></styleSheet>'],
    // An empty hidden row written as <row/> must not take the next row's cells.
    ['xl/worksheets/sheet1.xml', '<cols><col min="2" max="2" width="20" customWidth="1"/><col min="3" max="3" width="9" hidden="1"/></cols>'
      + '<sheetData><row r="1"><c r="A1" s="3" t="s"><v>0</v></c><c r="F1" s="1"/></row><row r="2" hidden="1"/><row r="3"><c r="B3" t="s"><v>1</v></c><c r="C3"><v>42</v></c>'
      + '<c r="E3" t="inlineStr"><is><t>00123</t></is></c><c r="D3" t="b"><v>1</v></c><c r="F3" s="1"><v>46319</v></c><c r="G3" s="2"><v>0.875</v></c><c r="H3"><f>SUM(C3:C3)</f></c></row>'
      + '<row r="1048576"><c r="A1048576" s="1"/></row></sheetData><mergeCells><mergeCell ref="A1:B2"/><mergeCell ref="A5000:C5001"/></mergeCells><drawing r:id="rId9"/>'],
    ['xl/worksheets/sheet2.xml', '<sheetData/>'],
  ]));
  writeFileSync(join(project, 'inbox', 'tool.exe'), 'MZ');
  writeFileSync(join(root, 'secret.txt'), 'outside');
  service = createService(root, {
    launch: (tool, prompt, _root, plugins): LaunchResult => { launched.push({ tool, prompt, plugins }); return { opened: true, message: 'fake' }; },
    openFolder: (f) => { folders.push(f); },
    openPath: (f) => { opened.push(f); },
  });
});

after(() => rmSync(root, { recursive: true, force: true }));

const flatten = (nodes: TreeNode[]): TreeNode[] => nodes.flatMap((n) => [n, ...flatten(n.children ?? [])]);

test('projects and project creation', async () => {
  assert.deepEqual((await service.projects()).map((p) => p.id), ['acme']);
  const created = service.createProject('Billing Portal — Fase 2');
  assert.equal(created.id, 'billing-portal-fase-2');
  assert.equal(created.name, 'Billing Portal — Fase 2');
  assert.ok(existsSync(join(root, 'workspace', 'projects', 'billing-portal-fase-2', 'context', 'index.md')));
  assert.throws(() => service.createProject('Billing Portal — Fase 2'), /already exists/);
  assert.throws(() => service.createProject('   '), ServiceError);
  assert.equal(slugify('Ação & Crítica!'), 'acao-critica');
});

test('deleting a project needs the word "delete" and removes only its folder', async () => {
  const linked = mkdtempSync(join(tmpdir(), 'qa-linked-'));
  writeFileSync(join(linked, 'keep.txt'), 'x');
  service.createProject('Doomed');
  const dir = join(root, 'workspace', 'projects', 'doomed');
  const file = join(dir, 'project.json');
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), repository: linked }));
  for (const word of ['', 'Delete', 'excluir', 'delete ']) assert.throws(() => service.deleteProject('doomed', word), /Type delete/);
  assert.ok(existsSync(dir));
  assert.throws(() => service.deleteProject('../doomed', 'delete'), /Unknown project/);
  assert.equal(service.deleteProject('doomed', 'delete'), true);
  assert.ok(!existsSync(dir));
  assert.ok(existsSync(join(linked, 'keep.txt')), 'the linked folder stays');
  assert.ok(!(await service.projects()).some((p) => p.id === 'doomed'));
  rmSync(linked, { recursive: true, force: true });
});

test('suspending moves the project out of every listing and resuming brings it back as it was', async () => {
  const tag = service.saveTag({ name: 'Sleepy tag' });
  service.createProject('Sleepy');
  service.setProjectTags('sleepy', [tag.id]);
  const dir = join(root, 'workspace', 'projects', 'sleepy');
  writeFileSync(join(dir, 'inbox', 'note.md'), 'zzz-unique-word');
  assert.equal((await service.search('zzz-unique-word', [])).files.length, 1);

  // A project with a terminal still running is not moved (its files are open, and Windows would refuse).
  const busy = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {}, runningTerminals: (p) => (p === 'sleepy' ? 1 : 0) });
  assert.throws(() => busy.suspendProject('sleepy'), /still running.*terminal/);
  assert.throws(() => service.suspendProject('../sleepy'), /Unknown project/);

  assert.equal(service.suspendProject('sleepy'), true);
  assert.ok(!existsSync(dir));
  assert.ok(!(await service.projects()).some((p) => p.id === 'sleepy'));
  assert.deepEqual(service.suspendedProjects(), [{ id: 'sleepy', name: 'Sleepy' }]);
  assert.equal((await service.search('zzz-unique-word', [])).files.length, 0, 'search does not read a suspended project');
  assert.throws(() => service.createProject('Sleepy'), /already exists \(suspended\)/);
  service.removeTag(tag.id); // removed while suspended: resuming drops it from the project

  assert.throws(() => service.resumeProject('acme'), /Unknown suspended project/);
  assert.equal(service.resumeProject('sleepy').id, 'sleepy');
  assert.ok(existsSync(join(dir, 'inbox', 'note.md')));
  assert.deepEqual(projectSummary('sleepy', root).tags, []);
  assert.deepEqual(service.suspendedProjects(), []);
  service.deleteProject('sleepy', 'delete');
});

test('tree lists the project, hides dot files and shows runs only as their deliveries', () => {
  const tree = service.tree('acme');
  assert.deepEqual(tree.slice(0, 3).map((n) => n.name), ['context', 'inbox', 'runs']);
  const all = flatten(tree);
  assert.equal(all.some((n) => n.name.startsWith('.')), false);
  assert.equal(all.some((n) => n.path === `runs/${RUN}`), false, 'a run is not a folder of the tree');
  assert.throws(() => service.tree('../..'), /Unknown project/);
});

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

test('MCPs: the last section lists the servers configured where the AI tools start', () => {
  writeFileSync(join(root, '.mcp.json'), JSON.stringify({ mcpServers: { jira: {}, playwright: {} } }));
  mkdirSync(join(root, '.codex'), { recursive: true });
  writeFileSync(join(root, '.codex', 'config.toml'), '[mcp_servers.github]\ncommand = "x"\n');
  const mcps = service.tree('acme').at(-1);
  assert.equal(mcps?.name, 'MCPs');
  assert.deepEqual(mcps?.children?.filter((c) => c.mcp === '.mcp.json').map((c) => c.name), ['jira', 'playwright']);
  assert.deepEqual(mcps?.children?.filter((c) => c.mcp === '.codex/config.toml').map((c) => c.name), ['github']);
  rmSync(join(root, '.mcp.json'));
  rmSync(join(root, '.codex'), { recursive: true });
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

test('run details and open activities', () => {
  assert.equal(service.run('acme', RUN).currentStep, 'interview');
  assert.throws(() => service.run('acme', 'nope'), /Unknown activity/);
  assert.throws(() => service.run('../..', RUN), /Unknown project/);
  assert.deepEqual(service.openRuns('acme').map((r) => r.id), [RUN]);
});

test('launch validates every choice against fixed lists', () => {
  const base = { project: 'acme', activity: 'review', tool: 'claude', files: ['us-1.md'], language: 'English', note: '' };
  assert.throws(() => service.launch({ ...base, project: '../acme' }), /Unknown project/);
  assert.throws(() => service.launch({ ...base, activity: 'rm -rf' }), /Unknown activity/);
  assert.throws(() => service.launch({ ...base, tool: 'powershell' }), /Unknown tool/);
  assert.throws(() => service.launch({ ...base, files: ['../../secret.txt'] }), /Not in the project inbox/);
  assert.throws(() => service.launch({ ...base, files: [] }), /needs at least one file/);
  assert.throws(() => service.launch({ ...base, activity: 'automation' }), /not available yet/);
  assert.throws(() => service.launch({ ...base, activity: 'resume', run: 'x' }), /open activity/);
  assert.equal(launched.length, 0);
});

test('project name and description updates preserve all other project settings', async () => {
  const before = (await service.projects()).find((p) => p.id === 'acme')!;
  const file = join(root, 'workspace', 'projects', 'acme', 'project.json');
  const data = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  assert.throws(() => service.setProjectName('acme', '   '), /name/);
  assert.throws(() => service.setProjectName('../acme', 'Wrong'), /Unknown project/);
  assert.throws(() => service.setProjectDescription('acme', 'x'.repeat(2001)), /2000/);
  const renamed = service.setProjectName('acme', '  New title  ');
  assert.equal(renamed.id, 'acme');
  assert.equal(renamed.name, 'New title');
  assert.equal(renamed.description, before.description);
  assert.equal((await service.projects()).find((p) => p.id === 'acme')!.name, 'New title'); // the list is not kept stale by the scan cache
  const described = service.setProjectDescription('acme', 'First line\nSecond line');
  assert.equal(described.name, 'New title');
  assert.equal(described.description, 'First line\nSecond line');
  assert.equal((await service.projects()).find((p) => p.id === 'acme')!.description, 'First line\nSecond line');
  const after = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  assert.deepEqual({ ...after, name: data.name, description: data.description }, data);
  service.setProjectName('acme', before.name);
  service.setProjectDescription('acme', before.description);
});

test('activity tracking is optional, validated and never creates a run', () => {
  const base = { project: 'acme', activity: 'review', tool: 'print', files: ['us-1.md'], language: 'English', note: '' };
  const token = 'a'.repeat(32);
  const runs = service.activityRuns('acme');
  const result = service.launch({ ...base, trackingId: token });
  assert.match(result.prompt, new RegExp(`use the slug moki-${token}`));
  assert.match(result.prompt, /Do not create a run solely for tracking/);
  assert.deepEqual(service.activityRuns('acme'), runs);
  assert.throws(() => service.launch({ ...base, trackingId: '../bad' }), /Invalid activity tracking identifier/);
  assert.throws(() => service.launch({ ...base, activity: 'resume', trackingId: token }), /Invalid activity tracking identifier/);
  assert.doesNotMatch(service.launch(base).prompt, /solely for tracking/);
});

test('calling into a terminal uses the validated launch request without launching another tool', () => {
  const pasted: { project: string; id: string; prompt: string }[] = [];
  const svc = createService(root, {
    launch: () => { throw new Error('must not start a tool'); },
    openFolder: () => undefined,
    openPath: () => undefined,
    pasteRequest: (project, id, prompt) => { pasted.push({ project, id, prompt }); return id === 'ai-1'; },
  });
  const req = { project: 'acme', activity: 'review', tool: 'claude', files: ['us-1.md'], language: 'English', note: 'Check permissions', trackingId: 'b'.repeat(32) };
  const runs = svc.activityRuns('acme');
  const result = svc.invokeInTerminal(req, 'ai-1');
  assert.equal(result.prepared, true);
  assert.deepEqual(pasted, [{ project: 'acme', id: 'ai-1', prompt: result.prompt }]);
  assert.match(result.prompt, /requirements-review skill/);
  assert.match(result.prompt, /workspace\/projects\/acme\/inbox\/us-1.md/);
  assert.match(result.prompt, /Check permissions/);
  assert.match(result.prompt, /--activity review/);
  assert.match(result.prompt, /moki-b{32}/);
  assert.deepEqual(svc.activityRuns('acme'), runs);
  assert.throws(() => svc.invokeInTerminal({ ...req, files: [] }, 'ai-1'), /needs at least one file/);
  assert.throws(() => svc.invokeInTerminal({ ...req, project: '../acme' }, 'ai-1'), /Unknown project/);
  assert.throws(() => svc.invokeInTerminal({ ...req, files: ['../../secret.txt'] }, 'ai-1'), /Not in the project inbox/);
  assert.throws(() => svc.invokeInTerminal({ ...req, activity: 'skill', skill: 'missing' }, 'ai-1'), /Choose a skill that can run/);
  assert.throws(() => svc.invokeInTerminal(req, null), /running AI terminal/);
  assert.equal(pasted.length, 1, 'invalid choices never reach the terminal');
  assert.throws(() => svc.invokeInTerminal(req, 'closed'), /running AI terminal/);
  assert.throws(() => service.invokeInTerminal(req, 'ai-1'), /running AI terminal/);
});

test('a run records the activity it came from; the requests and the tree show it, and its scenario', () => {
  // The request asks the AI to record the activity (with or without the app's tracking), but not when resuming.
  const base = { project: 'acme', activity: 'review', tool: 'print', files: ['us-1.md'], language: 'English', note: '' };
  assert.match(service.launch(base).prompt, /add --activity review to npm run new-run \(or write "activity": "review" in its state\.json\)/);
  const runs = join(root, 'workspace', 'projects', 'acme', 'runs');
  const make = (id: string, extra: Record<string, unknown>) => {
    mkdirSync(join(runs, id), { recursive: true });
    writeFileSync(join(runs, id, 'state.json'), JSON.stringify({ schemaVersion: '1', id, project: 'acme', status: 'in-progress', currentStep: '', completedSteps: [], pending: [], approvals: [], inputs: [], results: [], artifacts: [], createdAt: 'x', updatedAt: 'x', ...extra }));
  };
  make('20261108-1030-requirements-review-login-error', { skill: 'requirements-review', activity: 'review' });
  make('20261108-1031-failure-analysis-checkout', { skill: 'failure-analysis' });
  try {
    const listed = service.activityRuns('acme');
    const from = listed.find((r) => r.id === '20261108-1030-requirements-review-login-error');
    assert.equal(from?.activity?.id, 'review');
    assert.ok(from?.activity?.label);
    assert.equal(from?.scenario, 'login error');
    const free = listed.find((r) => r.id === '20261108-1031-failure-analysis-checkout');
    assert.equal(free?.activity, null);
    assert.equal(free?.scenario, 'checkout');
  } finally {
    rmSync(join(runs, '20261108-1030-requirements-review-login-error'), { recursive: true });
    rmSync(join(runs, '20261108-1031-failure-analysis-checkout'), { recursive: true });
  }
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

test('an activity pinned to a project lands in its project.json, in the order pinned, and only a known activity', () => {
  const file = join(root, 'workspace', 'projects', 'acme', 'project.json');
  const before = readFileSync(file, 'utf8');
  try {
    assert.deepEqual(service.setActivityPin('acme', 'review', true), ['review']);
    assert.deepEqual(service.setActivityPin('acme', 'failure', true), ['review', 'failure']);
    assert.deepEqual(service.setActivityPin('acme', 'review', true), ['failure', 'review'], 'pinning again moves it last, never twice');
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).pinnedActivities, ['failure', 'review']);
    assert.deepEqual(service.setActivityPin('acme', 'failure', false), ['review']);
    assert.throws(() => service.setActivityPin('acme', 'nao-existe', true), /Unknown activity/);
    assert.throws(() => service.setActivityPin('acme', '../x', true), /Unknown activity/);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).name, JSON.parse(before).name, 'the rest of project.json stays');
  } finally {
    writeFileSync(file, before);
  }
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

test('Deliveries: the tree lists only the files the runs delivered, straight under runs/, newest run first', () => {
  const runs = join(root, 'workspace', 'projects', 'acme', 'runs');
  const id = '20261109-1500-requirements-review-us-12';
  const dir = join(runs, id);
  for (const sub of ['inputs', 'logs', 'work', 'outputs', 'evidence', 'empty']) mkdirSync(join(dir, sub), { recursive: true });
  const delivered = [`workspace/projects/acme/runs/${id}/outputs/final-report.md`, `workspace/projects/acme/runs/${id}/evidence/print.png`, `workspace/projects/acme/runs/${id}/outputs/gone.pdf`, 'workspace/projects/acme/context/glossary.md', `workspace/projects/acme/runs/${id}/../../inbox/x.md`];
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ schemaVersion: '1', id, project: 'acme', skill: 'requirements-review', title: 'Revisão da US-12', status: 'completed', currentStep: '', completedSteps: [], pending: [], approvals: [], inputs: [], results: [], artifacts: delivered, createdAt: 'x', updatedAt: 'x' }));
  writeFileSync(join(dir, 'inputs', 'us-12.md'), 'x');
  writeFileSync(join(dir, 'logs', 'publication.jsonl'), '{}');
  writeFileSync(join(dir, 'work', 'draft.md'), 'x');
  writeFileSync(join(dir, 'outputs', 'final-report.md'), '# Report');
  writeFileSync(join(dir, 'evidence', 'print.png'), 'x');
  try {
    const deliveries = service.tree('acme').find((n) => n.name === 'runs')?.children ?? [];
    // Only what the run delivered and still exists, as files right under runs/: no run folder, no outputs/ step,
    // no work, inputs or logs, nothing outside the run, nothing that is gone.
    assert.deepEqual(deliveries.filter((c) => c.path.startsWith(`runs/${id}/`)).map((c) => [c.name, c.path, c.type]), [
      ['final-report.md', `runs/${id}/outputs/final-report.md`, 'file'], ['print.png', `runs/${id}/evidence/print.png`, 'file'],
    ]);
    assert.ok(deliveries.every((c) => c.type === 'file'));
    assert.ok(existsSync(join(dir, 'logs', 'publication.jsonl'))); // out of sight, not deleted
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});


test('project settings keep the name, the description\'s lines, the defaults and the instructions at start; a default agent is turned on', () => {
  const file = join(root, 'workspace', 'projects', 'acme', 'project.json');
  const before = readFileSync(file, 'utf8');
  try {
    const summary = service.setupProject('acme', {
      name: 'Logs do pagamento', description: 'Linha um\nLinha dois', linkedSkills: [],
      defaults: [{ kind: 'agent', id: 'failure-analyst' }, { kind: 'skill', id: 'failure-analysis' }, { kind: 'activity', id: 'failure' }],
      startInstructions: 'Horário de Brasília.\nResponda em tópicos.',
    });
    assert.equal(summary.name, 'Logs do pagamento');
    assert.equal(summary.description, 'Linha um\nLinha dois');
    assert.deepEqual(summary.defaults.map((d) => `${d.kind}:${d.id}`), ['agent:failure-analyst', 'skill:failure-analysis', 'activity:failure']);
    assert.equal(summary.startInstructions, 'Horário de Brasília.\nResponda em tópicos.');
    assert.ok(service.projectAgents('acme').includes('failure-analyst'));
    // Not available here: refused, and nothing is written.
    assert.throws(() => service.setupProject('acme', { description: '', linkedSkills: [], defaults: [{ kind: 'agent', id: 'nao-existe' }] }), /Not available as a default here: nao-existe/);
    assert.throws(() => service.setupProject('acme', { description: '', linkedSkills: [], defaults: [{ kind: 'operation', id: 'nenhuma' }] }), /Not available as a default here/);
    assert.throws(() => service.setupProject('acme', { description: '', linkedSkills: [], defaults: [{ kind: 'robot', id: 'x' }] }), /Invalid project defaults/);
    assert.throws(() => service.setupProject('acme', { name: '  ', description: '', linkedSkills: [] }), /Give the project a name/);
    // An older caller that sends neither keeps them.
    assert.equal(service.setupProject('acme', { description: 'Outra', linkedSkills: [] }).defaults.length, 3);
  } finally { writeFileSync(file, before); }
});

test('an AI opened in the project starts with its defaults: one activity without files runs, anything else waits', () => {
  const file = join(root, 'workspace', 'projects', 'acme', 'project.json');
  const before = readFileSync(file, 'utf8');
  service.saveActivity({ label: 'Resumo rápido', description: '', category: '', kind: 'prompt', target: '', files: 'none', note: '', tags: [], template: 'Resuma o estado do projeto em três linhas.' });
  const own = listActivities(root, 'acme').find((a) => a.label === 'Resumo rápido');
  assert.ok(own);
  try {
    assert.deepEqual(service.startOf('acme', 'claude', 'English'), { prompt: '', label: '', several: false }); // nothing set
    service.setupProject('acme', { description: '', linkedSkills: [], defaults: [{ kind: 'activity', id: own.id }], startInstructions: 'Seja breve.' });
    const run = service.startOf('acme', 'claude', 'Portuguese (pt-BR)');
    assert.match(run.prompt, /Resuma o estado do projeto em três linhas\./);
    assert.match(run.prompt, /Additional instructions: Seja breve\./);
    assert.match(run.prompt, new RegExp(`add --activity ${own.id} to npm run new-run`)); // its origin is recorded, as for any activity
    assert.equal(run.label, 'Resumo rápido');
    service.setupProject('acme', { description: '', linkedSkills: [], defaults: [{ kind: 'agent', id: 'failure-analyst' }], startInstructions: '' });
    const waits = service.startOf('acme', 'claude', 'English');
    assert.match(waits.prompt, /Act as the failure-analyst agent/);
    assert.match(waits.prompt, /wait for it: do not start any work before that/);
    assert.deepEqual({ label: waits.label, several: waits.several }, { label: 'failure-analyst', several: false });
    service.setupProject('acme', { description: '', linkedSkills: [], defaults: [{ kind: 'agent', id: 'failure-analyst' }, { kind: 'skill', id: 'failure-analysis' }] });
    assert.deepEqual({ label: service.startOf('acme', 'claude', 'English').label, several: service.startOf('acme', 'claude', 'English').several }, { label: '', several: true });
  } finally {
    writeFileSync(file, before);
    service.deleteActivity(own.id);
  }
});

test('project settings and the workspace settings mirror each other through the project\'s own tag', () => {
  const other = service.createProject('Mirror Other').id;
  const third = service.createProject('Mirror Third').id; // so two projects are not every project
  const own = service.saveActivity({ label: 'Checklist do log', description: '', category: '', kind: 'prompt', target: '', files: 'none', note: '', tags: [`project:${other}`], template: 'Revise o log.' });
  const style = service.saveTemplate({ name: 'Cliente', tags: [`project:${other}`], style: {} as never });
  const tagsOf = () => listActivities(root).find((a) => a.id === own.id)!.tags;
  const reach = () => service.projectLinks('acme');
  try {
    assert.equal(reach().activities.find((a) => a.id === own.id)?.state, 'off');
    assert.equal(reach().templates.find((t) => t.id === style.id)?.state, 'off');
    // Checked in the project: the project's tag, as Settings › Activities and Templates show it; the template picked is in use.
    service.setProjectLinks('acme', { activities: { [own.id]: true }, templates: { [style.id]: true }, template: style.id });
    assert.deepEqual(tagsOf(), [`project:${other}`, 'project:acme']);
    assert.deepEqual(service.templates().find((t) => t.id === style.id)?.tags, [`project:${other}`, 'project:acme']);
    assert.deepEqual(reach().templates.filter((t) => t.inUse).map((t) => t.id), [style.id]);
    // Tagged in the workspace's settings: the project sees it the same way.
    service.saveActivity({ ...own, id: own.id, kind: 'prompt', target: '', files: 'none', template: 'Revise o log.', tags: [`project:${other}`] });
    assert.equal(reach().activities.find((a) => a.id === own.id)?.state, 'off');
    service.saveActivity({ ...own, id: own.id, kind: 'prompt', target: '', files: 'none', template: 'Revise o log.', tags: [`project:${other}`, 'project:acme'] });
    assert.equal(reach().activities.find((a) => a.id === own.id)?.state, 'own');
    // Unchecked here: only this project's tag goes, and the template goes back to the automatic choice.
    service.setProjectLinks('acme', { activities: { [own.id]: false }, templates: { [style.id]: false }, template: null });
    assert.deepEqual(tagsOf(), [`project:${other}`]);
    assert.ok(!reach().templates.find((t) => t.id === style.id)?.inUse);
    // The template for every project stays; a Moki activity cannot be linked here.
    const general = service.templates().find((t) => !t.tags.length)!;
    assert.throws(() => service.setProjectLinks('acme', { templates: { [general.id]: false } }), /template for every project stays/);
    assert.throws(() => service.setProjectLinks('acme', { activities: { review: false } }), /Only your own activities/);
    // MCP servers are only shown here.
    assert.ok(Array.isArray(reach().mcp));
  } finally {
    service.deleteActivity(own.id);
    service.removeTemplate(style.id);
    service.deleteProject(other, 'delete');
    service.deleteProject(third, 'delete');
  }
});

test('npm run new-run records --activity, and refuses an activity the project does not see', () => {
  const ws = mkdtempSync(join(tmpdir(), 'qa-newrun-'));
  try {
    mkdirSync(join(ws, 'projects', 'loja'), { recursive: true });
    writeFileSync(join(ws, 'projects', 'loja', 'project.json'), JSON.stringify({ project: 'loja', name: 'Loja' }));
    const run = (...extra: string[]) => spawnSync(process.execPath, [join(ROOT, 'scripts', 'new-run.mjs'), '--project', 'loja', '--skill', 'test-design', '--slug', 'carrinho', ...extra],
      { cwd: ROOT, env: { ...process.env, QA_WORKSPACE: ws }, encoding: 'utf8' });
    const ok = run('--activity', 'tests', '--title', '  Casos do   carrinho ');
    assert.equal(ok.status, 0, ok.stderr);
    const dir = readdirSync(join(ws, 'projects', 'loja', 'runs'))[0];
    assert.equal(JSON.parse(readFileSync(join(ws, 'projects', 'loja', 'runs', dir, 'state.json'), 'utf8')).activity, 'tests');
    assert.equal(JSON.parse(readFileSync(join(ws, 'projects', 'loja', 'runs', dir, 'state.json'), 'utf8')).title, 'Casos do carrinho');
    // The run starts with its state only: folders are made when a file goes there, never empty.
    assert.deepEqual(readdirSync(join(ws, 'projects', 'loja', 'runs', dir)), ['state.json']);
    assert.equal(JSON.parse(readFileSync(join(ws, 'projects', 'loja', 'runs', dir, 'state.json'), 'utf8')).terminal, undefined, 'outside a Moki terminal: no terminal');
    // Inside a Moki terminal, the run records which one (QA_TERMINAL); anything else is ignored.
    const inTerminal = (value: string, slug: string) => spawnSync(process.execPath, [join(ROOT, 'scripts', 'new-run.mjs'), '--project', 'loja', '--skill', 'test-design', '--slug', slug],
      { cwd: ROOT, env: { ...process.env, QA_WORKSPACE: ws, QA_TERMINAL: value }, encoding: 'utf8' });
    assert.equal(inTerminal('t1-7', 'de-um-terminal').status, 0);
    assert.equal(inTerminal('../x', 'nome-ruim').status, 0);
    const stateOf = (slug: string) => JSON.parse(readFileSync(join(ws, 'projects', 'loja', 'runs', readdirSync(join(ws, 'projects', 'loja', 'runs')).find((d) => d.endsWith(slug))!, 'state.json'), 'utf8'));
    assert.equal(stateOf('de-um-terminal').terminal, 't1-7');
    assert.equal(stateOf('nome-ruim').terminal, undefined);
    const bad = run('--activity', 'nao-existe');
    assert.notEqual(bad.status, 0);
    assert.match(bad.stderr, /Unknown activity "nao-existe"/);
  } finally { rmSync(ws, { recursive: true, force: true }); }
});

test('launch builds the request; Word files are extracted', () => {
  const r = service.launch({ project: 'acme', activity: 'review', tool: 'claude', files: ['us-1.md', 'us-2.docx'], language: 'Portuguese (pt-BR)', note: 'line1\nline2' });
  assert.equal(r.opened, true);
  assert.equal(launched.length, 1);
  assert.match(r.prompt, /requirements-review skill .*inbox\/us-1\.md.*\.extracted\/us-2\.docx\.md/);
  // The note and the language close the request; then, as the tracking slug, where a run made for it came from.
  assert.match(r.prompt, /Additional instructions: line1 line2\. Talk to me in Portuguese \(pt-BR\)\. If this request creates a run, record the activity it came from: add --activity review /);
  const chat = service.launch({ project: 'acme', activity: 'resume', run: RUN, tool: 'chat', files: [], language: 'English', note: '' });
  assert.equal(chat.opened, false);
  assert.ok((chat as { upload: string[] }).upload.some((u) => u.endsWith('state.json')));
  assert.equal(launched.length, 1, 'chat does not launch anything');
});

test('tags share context between projects; launch lists it and applies exclusions', async () => {
  const projects = join(root, 'workspace', 'projects');
  try {
    const a = service.saveTag({ name: 'Pagamentos' });
    assert.equal(a.id, 'pagamentos');
    assert.equal(service.saveTag({ name: 'Pagamentos' }).id, a.id, 'same name returns the existing tag');
    assert.throws(() => service.saveTag({ name: '  ' }), /name is required/);
    const other = service.createProject('Docs', 'qa', null, [a.id, 'unknown']);
    assert.deepEqual(other.tags, [a.id], 'unknown ids are dropped');
    service.createProject('Plain');
    writeFileSync(join(projects, 'docs', 'context', 'rules.md'), '# Rules');
    writeFileSync(join(projects, 'docs', 'inbox', 'secret.md'), 'not shared');
    writeFileSync(join(projects, 'plain', 'inbox', 'flow.md'), '# Flow');
    assert.deepEqual(service.setFileTags('plain', 'inbox/flow.md', [a.id]), [a.id]);
    assert.throws(() => service.setFileTags('plain', '../docs/inbox/secret.md', [a.id]), ServiceError);
    assert.throws(() => service.setFileTags('plain', 'inbox/missing.md', [a.id]), /not found/);
    assert.throws(() => service.setFileTags('plain', 'project.json', [a.id]), /cannot be tagged/);

    assert.deepEqual(service.contextChoice('acme').shared, [], 'acme has no tags yet');
    service.setProjectTags('acme', [a.id]);
    const choice = service.contextChoice('acme');
    assert.ok(choice.own.includes('workspace/projects/acme/context/index.md'));
    const sources = choice.shared[0].sources;
    assert.deepEqual(sources.map((s) => [s.project, s.whole]), [['docs', true], ['plain', false]]);
    assert.ok(sources[0].paths.includes('workspace/projects/docs/context/rules.md'));
    assert.ok(!sources[0].paths.some((p) => p.includes('/inbox/')), 'the inbox of a tagged project is not shared');
    assert.deepEqual(sources[1].paths, ['workspace/projects/plain/inbox/flow.md']);

    const base = { project: 'acme', activity: 'open', tool: 'print', files: [], language: 'English', note: '' };
    assert.throws(() => service.launch({ ...base, exclude: ['workspace/projects/docs/inbox/secret.md'] }), /Not in this project's context/);
    const r = service.launch({ ...base, exclude: ['workspace/projects/docs/context/rules.md', 'workspace/projects/acme/context/index.md'] });
    assert.match(r.prompt, /Shared context I authorize .*tag Pagamentos, project docs: [^;]*workspace\/projects\/docs\/context\/index\.md[^;]*; tag Pagamentos, project plain: workspace\/projects\/plain\/inbox\/flow\.md\./);
    assert.doesNotMatch(r.prompt, /docs\/context\/rules\.md|secret\.md/);
    assert.match(r.prompt, /Do not use these files of this project in this activity: workspace\/projects\/acme\/context\/index\.md\./);

    service.removeTag(a.id);
    assert.deepEqual(service.tags(), []);
    assert.deepEqual((await service.projects()).find((p) => p.id === 'acme')?.tags, []);
    assert.deepEqual(service.fileTags('plain'), {});
    assert.doesNotMatch(service.launch(base).prompt, /Shared context/);
  } finally {
    for (const p of ['docs', 'plain']) rmSync(join(projects, p), { recursive: true, force: true });
    rmSync(join(root, 'workspace', 'tags.json'), { force: true });
  }
});

test('agent library: built-in agents are read-only, copies are editable and validated', () => {
  const names = service.agents().map((a) => a.name);
  assert.ok(names.includes('requirements-analyst') && names.includes('automation-engineer'));
  assert.equal(service.agents().find((a) => a.name === 'automation-engineer')?.usable, false);
  assert.ok(service.categories().some((c) => c.id === 'quality'));
  assert.throws(() => service.saveAgent('requirements-analyst', 'x'), /cannot be edited/);
  assert.throws(() => service.deleteAgent('requirements-analyst'), /cannot be deleted/);
  assert.throws(() => service.agent('../secret'), /Unknown agent/);

  const copy = service.duplicateAgent('requirements-analyst');
  assert.equal(copy.name, 'requirements-analyst-custom');
  assert.equal(copy.source, 'custom');
  assert.equal(copy.basedOn, 'requirements-analyst');
  const file = join(root, 'workspace', 'library', 'agents', 'quality', 'requirements-analyst-custom.md');
  const text = readFileSync(file, 'utf8');
  assert.match(text, /^# Requirements Analyst \(custom\)$/m);

  assert.throws(() => service.saveAgent(copy.name, text.replace('name: requirements-analyst-custom', 'name: other')), /must match the file name/);
  assert.throws(() => service.saveAgent(copy.name, text.replace('skills: requirements-review', 'skills: made-up')), /unknown skill "made-up"/);
  assert.throws(() => service.saveAgent(copy.name, text.replace('access: project-write', 'access: root')), /access must be one of/);
  assert.equal(service.saveAgent(copy.name, text.replace('## Boundaries', '## Boundaries\n\nAlways cite the rule id.')), true);
  assert.match(service.agent(copy.name).html, /Always cite the rule id/);
  assert.match(readFileSync(join(root, 'agents', 'quality', 'requirements-analyst.md'), 'utf8'), /^# Requirements Analyst$/m, 'the original never changes');

  assert.equal(service.deleteAgent(copy.name), true);
  assert.ok(!existsSync(file));
});

test('agents in operations: inputs, outputs, MCP servers and AI are read, validated and saved', () => {
  const builtin = service.agent('requirements-analyst');
  assert.deepEqual(builtin.inputs, ['User stories']);
  assert.deepEqual(builtin.outputs, ['review-matrix.json', '*.xlsx', '*.pdf']);
  assert.deepEqual(builtin.mcps, []);
  assert.equal(builtin.ai, '');
  assert.throws(() => service.saveAgentContract('requirements-analyst', { inputs: [] }), /cannot be edited/);

  const copy = service.duplicateAgent('requirements-analyst');
  const contract = { inputs: ['User stories', 'Business rules'], outputs: ['matriz.xlsx'], mcps: [{ name: 'jira', mode: 'read' }, { name: 'azure-devops', mode: 'execute' }], ai: 'codex' };
  assert.equal(service.saveAgentContract(copy.name, contract), true);
  const saved = service.agent(copy.name);
  assert.deepEqual({ inputs: saved.inputs, outputs: saved.outputs, mcps: saved.mcps, ai: saved.ai }, contract);
  const file = join(root, 'workspace', 'library', 'agents', 'quality', `${copy.name}.md`);
  const text = readFileSync(file, 'utf8');
  assert.match(text, /^mcps:\n {2}jira: read\n {2}azure-devops: execute\nai: codex\nmetadata:$/m, 'written before metadata, in the file format');
  assert.match(text, /^# Requirements Analyst \(custom\)$/m, 'the body stays');

  // Saved again: replaced, never duplicated; an empty contract removes the keys.
  service.saveAgentContract(copy.name, { ...contract, mcps: [{ name: 'jira', mode: 'read' }], ai: '' });
  assert.equal(readFileSync(file, 'utf8').match(/^mcps:/gm)?.length, 1);
  assert.doesNotMatch(readFileSync(file, 'utf8'), /azure-devops|^ai:/m);
  service.saveAgentContract(copy.name, { inputs: [], outputs: [], mcps: [], ai: '' });
  assert.doesNotMatch(readFileSync(file, 'utf8'), /^(inputs|outputs|mcps|ai):/m);

  for (const [bad, why] of [
    [{ outputs: ['folder/file.md'] }, /must be a file name/],
    [{ outputs: ['no-extension'] }, /must be a file name/],
    [{ inputs: ['A', 'a'] }, /listed twice/],
    [{ inputs: ['one, two'] }, /no commas/],
    [{ mcps: [{ name: 'jira', mode: 'write' }] }, /mode must be read or execute/],
    [{ mcps: [{ name: '../x', mode: 'read' }] }, /invalid MCP server name/],
    [{ ai: 'chat' }, /ai must be one of/],
  ] as const) assert.throws(() => service.saveAgentContract(copy.name, bad), why);

  // Reading only means writing nothing.
  writeFileSync(file, readFileSync(file, 'utf8').replace('access: project-write', 'access: read-only'));
  assert.throws(() => service.saveAgentContract(copy.name, { outputs: ['x.md'] }), /read-only agent writes nothing/);
  assert.throws(() => service.saveAgentContract(copy.name, { mcps: [{ name: 'jira', mode: 'execute' }] }), /cannot execute/);
  assert.equal(service.saveAgentContract(copy.name, { inputs: ['Log'], mcps: [{ name: 'jira', mode: 'read' }] }), true);
  service.deleteAgent(copy.name);

  // The page of one of your agents saves description, instructions, skills and contract at once.
  const mine = service.duplicateAgent('test-designer');
  const page = service.agent(mine.name);
  assert.throws(() => service.saveAgentProfile('test-designer', { description: 'x', body: page.body, skills: page.skills, contract: {} }), /cannot be edited/);
  const body = `${page.body.trim()}\n\nExtra line.\n`;
  assert.equal(service.saveAgentProfile(mine.name, { description: '"Quoted" start', body, skills: ['project-context', 'requirements-review'], contract: { inputs: ['Stories'], outputs: ['cases.json'], mcps: [], ai: '' } }), true);
  const after = service.agent(mine.name);
  assert.equal(after.description, '"Quoted" start');
  assert.deepEqual(after.skills, ['project-context', 'requirements-review']);
  assert.deepEqual(after.inputs, ['Stories']);
  assert.match(after.body, /Extra line\.\n$/);
  assert.match(after.text, /^---\nname: test-designer-custom\ndescription: "\"Quoted\" start"\n/);
  assert.throws(() => service.saveAgentProfile(mine.name, { description: 'x', body: '# No sections', skills: ['project-context'], contract: {} }), /missing section "## Role"/);
  assert.throws(() => service.saveAgentProfile(mine.name, { description: ' ', body, skills: ['project-context'], contract: {} }), /Write a description/);
  assert.throws(() => service.saveAgentProfile(mine.name, { description: 'x', body, skills: ['nope'], contract: {} }), /Unknown skills: nope/);
  service.deleteAgent(mine.name);

  // Agents created for a project carry the same fields in their file.
  mkdirSync(join(root, 'workspace', 'projects', 'acme', 'skills', 'my-skill'), { recursive: true });
  writeFileSync(join(root, 'workspace', 'projects', 'acme', 'skills', 'my-skill', 'SKILL.md'), '---\nname: my-skill\ndescription: x\n---\n');
  const created = service.createScopeAgent('acme', { name: 'api-tester', description: 'Tests APIs.', skills: ['my-skill'], scope: 'project', contract: { inputs: ['Contract'], outputs: ['report.md'], mcps: [{ name: 'jira', mode: 'read' }], ai: 'claude' } });
  assert.match(readFileSync(created.file, 'utf8'), /^description: "Tests APIs\."\ninputs: Contract\noutputs: report\.md\nmcps:\n {2}jira: read\nai: claude\n---$/m);
  assert.deepEqual(service.projectItems('acme').agents.find((a) => a.name === 'api-tester')?.contract, { inputs: ['Contract'], outputs: ['report.md'], mcps: [{ name: 'jira', mode: 'read' }], ai: 'claude' });
  assert.throws(() => service.createScopeAgent('acme', { name: 'bad', description: 'x', skills: ['my-skill'], scope: 'project', contract: { outputs: ['a/b.md'] } as never }), /Not created: output "a\/b\.md"/);
  rmSync(created.file);
  rmSync(join(root, 'workspace', 'projects', 'acme', 'skills'), { recursive: true });
});

test('operations: exported with the library agents they use and imported on another computer, replaced or copied', async () => {
  const mine = service.duplicateAgent('requirements-analyst');
  const op = service.saveOperation({ name: 'Leva e traz', description: '', steps: [{ id: 's1', agent: `library:${mine.name}`, x: 0, y: 0 }, { id: 's2', agent: 'library:test-designer', x: 300, y: 0 }],
    links: [{ from: 's1', to: 's2', gate: 'approval', map: {} }] });
  const out = join(mkdtempSync(join(tmpdir(), 'qa-opfile-')), 'op.moki-operation.json');
  const svc = createService(root, { ...noLaunch, saveFile: async () => out, pickFile: async () => out });
  try {
    const sent = await svc.exportOperation(op.id);
    assert.equal(sent?.agents, 1, 'only the person\'s own agent travels; built-in ones are everywhere');
    const pack = JSON.parse(readFileSync(out, 'utf8'));
    assert.equal(pack.agents[0].name, mine.name);
    // The other computer: the agent is not there.
    const agentFile = join(root, 'workspace', 'library', 'agents', pack.agents[0].file);
    rmSync(agentFile);
    const seen = await svc.importOperationPick();
    assert.deepEqual([seen?.exists, seen?.agents], [true, [{ name: mine.name, status: 'new' }]]);
    const copied = svc.importOperationApply('copy');
    assert.equal(copied.id, `${op.id}-2`);
    assert.ok(existsSync(agentFile), 'the agent came with it');
    writeFileSync(agentFile, `${readFileSync(agentFile, 'utf8')}\nchanged here`);
    await svc.importOperationPick();
    const replaced = svc.importOperationApply('replace');
    assert.deepEqual([replaced.id, replaced.kept], [op.id, [mine.name]], 'the agent changed here stays as it is');
    assert.match(readFileSync(agentFile, 'utf8'), /changed here/);
    assert.throws(() => svc.importOperationApply('copy'), /Choose the operation file again/);
    // Linked to a project as a default: listed as the project's own, first.
    service.setupProject('acme', { description: '', linkedSkills: [], defaults: [{ kind: 'operation', id: op.id }] });
    assert.equal(service.projectOperations('acme')[0]?.id, op.id);
    service.setupProject('acme', { description: '', linkedSkills: [], defaults: [] });
  } finally {
    for (const id of [op.id, `${op.id}-2`]) { try { service.deleteOperation(id); } catch { /* gone */ } }
    service.deleteAgent(mine.name);
  }
});

test('operations: a line of agents; arrows pass outputs, the rest goes to the initial form; saved in the library', () => {
  const keys = service.operationAgents().map((a) => a.key);
  assert.ok(keys.includes('library:requirements-analyst') && keys.includes('library:test-designer'));
  assert.ok(!keys.includes('library:automation-engineer'), 'agents not usable yet are left out');

  const ra = 'library:requirements-analyst';
  const td = 'library:test-designer';
  const fa = 'library:failure-analyst';
  const base = { name: 'Revisão e testes', description: '', steps: [{ id: 's1', agent: ra, x: 20, y: 40 }, { id: 's2', agent: td, x: 300, y: 40.6 }] };
  const saved = service.saveOperation({ ...base, links: [{ from: 's1', to: 's2', gate: 'approval', map: { 'Business rules': 'review-matrix.json' } }] });
  assert.equal(saved.id, 'revisao-e-testes');
  assert.equal(saved.steps[1].y, 41, 'positions are whole pixels');
  assert.deepEqual(saved.check.order, ['s1', 's2']);
  assert.deepEqual(saved.check.initialInputs.map((i) => `${i.step}:${i.input}`), ['s1:User stories', 's2:User stories', 's2:Acceptance criteria']);
  assert.deepEqual(saved.check.approvals, ['s2']);
  assert.deepEqual(saved.check.errors, []);
  const file = join(root, 'workspace', 'library', 'operations', 'revisao-e-testes.json');
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).links[0].map['Business rules'], 'review-matrix.json');
  assert.equal(service.operations().length, 1);

  // Renamed: same id. A second one with the same name is refused; another name gets its own id.
  assert.equal(service.saveOperation({ ...saved, name: 'Revisão completa' }).id, 'revisao-e-testes');
  assert.throws(() => service.saveOperation({ ...base, name: 'revisão completa', links: [] }), /already an operation named/);
  assert.equal(service.saveOperation({ ...base, name: 'Outra', links: [] }).id, 'outra');

  // Lanes: coloured bands of the board, kept as drawn (width within limits); a bad colour is refused.
  const lanes = [{ id: 'l1', name: 'Análise', color: '#7FB2E5', width: 90 }, { id: 'l2', name: 'Testes', color: '#8fbf7f', width: 320 }];
  assert.deepEqual(service.saveOperation({ ...base, id: 'outra', name: 'Outra', lanes, links: [] }).lanes,
    [{ id: 'l1', name: 'Análise', color: '#7fb2e5', width: 160 }, { id: 'l2', name: 'Testes', color: '#8fbf7f', width: 320 }]);
  assert.throws(() => service.saveOperation({ ...base, id: 'outra', name: 'Outra', lanes: [{ id: 'l1', name: 'X', color: 'red', width: 200 }], links: [] }), /Invalid lane "X"/);

  const fill = (m: { text: string; params: Record<string, string> }) => m.text.replace(/\{(\w+)\}/g, (_, k: string) => m.params[k]);
  const check = (links: unknown[], steps = base.steps) => {
    const c = service.checkOperation({ ...base, steps, links });
    return { ...c, errors: c.errors.map(fill), warnings: c.warnings.map(fill) };
  };
  const three = [...base.steps, { id: 's3', agent: fa, x: 600, y: 40 }];
  assert.match(check([{ from: 's1', to: 's2', gate: 'auto', map: {} }, { from: 's1', to: 's3', gate: 'auto', map: {} }], three).errors.join(), /two steps/);
  assert.match(check([{ from: 's1', to: 's2', gate: 'auto', map: {} }, { from: 's2', to: 's1', gate: 'auto', map: {} }]).errors.join(), /loop/);
  assert.match(check([{ from: 's1', to: 's2', gate: 'auto', map: { 'User stories': 'made-up.md' } }]).errors.join(), /not an output of requirements-analyst/);
  assert.match(check([{ from: 's1', to: 's2', gate: 'auto', map: { Nope: 'review-matrix.json' } }]).errors.join(), /not an input of test-designer/);
  assert.match(check([{ from: 's1', to: 's2', gate: 'later', map: {} }]).errors.join(), /unknown kind/);
  assert.match(check([], [{ id: 's1', agent: 'library:gone', x: 0, y: 0 }]).errors.join(), /not available/);
  assert.match(check([]).warnings.join(), /not linked to the others: test-designer/);
  // The failure analyst delivers no file: in the middle, the next step would receive nothing.
  const middle = check([{ from: 's3', to: 's1', gate: 'auto', map: {} }, { from: 's1', to: 's2', gate: 'auto', map: {} }], three);
  assert.deepEqual(middle.order, ['s3', 's1', 's2']);
  assert.match(middle.warnings.join(), /failure-analyst delivers no files/);
  assert.deepEqual(middle.approvals, [], 'auto arrows and no MCP that executes: nothing waits');
  assert.throws(() => service.saveOperation({ ...base, name: 'Loop', links: [{ from: 's1', to: 's2', gate: 'auto', map: {} }, { from: 's2', to: 's1', gate: 'auto', map: {} }] }), /Not saved: .*loop/);
  assert.throws(() => service.saveOperation({ ...base, name: '  ', links: [] }), /Give the operation a name/);

  assert.equal(service.deleteOperation('outra'), true);
  assert.equal(service.deleteOperation('revisao-e-testes'), true);
  assert.deepEqual(service.operations(), []);
  assert.throws(() => service.deleteOperation('../x'), /Unknown operation/);
});

// docs/operation-recipes.md: the recipes are built from the built-in agents' contracts; drawn as documented, the board has no error.
test('operation recipe Pente-fino: the round reviewer and Wiggins chain with no error, asking only the MF at the start', () => {
  const fill = (m: { text: string; params: Record<string, string> }) => m.text.replace(/\{(\w+)\}/g, (_, k: string) => m.params[k]);
  const op = {
    schemaVersion: 1, id: 'pente-fino', name: 'Pente-fino', description: 'MF review with the team', start: 's1', maxRounds: 4, lanes: [],
    steps: [
      { id: 's1', agent: 'library:round-reviewer', x: 40, y: 40 },
      { id: 's2', agent: 'library:wiggins', x: 340, y: 40 },
      { id: 's3', agent: 'library:wiggins', x: 340, y: 200 },
    ],
    links: [
      { from: 's1', to: 's2', gate: 'approval', map: { 'Publication to make': 'publication-*.md' }, when: 'matrix-ready' },
      { from: 's1', to: 's2', gate: 'approval', map: { 'Publication to make': 'publication-*.md' }, when: 'pending' },
      { from: 's2', to: 's1', gate: 'approval', map: {}, when: 'published' },
      { from: 's1', to: 's3', gate: 'approval', map: { 'Publication to make': 'publication-*.md' }, when: 'report-ready' },
    ],
  };
  const c = service.checkOperation(op);
  assert.deepEqual(c.errors.map(fill), []);
  assert.deepEqual(c.initialInputs.map((i) => i.input), ['MF number or URL']);
});

test('operations in a project: linked, started with the initial form, run step by step through files', async () => {
  const { validateSchema } = await import('../scripts/lib/schema.mjs');
  const runSchema = JSON.parse(readFileSync(join(ROOT, 'schemas', 'execution-state.schema.json'), 'utf8'));
  const started: { tool: string; prompt: string }[] = [];
  const svc = createService(root, {
    ...noLaunch,
    launch: (tool, prompt) => { started.push({ tool, prompt }); return { opened: true, message: '', terminal: { id: `t${started.length}`, title: tool } }; },
    detectTools: () => ({ claude: true, codex: true, 'cursor-agent': false, gemini: false, antigravity: false }) as never,
  });
  const op = svc.saveOperation({
    name: 'Fluxo QA', description: '', lanes: [{ id: 'l1', name: 'Análise', color: '#7fb2e5', width: 300 }],
    steps: [{ id: 's1', agent: 'library:requirements-analyst', x: 20, y: 60 }, { id: 's2', agent: 'library:test-designer', x: 320, y: 60 }],
    links: [{ from: 's1', to: 's2', gate: 'approval', map: { 'Business rules': 'review-matrix.json' } }],
  });
  assert.throws(() => svc.operationPlan('acme', 'made-up'), /Unknown operation/);
  assert.equal(svc.operationPlan('acme', op.id).operation.id, op.id);
  assert.deepEqual(svc.setProjectOperations('acme', [op.id, 'made-up']), [op.id]);
  assert.deepEqual(svc.projectOperations('acme').map((o) => o.id), [op.id]);
  const plan = svc.operationPlan('acme', op.id);
  assert.deepEqual(plan.steps.map((s) => s.agent), ['requirements-analyst', 'test-designer']);
  assert.ok('claude' in plan.mcpsByTool && Array.isArray(plan.mcpsByTool.antigravity));

  assert.throws(() => svc.startOperation('acme', op.id, { tools: { s1: 'claude' } }), /Choose an AI tool for every step/);
  assert.throws(() => svc.startOperation('acme', op.id, { tools: { s1: 'claude', s2: 'gemini' } }), /not installed/);
  assert.throws(() => svc.startOperation('acme', op.id, { tools: { s1: 'claude', s2: 'codex' }, answers: [{ step: 's1', input: 'User stories', files: ['inbox/nope.md'] }] }), /Not in the project inbox/);
  const run = svc.startOperation('acme', op.id, {
    tools: { s1: 'claude', s2: 'codex' }, context: 'Revisar o login',
    answers: [{ step: 's1', input: 'User stories', text: 'US-1 login', files: ['inbox/us-1.md'] }, { step: 'x', input: 'ignored', text: 'x', files: [] }],
  });
  const dir = join(root, 'workspace', 'projects', 'acme', 'runs', run.id);
  assert.match(run.id, /^\d{8}-\d{4}-op-fluxo-qa$/);
  assert.deepEqual(run.steps.map((s) => [s.id, s.ai, s.lane]), [['s1', 'claude', 'Análise'], ['s2', 'codex', '']]);
  assert.deepEqual(run.visits.map((v) => [v.slot, v.status]), [['s1', 'ready']]);
  const request = readFileSync(join(dir, 'inputs', 'request.md'), 'utf8');
  assert.match(request, /Revisar o login/);
  assert.match(request, /### User stories\n\nUS-1 login\n\n- File: `workspace\/projects\/acme\/inbox\/us-1\.md`/);
  assert.doesNotMatch(request, /ignored/);

  // Step 1: started by the app, done when its handoff and every declared output are there.
  assert.deepEqual(svc.advanceOperations('acme'), [{ run: run.id, step: 's1' }]);
  const first = svc.startOperationStep('acme', run.id, 's1', 'Portuguese (pt-BR)');
  assert.equal(started[0].tool, 'claude');
  assert.match(first.prompt, /Act as the requirements-analyst agent: read agents\/quality\/requirements-analyst\.md/);
  assert.match(first.prompt, /multi-agent operation "Fluxo QA"/);
  assert.match(first.prompt, new RegExp(`write workspace/projects/acme/runs/${run.id}/handoff/s1\\.md`));
  assert.match(first.prompt, new RegExp(`write the question in workspace/projects/acme/runs/${run.id}/waiting/s1\\.md`));
  assert.doesNotMatch(first.prompt, /outcome:/, 'no results declared: no outcome asked');
  assert.throws(() => svc.startOperationStep('acme', run.id, 's1', 'English'), /cannot start now/, 'never twice');
  assert.equal(svc.operationRun('acme', run.id).visits[0].terminal, 't1');

  // The agent stops to ask something: the run waits for the user, with the question.
  writeFileSync(join(dir, 'waiting', 's1.md'), 'Qual ambiente devo considerar?');
  svc.advanceOperations('acme');
  let state = svc.operationRun('acme', run.id);
  assert.equal(state.status, 'awaiting-input');
  assert.equal(state.visits[0].question, 'Qual ambiente devo considerar?');
  assert.deepEqual(state.pending.map((p) => p.description), ['Qual ambiente devo considerar?']);
  rmSync(join(dir, 'waiting', 's1.md'));
  svc.advanceOperations('acme');
  assert.equal(svc.operationRun('acme', run.id).status, 'in-progress', 'answered: back to work');

  mkdirSync(join(dir, 'outputs', 's1'), { recursive: true });
  writeFileSync(join(dir, 'outputs', 's1', 'review-matrix.json'), '{}');
  writeFileSync(join(dir, 'outputs', 's1', 'Matriz.xlsx'), 'x');
  writeFileSync(join(dir, 'handoff', 's1.md'), 'Revisei.');
  assert.deepEqual(svc.advanceOperations('acme'), []);
  assert.deepEqual(svc.operationRun('acme', run.id).visits[0].missing, ['*.pdf']);
  writeFileSync(join(dir, 'outputs', 's1', 'Relatório.pdf'), 'x');
  assert.deepEqual(svc.advanceOperations('acme'), [], 'an approval arrow: nothing starts on its own');
  state = svc.operationRun('acme', run.id);
  assert.equal(state.status, 'awaiting-approval');
  assert.deepEqual(state.visits.map((v) => [v.slot, v.status]), [['s1', 'done'], ['s2', 'awaiting-approval']]);
  assert.ok(!svc.openRuns('acme').some((r) => r.id === run.id), 'not resumed as a single activity: Moki runs it');

  // Paused: approving does not start it; resuming does.
  assert.equal(svc.pauseOperation('acme', run.id, true).status, 'paused');
  assert.equal(svc.approveOperationStep('acme', run.id), 's2');
  assert.deepEqual(svc.advanceOperations('acme'), []);
  svc.pauseOperation('acme', run.id, false);
  assert.deepEqual(svc.advanceOperations('acme'), [{ run: run.id, step: 's2' }]);
  const second = svc.startOperationStep('acme', run.id, 's2', 'English');
  assert.equal(started[1].tool, 'codex');
  assert.match(second.prompt, new RegExp(`delivered its files in workspace/projects/acme/runs/${run.id}/outputs/s1/`));
  assert.match(second.prompt, /"Business rules" is review-matrix\.json/);
  assert.match(second.prompt, /answered in the request: "User stories", "Acceptance criteria"/);

  mkdirSync(join(dir, 'outputs', 's2', 'export'), { recursive: true });
  for (const f of ['mapping.md', 'test-cases.json', 'export/Casos.xlsx']) writeFileSync(join(dir, 'outputs', 's2', f), 'x');
  writeFileSync(join(dir, 'handoff', 's2.md'), 'Casos prontos.');
  svc.advanceOperations('acme');
  state = svc.operationRun('acme', run.id);
  assert.equal(state.status, 'completed');
  assert.ok(state.artifacts.includes(`workspace/projects/acme/runs/${run.id}/outputs/s2/export/Casos.xlsx`));
  assert.deepEqual(state.approvals.map((a) => [a.step, a.decision]), [['s2', 'approved']]);
  assert.deepEqual(validateSchema(runSchema, JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8'))), [], 'a valid run for the framework');
  assert.match(readFileSync(join(root, 'workspace', 'projects', 'acme', 'activity-log.md'), 'utf8'), new RegExp(`operation: Fluxo QA \\| ${run.id}`));

  const other = svc.startOperation('acme', op.id, { tools: { s1: 'claude', s2: 'claude' } });
  assert.equal(svc.cancelOperation('acme', other.id).status, 'cancelled');
  assert.deepEqual(svc.advanceOperations('acme'), []);
  assert.throws(() => svc.pauseOperation('acme', other.id, true), /has ended/);
  assert.deepEqual(svc.operationRuns('acme').map((r) => r.status).sort(), ['cancelled', 'completed']);

  svc.setProjectOperations('acme', []);
  svc.deleteOperation(op.id);
  rmSync(join(root, 'workspace', 'projects', 'acme', 'runs', run.id), { recursive: true });
  rmSync(join(root, 'workspace', 'projects', 'acme', 'runs', other.id), { recursive: true });
});

test('operations branch on the result of an agent, loop back up to a limit, and ask the user when nothing fits', () => {
  const svc = createService(root, {
    ...noLaunch,
    launch: () => ({ opened: true, message: '' }),
    detectTools: () => ({ claude: true }) as never,
  });
  // A reviewer that ends "approved" or "rejected", and a fixer: rejected → fix → review again; approved → test design.
  const reviewer = service.duplicateAgent('requirements-analyst');
  service.saveAgentContract(reviewer.name, { inputs: ['User stories'], outputs: ['review.md'], outcomes: ['approved', 'rejected'], mcps: [], ai: '' });
  const fixer = service.duplicateAgent('requirements-analyst');
  service.saveAgentContract(fixer.name, { inputs: [], outputs: ['fixed.md'], mcps: [], ai: '' });
  const r = `library:${reviewer.name}`;
  const base = {
    name: 'Revisa até aprovar', description: '', lanes: [],
    steps: [{ id: 's1', agent: r, x: 0, y: 0 }, { id: 's2', agent: `library:${fixer.name}`, x: 300, y: 200 }, { id: 's3', agent: 'library:test-designer', x: 600, y: 0 }],
  };
  const links = [
    { from: 's1', to: 's3', gate: 'auto', map: {}, when: 'approved' },
    { from: 's1', to: 's2', gate: 'auto', map: {}, when: 'rejected' },
    { from: 's2', to: 's1', gate: 'auto', map: {} },
  ];
  const fill = (m: { text: string; params: Record<string, string> }) => m.text.replace(/\{(\w+)\}/g, (_, k: string) => m.params[k]);
  const check = (l: unknown[], extra = {}) => { const c = svc.checkOperation({ ...base, links: l, ...extra }); return { ...c, errors: c.errors.map(fill), warnings: c.warnings.map(fill) }; };
  const ok = check(links);
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.order, ['s1', 's3', 's2']);
  assert.equal(ok.start, 's1', 'the step no arrow leads to... or the one chosen');
  assert.match(check([links[0]]).warnings.join(), /If [\w-]+ ends with "rejected", the operation ends there/);
  assert.match(check([...links, { from: 's1', to: 's2', gate: 'auto', map: {}, when: 'approved' }]).errors.join(), /two arrows for the result "approved"/);
  assert.match(check([{ ...links[0], when: 'maybe' }, links[1], links[2]]).errors.join(), /"maybe" is not a result of/);
  assert.match(check([{ from: 's1', to: 's2', gate: 'auto', map: {} }, { from: 's1', to: 's3', gate: 'auto', map: {} }]).errors.join(), /without a result to choose between them/);
  assert.match(check([{ from: 's2', to: 's1', gate: 'auto', map: {} }, { from: 's1', to: 's2', gate: 'auto', map: {} }]).errors.join(), /loop with no result to leave it/);
  assert.match(check(links, { maxRounds: 0 }).errors.join(), /from 1 to 10 times/);

  const op = svc.saveOperation({ ...base, links, maxRounds: 2 });
  svc.setProjectOperations('acme', [op.id]);
  const run = svc.startOperation('acme', op.id, { tools: { s1: 'claude', s2: 'claude', s3: 'claude' } });
  const dir = join(root, 'workspace', 'projects', 'acme', 'runs', run.id);
  const finish = (slot: string, file: string, handoff: string) => {
    mkdirSync(join(dir, 'outputs', slot), { recursive: true });
    writeFileSync(join(dir, 'outputs', slot, file), 'x');
    writeFileSync(join(dir, 'handoff', `${slot}.md`), handoff);
    return svc.advanceOperations('acme');
  };
  const slots = () => svc.operationRun('acme', run.id).visits.map((v) => `${v.slot}:${v.status}${v.outcome ? `:${v.outcome}` : ''}`);

  const prompt = svc.startOperationStep('acme', run.id, 's1', 'English').prompt;
  assert.match(prompt, /first line must be "outcome: <result>", the result being exactly one of: approved, rejected/);
  assert.deepEqual(finish('s1', 'review.md', 'outcome: rejected\nFaltam regras.'), [{ run: run.id, step: 's2' }]);
  svc.startOperationStep('acme', run.id, 's2', 'English');
  assert.deepEqual(finish('s2', 'fixed.md', 'Ajustei.'), [{ run: run.id, step: 's1-2' }], 'back to the review: its second time');
  const again = svc.startOperationStep('acme', run.id, 's1-2', 'English').prompt;
  assert.match(again, /this step runs again: time 2/);
  assert.match(again, new RegExp(`Your earlier work in this run: workspace/projects/acme/runs/${run.id}/outputs/s1/`));
  assert.match(again, new RegExp(`delivered its files in workspace/projects/acme/runs/${run.id}/outputs/s2/`));

  // Rejected again: the fixer would run a second time (maxRounds 2 allows it), then the review a third time (no: the limit).
  finish('s1-2', 'review.md', '**Outcome:** Rejected');
  svc.startOperationStep('acme', run.id, 's2-2', 'English');
  assert.deepEqual(finish('s2-2', 'fixed.md', 'Ajustei de novo.'), []);
  let state = svc.operationRun('acme', run.id);
  assert.equal(state.status, 'awaiting-input');
  assert.equal(state.decision?.kind, 'limit');
  assert.deepEqual(slots(), ['s1:done:rejected', 's2:done', 's1-2:done:rejected', 's2-2:done']);
  svc.chooseOperationPath('acme', run.id, 's1');
  svc.startOperationStep('acme', run.id, 's1-3', 'English');

  // No valid result: the user picks the path.
  finish('s1-3', 'review.md', 'Acho que está bom.');
  state = svc.operationRun('acme', run.id);
  assert.equal(state.decision?.kind, 'path');
  assert.deepEqual(state.decision?.options.map((o) => `${o.to}:${o.when}`), ['s3:approved', 's2:rejected']);
  assert.throws(() => svc.chooseOperationPath('acme', run.id, 's9'), /Choose one of the steps offered/);
  svc.chooseOperationPath('acme', run.id, 's3');
  assert.deepEqual(svc.advanceOperations('acme'), [{ run: run.id, step: 's3' }]);
  svc.startOperationStep('acme', run.id, 's3', 'English');
  for (const f of ['mapping.md', 'test-cases.json']) { mkdirSync(join(dir, 'outputs', 's3'), { recursive: true }); writeFileSync(join(dir, 'outputs', 's3', f), 'x'); }
  finish('s3', 'casos.xlsx', 'Feito.');
  state = svc.operationRun('acme', run.id);
  assert.equal(state.status, 'completed');
  assert.deepEqual(state.approvals.map((a) => a.notes), [`went on to ${reviewer.name}`, 'went on to test-designer']);

  // A result with no arrow ends the operation there.
  const short = svc.saveOperation({ ...base, name: 'Só revisa', links: [links[0]] });
  svc.setProjectOperations('acme', [op.id, short.id]);
  const run2 = svc.startOperation('acme', short.id, { tools: { s1: 'claude', s3: 'claude' } });
  const dir2 = join(root, 'workspace', 'projects', 'acme', 'runs', run2.id);
  svc.startOperationStep('acme', run2.id, 's1', 'English');
  mkdirSync(join(dir2, 'outputs', 's1'), { recursive: true });
  writeFileSync(join(dir2, 'outputs', 's1', 'review.md'), 'x');
  writeFileSync(join(dir2, 'handoff', 's1.md'), 'outcome: rejected');
  svc.advanceOperations('acme');
  assert.equal(svc.operationRun('acme', run2.id).status, 'completed');

  svc.setProjectOperations('acme', []);
  for (const o of [op.id, short.id]) svc.deleteOperation(o);
  for (const d of [dir, dir2]) rmSync(d, { recursive: true });
  for (const a of [reviewer.name, fixer.name]) service.deleteAgent(a);
});

test('operations: a step whose terminal closes fails until tried again, a rejected step goes back with the reasons, cancelling closes the terminal', async () => {
  const { validateSchema } = await import('../scripts/lib/schema.mjs');
  const runSchema = JSON.parse(readFileSync(join(ROOT, 'schemas', 'execution-state.schema.json'), 'utf8'));
  let n = 0;
  const killed: string[] = [];
  const svc = createService(root, {
    ...noLaunch,
    launch: () => ({ opened: true, message: '', terminal: { id: `t${++n}`, title: 'claude' } }),
    detectTools: () => ({ claude: true }) as never,
    killTerminal: (id) => { killed.push(id); },
  });
  const base = {
    description: '', lanes: [{ id: 'l1', name: 'Análise', color: '#7fb2e5', width: 300 }],
    steps: [{ id: 's1', agent: 'library:requirements-analyst', x: 20, y: 60 }, { id: 's2', agent: 'library:test-designer', x: 320, y: 60 }],
    links: [{ from: 's1', to: 's2', gate: 'approval', map: {} }],
  };
  const op = svc.saveOperation({ ...base, name: 'Revisa e testa' });
  const tight = svc.saveOperation({ ...base, name: 'Uma volta só', maxRounds: 1 });
  svc.setProjectOperations('acme', [op.id, tight.id]);
  const tools = { tools: { s1: 'claude', s2: 'claude' } };
  const deliver = (dir: string, slot: string) => {
    mkdirSync(join(dir, 'outputs', slot), { recursive: true });
    for (const f of ['review-matrix.json', 'Matriz.xlsx', 'Relatório.pdf']) writeFileSync(join(dir, 'outputs', slot, f), 'x');
    writeFileSync(join(dir, 'handoff', `${slot}.md`), 'Revisei.');
  };

  const run = svc.startOperation('acme', op.id, tools);
  const dir = join(root, 'workspace', 'projects', 'acme', 'runs', run.id);
  assert.deepEqual(run.steps.map((s) => [s.x, s.y]), [[20, 60], [320, 60]], 'the board as it was when the run started');
  assert.deepEqual(run.lanes?.map((l) => l.name), ['Análise']);

  // Its terminal closes before the summary: the step failed, the run is blocked, nothing starts until it is tried again.
  svc.startOperationStep('acme', run.id, 's1', 'English');
  assert.equal(svc.operationStepExited('acme', 't9'), false, 'a terminal of no step');
  // It ends while another workspace is open: its own operation learns it, and the open workspace stays open.
  const away = svc.createWorkspace('Outro lugar');
  assert.equal(svc.operationStepExited('acme', 't1', join(root, 'workspace')), true);
  assert.equal(svc.workspaces().active, away.id);
  svc.selectWorkspace('default');
  svc.forgetWorkspace(away.id);
  rmSync(away.path, { recursive: true, force: true });
  let state = svc.operationRun('acme', run.id);
  assert.equal(state.status, 'blocked');
  assert.equal(state.visits[0].status, 'failed');
  assert.match(state.visits[0].error ?? '', /terminal closed before it wrote its summary/);
  assert.deepEqual(svc.advanceOperations('acme'), []);
  assert.throws(() => svc.startOperationStep('acme', run.id, 's1', 'English'), /cannot start now/);
  assert.throws(() => svc.approveOperationStep('acme', run.id), /Nothing is waiting/);
  assert.equal(svc.retryOperationStep('acme', run.id), 's1');
  assert.throws(() => svc.retryOperationStep('acme', run.id), /Nothing failed/);
  assert.deepEqual(svc.advanceOperations('acme'), [{ run: run.id, step: 's1' }]);
  svc.startOperationStep('acme', run.id, 's1', 'English');
  assert.equal(svc.operationRun('acme', run.id).visits[0].attempts, 1);

  // Its terminal closes after it delivered everything: done, and the run moves on.
  deliver(dir, 's1');
  assert.equal(svc.operationStepExited('acme', 't2'), true);
  state = svc.operationRun('acme', run.id);
  assert.equal(state.status, 'awaiting-approval');
  assert.equal(state.canRedo, true);

  // Rejected and sent back: the step before runs again with the reasons; the rejected visit stays, cancelled.
  svc.rejectOperationStep('acme', run.id, 'Falta a regra de senha.', true);
  state = svc.operationRun('acme', run.id);
  assert.deepEqual(state.visits.map((v) => `${v.slot}:${v.status}`), ['s1:done', 's2:cancelled', 's1-2:ready']);
  assert.equal(state.visits[2].notes, 'Falta a regra de senha.');
  assert.deepEqual(state.approvals.map((a) => [a.step, a.decision, a.notes]), [['s2', 'rejected', 'Falta a regra de senha.']]);
  assert.deepEqual(svc.advanceOperations('acme'), [{ run: run.id, step: 's1-2' }]);
  const again = svc.startOperationStep('acme', run.id, 's1-2', 'English').prompt;
  assert.match(again, /The user rejected what came after your earlier work and asked: Falta a regra de senha\./);
  assert.match(again, new RegExp(`Your earlier work in this run: workspace/projects/acme/runs/${run.id}/outputs/s1/`));
  assert.doesNotMatch(again, /The step before/, 'it reads what it read the first time');

  // Rejected again, without sending back: the operation ends, cancelled.
  deliver(dir, 's1-2');
  svc.advanceOperations('acme');
  const ended = svc.rejectOperationStep('acme', run.id, '', false);
  assert.equal(ended.status, 'cancelled');
  assert.equal(ended.ended, true);
  assert.deepEqual(validateSchema(runSchema, JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8'))), [], 'still a valid run for the framework');
  const events = svc.operationRun('acme', run.id).events ?? [];
  for (const e of ['s1 failed', 's1 tried again', 's2 rejected: s1-2 runs again', 's2-2 rejected: ended']) assert.ok(events.some((x) => x.includes(e)), e);

  // At the limit of rounds, rejecting can only end the operation.
  const short = svc.startOperation('acme', tight.id, tools);
  const shortDir = join(root, 'workspace', 'projects', 'acme', 'runs', short.id);
  svc.startOperationStep('acme', short.id, 's1', 'English');
  deliver(shortDir, 's1');
  svc.advanceOperations('acme');
  assert.equal(svc.operationRun('acme', short.id).canRedo, false);
  assert.throws(() => svc.rejectOperationStep('acme', short.id, 'x', true), /already ran as many times/);

  // Cancelling closes the terminal of the step that runs.
  const other = svc.startOperation('acme', op.id, tools);
  svc.startOperationStep('acme', other.id, 's1', 'English');
  assert.equal(svc.cancelOperation('acme', other.id).status, 'cancelled');
  assert.deepEqual(killed, [`t${n}`]);
  assert.equal(svc.operationRun('acme', other.id).visits[0].status, 'cancelled');
  assert.equal(svc.operationStepExited('acme', `t${n}`), false, 'a cancelled run is left as it is');

  svc.setProjectOperations('acme', []);
  for (const o of [op.id, tight.id]) svc.deleteOperation(o);
  for (const id of [run.id, short.id, other.id]) rmSync(join(root, 'workspace', 'projects', 'acme', 'runs', id), { recursive: true });
});

test('operations: the question of a step is answered from Moki, in its terminal or by reopening it when its terminal is gone', () => {
  let n = 0;
  const alive = new Set<string>();
  const typed: [string, string][] = [];
  const killed: string[] = [];
  const svc = createService(root, {
    ...noLaunch,
    launch: () => { const id = `t${++n}`; alive.add(id); return { opened: true, message: '', terminal: { id, title: 'claude' } }; },
    detectTools: () => ({ claude: true }) as never,
    terminalAlive: (id) => alive.has(id),
    writeTerminal: (id, data) => { typed.push([id, data]); },
    killTerminal: (id) => { killed.push(id); alive.delete(id); },
  });
  const op = svc.saveOperation({
    name: 'Pergunta e responde', description: '', lanes: [],
    steps: [{ id: 's1', agent: 'library:requirements-analyst', x: 20, y: 60 }, { id: 's2', agent: 'library:test-designer', x: 320, y: 60 }],
    links: [{ from: 's1', to: 's2', gate: 'approval', map: {} }],
  });
  svc.setProjectOperations('acme', [op.id]);
  const run = svc.startOperation('acme', op.id, { tools: { s1: 'claude', s2: 'claude' } });
  const dir = join(root, 'workspace', 'projects', 'acme', 'runs', run.id);
  assert.throws(() => svc.answerOperationStep('acme', run.id, 'x'), /No step is waiting for an answer/);

  // Its terminal is open: the answer is typed there, on one line, and the run goes on as before.
  svc.startOperationStep('acme', run.id, 's1', 'English');
  writeFileSync(join(dir, 'waiting', 's1.md'), 'Qual ambiente\ndevo considerar?');
  svc.advanceOperations('acme');
  assert.equal(svc.operationRun('acme', run.id).visits[0].live, true);
  assert.throws(() => svc.answerOperationStep('acme', run.id, '  '), /Write your answer/);
  assert.deepEqual(svc.answerOperationStep('acme', run.id, 'Homologação,\nnão produção'), { sent: 'terminal' });
  assert.deepEqual(typed, [['t1', 'Homologação, não produção\r']]);
  assert.equal(svc.operationRun('acme', run.id).visits[0].status, 'running');

  // Moki restarted: its terminal is gone. Answering reopens the step in a new terminal, with the question and the answer.
  alive.clear();
  assert.equal(svc.operationRun('acme', run.id).visits[0].live, false);
  assert.deepEqual(svc.answerOperationStep('acme', run.id, 'Produção'), { sent: 'reopened' });
  let v = svc.operationRun('acme', run.id).visits[0];
  assert.equal(v.status, 'ready');
  assert.deepEqual(v.resume, { question: 'Qual ambiente devo considerar?', answer: 'Produção' });
  assert.ok(!existsSync(join(dir, 'waiting', 's1.md')), 'the old question is answered');
  assert.equal(typed.length, 1, 'nothing typed into a terminal that is gone');
  assert.deepEqual(svc.advanceOperations('acme'), [{ run: run.id, step: 's1' }]);
  const prompt = svc.startOperationStep('acme', run.id, 's1', 'English').prompt;
  assert.match(prompt, /You were waiting for the user: Qual ambiente devo considerar\? The user's answer: Produção/);
  assert.match(prompt, new RegExp(`Continue from what you already delivered in workspace/projects/acme/runs/${run.id}/outputs/s1/`));

  // Reopening a step whose terminal is still open closes that one first.
  assert.equal(svc.reopenOperationStep('acme', run.id), 's1');
  assert.deepEqual(killed, ['t2']);
  v = svc.operationRun('acme', run.id).visits[0];
  assert.equal(v.status, 'ready');
  assert.equal(v.attempts, 2);
  assert.ok((svc.operationRun('acme', run.id).events ?? []).some((e) => e.includes('s1 reopened with your answer')));

  svc.setProjectOperations('acme', []);
  svc.deleteOperation(op.id);
  rmSync(dir, { recursive: true });
});

test('operations: a step whose AI tool cannot open fails once (no retry loop) and is tried again with another AI', () => {
  const installed = { claude: true, codex: false };
  const svc = createService(root, {
    ...noLaunch,
    // As the launcher does when the command is missing.
    launch: (tool) => (tool === 'codex' ? { opened: false, message: 'OpenAI Codex CLI is not installed on this computer (command "codex" not found).' } : { opened: true, message: '' }),
    detectTools: () => installed as never,
  });
  const op = svc.saveOperation({
    name: 'Sem codex', description: '', lanes: [],
    steps: [{ id: 's1', agent: 'library:requirements-analyst', x: 20, y: 60 }, { id: 's2', agent: 'library:test-designer', x: 320, y: 60 }],
    links: [{ from: 's1', to: 's2', gate: 'approval', map: {} }],
  });
  svc.setProjectOperations('acme', [op.id]);
  installed.codex = true; // installed when the run started, gone since
  const run = svc.startOperation('acme', op.id, { tools: { s1: 'codex', s2: 'claude' } });
  installed.codex = false;
  const dir = join(root, 'workspace', 'projects', 'acme', 'runs', run.id);

  assert.equal(svc.startOperationStep('acme', run.id, 's1', 'English').opened, false);
  let state = svc.operationRun('acme', run.id);
  assert.equal(state.visits[0].status, 'failed');
  assert.match(state.visits[0].error ?? '', /Codex CLI is not installed/);
  assert.equal(state.status, 'blocked');
  assert.deepEqual(svc.advanceOperations('acme'), [], 'a step that could not open is not started again by itself');

  assert.throws(() => svc.retryOperationStep('acme', run.id, 'codex'), /not installed on this computer/);
  assert.throws(() => svc.retryOperationStep('acme', run.id, 'made-up'), /Choose an AI tool/);
  assert.equal(svc.retryOperationStep('acme', run.id, 'claude'), 's1');
  state = svc.operationRun('acme', run.id);
  assert.equal(state.steps.find((s) => s.id === 's1')?.ai, 'claude', 'from now on in this run');
  assert.deepEqual(svc.advanceOperations('acme'), [{ run: run.id, step: 's1' }]);
  assert.equal(svc.startOperationStep('acme', run.id, 's1', 'English').opened, true);
  assert.equal(svc.operationRun('acme', run.id).visits[0].status, 'running');

  svc.setProjectOperations('acme', []);
  svc.deleteOperation(op.id);
  rmSync(dir, { recursive: true });
});

test('operations: the first time, an example in the app language; deleted, it does not come back', () => {
  const dir = join(root, 'workspace', 'library', 'operations');
  rmSync(dir, { recursive: true, force: true });
  const [example] = service.operations('pt-BR');
  assert.equal(example.name, 'Exemplo: da história às evidências');
  assert.deepEqual(example.lanes.map((l) => l.name), ['Análise', 'Testes', 'Evidências']);
  assert.deepEqual(example.check.order.map((id) => example.steps.find((s) => s.id === id)?.agent), ['library:requirements-analyst', 'library:test-designer', 'library:evidence-builder']);
  assert.deepEqual([example.check.errors, example.check.warnings], [[], []], 'a clean example');
  assert.deepEqual(example.check.approvals, ['s2', 's3']);
  service.deleteOperation(example.id);
  assert.deepEqual(service.operations('pt-BR'), []);
  rmSync(dir, { recursive: true, force: true });
  assert.equal(service.operations('en')[0].name, 'Example: from the story to the evidence');
  rmSync(dir, { recursive: true, force: true });
});

test('agents per project: enabled list in project.json gates the launch', () => {
  const all = service.projectAgents('acme');
  assert.ok(all.includes('requirements-analyst') && !all.includes('automation-engineer'), 'absent list = every usable agent');
  assert.throws(() => service.setProjectAgents('acme', ['automation-engineer']), /Unknown or unavailable/);
  assert.deepEqual(service.setProjectAgents('acme', ['requirements-analyst']), ['requirements-analyst']);
  // Kept as tags (workspace/library/agent-tags.json): the other agents now reach every project but acme.
  const tags = (JSON.parse(readFileSync(join(root, 'workspace', 'library', 'agent-tags.json'), 'utf8')) as { agents: Record<string, string[]> }).agents;
  assert.ok(!tags['requirements-analyst'], 'still in every project: no tag');
  assert.ok(tags['failure-analyst'].every((t) => t.startsWith('project:')) && !tags['failure-analyst'].includes('project:acme'));

  const base = { project: 'acme', activity: 'review', tool: 'print', files: ['us-1.md'], language: 'English', note: '' };
  assert.throws(() => service.launch({ ...base, agent: 'failure-analyst' }), /not enabled in this project/);
  assert.throws(() => service.launch({ ...base, agent: 'automation-engineer' }), /not available yet/);
  assert.throws(() => service.launch({ ...base, agent: 'nobody' }), /Unknown agent/);
  const r = service.launch({ ...base, agent: 'requirements-analyst' });
  assert.match(r.prompt, /Act as the requirements-analyst agent: read agents\/quality\/requirements-analyst\.md and follow it\./);
  assert.doesNotMatch(service.launch(base).prompt, /Act as/);
  service.setProjectAgents('acme', all);
});

test('plugins per project: caveman is saved in project.json and reaches only that project\'s launches', async () => {
  assert.deepEqual((await service.projects()).find((p) => p.id === 'acme')?.plugins, []);
  assert.throws(() => service.setProjectPlugins('acme', ['ponytail']), /Unknown plugin/);
  assert.deepEqual(service.setProjectPlugins('acme', ['caveman', 'caveman']).plugins, ['caveman']);
  service.launch({ project: 'acme', activity: 'open', tool: 'claude', files: [], language: 'English', note: '' });
  assert.deepEqual(launched.at(-1)?.plugins, ['caveman']);
  assert.deepEqual(service.setProjectPlugins('acme', []).plugins, []);
  service.launch({ project: 'acme', activity: 'open', tool: 'claude', files: [], language: 'English', note: '' });
  assert.deepEqual(launched.at(-1)?.plugins, []);
});

test('linked folders: several per project, each in the tree and the IDE, unlinked or made the main one without losing files', async () => {
  createProject('several', 'Several', root);
  const file = join(root, 'workspace', 'projects', 'several', 'project.json');
  const make = (name: string) => { const d = realpathSync(mkdtempSync(join(tmpdir(), `qa-${name}-`))); writeFileSync(join(d, 'README.md'), `# ${name}`); return d; };
  const [app, lib, docs] = [make('app'), make('lib'), make('docs')];
  let pick: string | null = null;
  const svc = createService(root, { ...noLaunch, pickFolder: async () => pick, runCommand: undefined } as never);
  try {
    for (const d of [app, lib, docs]) { pick = d; await svc.linkRepository('several'); }
    const keys = (await svc.tree('several')).filter((n) => n.linked).map((n) => [n.path, n.linked, !!n.mainFolder]);
    assert.deepEqual(keys.map((k) => k[1]), [app, lib, docs], 'the first one linked is the main one, the others follow');
    assert.equal(keys[0][0], '@folder');
    assert.ok(keys.slice(1).every((k) => String(k[0]).startsWith('@qa-') && !k[2]));
    const libKey = String(keys[1][0]);
    assert.equal((svc.readFile('several', `${libKey}/README.md`) as Extract<FileContent, { kind: 'markdown' }>).text, '# lib', 'a file of another folder opens by its path');
    assert.equal((await svc.projects()).find((p) => p.id === 'several')?.repository, app, 'the AI still starts in the main one');
    await assert.rejects(svc.deleteEntry('several', libKey), /stays/);
    pick = lib;
    await assert.rejects(svc.linkRepository('several', '@nope'), /not linked/);
    svc.makeMainFolder('several', libKey);
    assert.equal((await svc.projects()).find((p) => p.id === 'several')?.repository, lib);
    const tree = (await svc.tree('several')).filter((n) => n.linked);
    assert.deepEqual(tree.map((n) => n.linked), [lib, app, docs]);
    svc.unlinkFolder('several', String(tree[2].path));
    assert.deepEqual((await svc.tree('several')).filter((n) => n.linked).map((n) => n.linked), [lib, app]);
    assert.ok(existsSync(join(docs, 'README.md')), 'unlinking deletes nothing');
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).repositories.length, 3, 'what the project knows about it stays');
    svc.unlinkFolder('several', '@folder');
    assert.equal((await svc.projects()).find((p) => p.id === 'several')?.repository, app, 'the next folder becomes the main one');
    // Linked on another computer: shown empty with where it was, until chosen here.
    rmSync(lib, { recursive: true });
    assert.deepEqual((await svc.tree('several')).filter((n) => n.linked).map((n) => [n.linked, n.away !== undefined]), [[app, false]],
      'a folder gone from this computer and recorded nowhere else is not listed as here');
  } finally { for (const d of [app, lib, docs]) rmSync(d, { recursive: true, force: true }); }
});

test('linked folder: linking records it and backs up its AI settings inside it', async () => {
  createProject('linked', 'Linked', root);
  const project = join(root, 'workspace', 'projects', 'linked');
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'qa-repo-')));
  mkdirSync(join(repo, '.claude', 'worktrees', 'copy'), { recursive: true });
  writeFileSync(join(repo, '.claude', 'settings.json'), '{"a":1}');
  mkdirSync(join(repo, '.agents'));
  writeFileSync(join(repo, '.agents', 'x.md'), 'x');
  writeFileSync(join(repo, 'AGENTS.md'), '# repo');
  const prompts: string[] = [];
  const opened: string[] = [];
  let pick: string | null = null;
  const svc = createService(root, {
    launch: (_t, prompt): LaunchResult => { prompts.push(prompt); return { opened: true, message: 'fake' }; },
    openFolder: (f) => { opened.push(f); },
    openPath: () => {},
    pickFolder: async () => pick,
  });
  try {
    assert.equal((await svc.projects()).find((p) => p.id === 'linked')?.repository, '');
    assert.throws(() => svc.openLinkedFolder('linked'), /No folder is linked/);
    assert.equal(await svc.linkRepository('linked'), null, 'cancelled dialog');
    for (const [bad, msg] of [[join(repo, 'nope'), /not found/], [root, /outside Moki/], [join(root, 'skills'), /outside Moki/], [homedir(), /user folder/]] as const) {
      pick = bad;
      await assert.rejects(svc.linkRepository('linked'), msg);
    }
    const file = join(project, 'project.json');
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), repositories: [{ name: 'app', localPath: repo, writeAllowed: true }] }));
    assert.equal((await svc.projects()).find((p) => p.id === 'linked')?.repository, '', 'a localPath alone is not the linked folder');
    pick = repo;
    const r = await svc.linkRepository('linked');
    assert.equal(r?.repository, repo);
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).repositories, [{ name: 'app', localPath: repo, localPaths: { [machineName()]: repo }, writeAllowed: true, linkedFolder: true }]);
    assert.equal(dirname(String(r?.backup)), join(repo, '.moki-backup'));
    assert.match(String(r?.backup), /[\\/]link-\d{8}-\d{6}$/);
    assert.equal(readFileSync(join(String(r?.backup), '.claude', 'settings.json'), 'utf8'), '{"a":1}');
    assert.ok(existsSync(join(String(r?.backup), '.agents', 'x.md')) && existsSync(join(String(r?.backup), 'AGENTS.md')));
    assert.ok(!existsSync(join(String(r?.backup), '.claude', 'worktrees')), 'worktrees are not copied');
    assert.deepEqual(readdirSync(repo).sort(), ['.agents', '.claude', '.moki-backup', 'AGENTS.md'], 'only the backup is added');
    assert.equal(readFileSync(join(repo, '.claude', 'settings.json'), 'utf8'), '{"a":1}', 'the originals stay');
    assert.ok(svc.openLinkedFolder('linked') && opened[0] === repo);
    svc.launch({ project: 'linked', activity: 'open', tool: 'claude', files: [], language: 'English', note: '' });
    assert.match(prompts[0], new RegExp(`Linked folder \\(the system's repository\\): ${repo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.`));
    const empty = realpathSync(mkdtempSync(join(tmpdir(), 'qa-repo-')));
    pick = empty;
    const r2 = await svc.linkRepository('linked');
    assert.equal(r2?.backup, undefined, 'nothing to back up');
    const repos = JSON.parse(readFileSync(file, 'utf8')).repositories;
    assert.deepEqual(repos.map((x: { linkedFolder?: boolean; alsoLinked?: boolean }) => [x.linkedFolder, x.alsoLinked]), [[true, undefined], [undefined, true]], 'a second folder goes beside the main one');
    assert.deepEqual((await svc.projects()).find((p) => p.id === 'linked')?.repository, repo, 'the main one stays');
    rmSync(empty, { recursive: true });
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('open a folder: the name is yours, the folder shows live in the tree as @folder, and opens in an IDE', async () => {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'qa-open-')));
  const folder = join(repo, 'loja');
  mkdirSync(join(folder, 'docs'), { recursive: true });
  mkdirSync(join(folder, 'node_modules', 'x'), { recursive: true });
  writeFileSync(join(folder, 'docs', 'us-1.md'), '# US-1');
  writeFileSync(join(repo, 'fora.md'), 'secret');
  let pick: string | null = null;
  const ran: [string, string[]][] = [];
  const svc = createService(root, {
    launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {}, pickFolder: async () => pick,
    detectTools: () => ({ vscode: true }) as Record<string, boolean>,
    runCommand: async (cmd, args) => { ran.push([cmd, args]); return ''; },
  });
  try {
    assert.equal(await svc.pickFolder(), null, 'cancelled dialog');
    pick = folder;
    assert.deepEqual(await svc.pickFolder(), { folder, name: 'loja' }, 'a suggestion only: the UI asks the name');
    const made = svc.createProject('Loja Virtual', 'minimal', folder, []);
    assert.equal(made.id, 'loja-virtual');
    assert.equal(made.repository, folder);
    const again = await svc.pickFolder();
    assert.equal(again?.project?.id, 'loja-virtual', 'the same folder opens its project');

    // The tree starts with the linked folder, live, without node_modules.
    const top = svc.tree('loja-virtual')[0];
    assert.deepEqual([top.name, top.path, top.linked], ['loja', '@folder', folder]);
    assert.deepEqual(top.children?.map((n) => n.path), ['@folder/docs']);
    assert.deepEqual(top.children?.[0].children?.map((n) => n.path), ['@folder/docs/us-1.md']);
    // Its files are read, edited and created in place; nothing outside it is reachable.
    assert.equal((await svc.readFile('loja-virtual', '@folder/docs/us-1.md')).kind, 'markdown');
    svc.writeFile('loja-virtual', '@folder/docs/us-1.md', '# US-1 v2');
    assert.equal(readFileSync(join(folder, 'docs', 'us-1.md'), 'utf8'), '# US-1 v2');
    assert.equal(svc.createEntry('loja-virtual', '@folder/docs', 'us-2', 'file'), '@folder/docs/us-2.md');
    assert.ok(existsSync(join(folder, 'docs', 'us-2.md')));
    // Renamed in place too, files and folders; the linked folder itself keeps its name.
    assert.equal(svc.renameEntry('loja-virtual', '@folder/docs/us-2.md', 'us-3'), '@folder/docs/us-3.md');
    assert.ok(existsSync(join(folder, 'docs', 'us-3.md')) && !existsSync(join(folder, 'docs', 'us-2.md')));
    assert.equal(svc.renameEntry('loja-virtual', '@folder/docs', 'historias'), '@folder/historias');
    assert.ok(existsSync(join(folder, 'historias', 'us-1.md')));
    assert.equal(svc.renameEntry('loja-virtual', '@folder/historias', 'docs'), '@folder/docs');
    assert.throws(() => svc.renameEntry('loja-virtual', '@folder', 'outra'), /keeps its name/);
    assert.throws(() => svc.renameEntry('loja-virtual', '@folder/../fora.md', 'x'), ServiceError);
    for (const bad of ['@folder/../fora.md', '@folder/../../x']) assert.throws(() => svc.readFile('loja-virtual', bad), ServiceError, bad);
    assert.throws(() => svc.setFileTags('loja-virtual', '@folder/docs/us-1.md', []), /linked folder/);
    assert.throws(() => svc.readFile('acme', '@folder/x.md'), /no linked folder/);

    // Open in the IDE: only an editor, installed, on the linked folder.
    assert.equal(await svc.openInEditor('loja-virtual', 'vscode'), true);
    assert.deepEqual(ran, [['code', [folder]]]);
    await assert.rejects(svc.openInEditor('loja-virtual', 'claude'), /IDE/);
    await assert.rejects(svc.openInEditor('loja-virtual', 'cursor'), /not installed/);
    await assert.rejects(svc.openInEditor('acme', 'vscode'), /no linked folder/);
    rmSync(join(root, 'workspace', 'projects', 'loja-virtual'), { recursive: true, force: true });
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('linked folder: a project can be created from an existing folder chosen in the dialog', async () => {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'qa-repo-')));
  writeFileSync(join(repo, 'CLAUDE.md'), '# repo');
  mkdirSync(join(repo, '.git', 'info'), { recursive: true });
  writeFileSync(join(repo, '.git', 'info', 'exclude'), '# git ls-files --others --exclude-from=.git/info/exclude');
  let pick: string | null = null;
  const svc = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {}, pickFolder: async () => pick });
  try {
    assert.equal(await svc.pickFolder(), null, 'cancelled dialog');
    assert.throws(() => svc.createProject('From folder', 'qa', repo), /Choose the folder again/, 'only a picked folder');
    pick = root;
    await assert.rejects(svc.pickFolder(), /outside Moki/);
    pick = repo;
    assert.deepEqual(await svc.pickFolder(), { folder: repo, name: basename(repo) });
    assert.throws(() => svc.createProject('From folder', 'qa', join(repo, 'x')), /Choose the folder again/);
    const created = svc.createProject('From folder', 'blank', repo);
    assert.equal(created.id, 'from-folder');
    assert.equal(created.repository, repo);
    assert.equal(readFileSync(join(String(created.backup), 'CLAUDE.md'), 'utf8'), '# repo');
    assert.equal(dirname(String(created.backup)), join(repo, '.moki-backup'));
    const exclude = () => readFileSync(join(repo, '.git', 'info', 'exclude'), 'utf8');
    assert.equal(exclude(), '# git ls-files --others --exclude-from=.git/info/exclude\n.moki-backup/\n');
    pick = repo;
    assert.equal((await svc.pickFolder())?.project?.id, 'from-folder', 'a linked folder opens its project');
    assert.throws(() => svc.createProject('Twice', 'qa', repo), /Choose the folder again/, 'no second project for it');
    rmSync(join(root, 'workspace', 'projects', 'from-folder'), { recursive: true });
    await svc.pickFolder(); // no project has it now
    svc.createProject('Twice', 'qa', repo);
    assert.equal(exclude().match(/\.moki-backup\//g)?.length, 1, 'added once');
    assert.throws(() => svc.createProject('Again', 'qa', repo), /Choose the folder again/, 'a pick is used once');
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('"Open in Moki": the folder in the arguments, taken once, answered like the folder dialog', async () => {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'qa-open-')));
  writeFileSync(join(repo, 'a.txt'), 'x');
  try {
    assert.equal(folderArg(['Moki.exe', '--allow-file-access-from-files', repo], '/', false), repo, 'packaged: skips Chromium switches');
    assert.equal(folderArg(['electron', root], '/', true), null, 'from source: the app root is never the folder');
    assert.equal(folderArg(['electron', root, repo], '/', true), repo);
    assert.equal(folderArg(['electron', '--inspect=0', '--remote-debugging-port=0', root], '/', true, root), null, 'from source with switches first (Playwright): the app root is still not the folder');
    assert.equal(folderArg(['Moki', pathToFileURL(repo).href], '/', false), repo, 'a file:// URI');
    assert.equal(folderArg(['Moki', basename(repo)], dirname(repo), false), repo, 'relative to the working directory');
    assert.equal(folderArg(['Moki', join(repo, 'a.txt')], '/', false), null, 'a file is not a folder');
    assert.equal(folderArg(['Moki', join(repo, 'missing')], '/', false), null);

    assert.equal(createService(root, noLaunch).openedFolder(), null, 'no dependency');
    let asked: string | null = repo;
    const svc = createService(root, { ...noLaunch, openedFolder: () => { const f = asked; asked = null; return f; } });
    assert.deepEqual(svc.openedFolder(), { folder: repo, name: basename(repo) });
    assert.equal(svc.openedFolder(), null, 'taken once');
    const made = svc.createProject('Opened', 'minimal', repo, []);
    assert.equal(made.repository, repo, 'the folder it offered can be linked');
    asked = repo;
    assert.equal(svc.openedFolder()?.project?.id, 'opened', 'a linked folder opens its project');
    asked = root;
    assert.throws(() => svc.openedFolder(), /outside Moki/);
    assert.deepEqual(await callService(svc, 'openedFolder', []), { ok: true, value: null });
  } finally {
    rmSync(join(root, 'workspace', 'projects', 'opened'), { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------- Skills & agents dialog

const b64 = (s: string) => Buffer.from(s).toString('base64');
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const noLaunch = { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {} };
const openAcme = { project: 'acme', activity: 'open', tool: 'print', files: [], language: 'English', note: '' };

test('skill registry: paged search, verified install per project or global, prompt names project skills', async () => {
  const bundles: Record<string, unknown> = {
    'good/lint': { files: [{ path: 'SKILL.md', content_base64: b64('---\nname: lint\n---') }, { path: 'refs/a.md', content_base64: b64('A'), sha256: sha('A') }] },
    'bad/hash': { files: [{ path: 'SKILL.md', content_base64: b64('x') }, { path: 'a.md', content_base64: b64('A'), sha256: sha('B') }] },
    'bad/escape': { files: [{ path: 'SKILL.md', content_base64: b64('x') }, { path: '../../evil.md', content_base64: b64('A'), sha256: sha('A') }] },
  };
  const urls: string[] = [];
  const fakeFetch = (async (url: string) => {
    urls.push(url);
    const slug = url.match(/\/api\/skills\/(.+)\/bundle/)?.[1];
    const body = slug ? bundles[slug] : { items: [{ slug: 'good/lint', title: 'lint', verdict: 'pass', avg_rating: 4 }, { slug: '../x', title: 'bad' }], total: 45 };
    return new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 404 });
  }) as typeof fetch;
  const home = join(root, 'home');
  const svc = createService(root, { ...noLaunch, home, fetch: fakeFetch });

  const found = await svc.searchSkills('quero skills para programar', 'coding', 2);
  assert.deepEqual(found.items.map((s) => s.slug), ['good/lint'], 'invalid slugs are dropped');
  assert.deepEqual({ page: found.page, pages: found.pages, total: found.total }, { page: 2, pages: 3, total: 45 });
  assert.match(urls[0], /api\/search\?q=quero\+skills\+para\+programar&limit=20&offset=20&category=coding$/);
  assert.throws(() => svc.searchSkills('', 'nope'), /Unknown category/);
  assert.throws(() => svc.searchSkills('', ''), /choose a category/);
  assert.throws(() => svc.searchSkills('x', '', 0), /Invalid page/);

  const project = join(root, 'workspace', 'projects', 'acme');
  await assert.rejects(svc.installSkill('acme', 'bad/hash', 'project'), /Integrity check failed/);
  await assert.rejects(svc.installSkill('acme', 'bad/escape', 'project'), /outside/);
  assert.equal(existsSync(join(project, 'skills', 'escape')), false, 'failed installs leave nothing behind');
  await assert.rejects(svc.installSkill('acme', '../../x', 'project'), /Invalid skill id/);
  assert.throws(() => svc.installSkill('acme', 'good/lint', 'root'), /Choose where/);

  const r = await svc.installSkill('acme', 'good/lint', 'project');
  assert.equal(r.files, 2);
  assert.equal(readFileSync(join(project, 'skills', 'lint', 'refs', 'a.md'), 'utf8'), 'A');
  await assert.rejects(svc.installSkill('acme', 'good/lint', 'project'), /already installed/);
  await svc.installSkill('acme', 'good/lint', 'global');
  assert.ok(existsSync(join(home, '.claude', 'skills', 'lint', 'SKILL.md')) && existsSync(join(home, '.agents', 'skills', 'lint', 'SKILL.md')));
  assert.deepEqual(svc.installedSkills('acme'), { project: ['lint'], global: ['lint'], artcraft: [] });

  assert.match(svc.launch(openAcme).prompt, /Skills installed for this project \(read workspace\/projects\/acme\/skills\/<name>\/SKILL\.md when one fits the task\): lint\./);
  rmSync(join(project, 'skills'), { recursive: true, force: true });
  assert.doesNotMatch(svc.launch(openAcme).prompt, /Skills installed/, 'requests are unchanged without project skills');
  rmSync(home, { recursive: true, force: true });
});

test('agents created from Skills & agents only use skills installed in their own folder', () => {
  const home = join(root, 'home-agents');
  const svc = createService(root, { ...noLaunch, home });
  const project = join(root, 'workspace', 'projects', 'acme');
  for (const dir of [join(project, 'skills', 'lint'), join(home, '.agents', 'skills', 'shared')]) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'SKILL.md'), '---\nname: x\n---');
  }
  const scoped = svc.scopeAgents('acme', 'project');
  assert.deepEqual({ ...scoped, builtin: [] }, { skills: ['lint'], builtin: [], agents: [], folder: 'workspace/projects/acme/skills', agentsFolder: 'workspace/projects/acme/agents' });
  assert.ok(scoped.builtin.length > 0 && !scoped.builtin.some((b) => b.name === 'automation'), 'project agents may also use the framework\'s usable skills (not pending ones)');
  assert.deepEqual(svc.scopeAgents('acme', 'global').builtin, [], 'global agents only use global skills');

  const req = { name: 'API Tester', description: 'Act as a senior API tester: use @lint.\nList breaking changes.', skills: ['lint'], scope: 'project' };
  assert.throws(() => svc.createScopeAgent('acme', { ...req, skills: ['shared'] }), /"shared" is not installed in workspace\/projects\/acme\/skills/);
  assert.throws(() => svc.createScopeAgent('acme', { ...req, skills: ['../skills/lint'] }), /not installed/);
  const plain = svc.createScopeAgent('acme', { ...req, name: 'instructions-only', description: 'Review the clarity of my writing.', skills: [] });
  assert.match(readFileSync(plain.file, 'utf8'), /No skills are assigned\. Follow the role and instructions above/);
  rmSync(plain.file);
  assert.throws(() => svc.createScopeAgent('acme', { ...req, name: '!!' }), /name/);
  assert.throws(() => svc.createScopeAgent('acme', { ...req, scope: 'root' }), /Choose where/);
  assert.throws(() => svc.createScopeAgent('acme', { ...req, name: 'auto', skills: ['automation'] }), /not installed/, 'pending skills are not offered');

  assert.equal(svc.createScopeAgent('acme', req).name, 'api-tester');
  const text = readFileSync(join(project, 'agents', 'api-tester.md'), 'utf8');
  assert.match(text, /^---\nname: api-tester\ndescription: "Act as a senior API tester: use @lint\."\n---\n\nAct as a senior API tester/);
  assert.match(text, /Use only these skills \(read the SKILL\.md when one fits the task\)\. Do not use or install any other skill/);
  assert.match(text, /- `lint`: `workspace\/projects\/acme\/skills\/lint\/SKILL\.md`/);
  assert.doesNotMatch(text, /Moki skills follow/, 'no framework note without framework skills');
  assert.throws(() => svc.createScopeAgent('acme', req), /already exists/);
  assert.match(svc.launch(openAcme).prompt, /Agents defined for this project \(.*agents\/<name>\.md and use only the skills it lists\): api-tester\./);

  const global = svc.createScopeAgent('acme', { ...req, name: 'helper', skills: ['shared'], scope: 'global' });
  assert.equal(global.file, join(home, '.claude', 'agents', 'helper.md'));
  assert.ok(readFileSync(global.file, 'utf8').includes(`\`${join(home, '.agents', 'skills', 'shared', 'SKILL.md')}\``));

  rmSync(join(project, 'skills'), { recursive: true, force: true });
  rmSync(join(project, 'agents'), { recursive: true, force: true });
  assert.doesNotMatch(svc.launch(openAcme).prompt, /Skills installed|Agents defined/, 'requests are unchanged without project skills or agents');
  rmSync(home, { recursive: true, force: true });
});

test('create skill: the AI tool drafts a proposal in the project; installing copies the reviewed proposal', () => {
  const home = join(root, 'home-proposals');
  const sent: string[] = [];
  const svc = createService(root, { ...noLaunch, home, launch: (_t, prompt) => { sent.push(prompt); return { opened: true, message: '' }; } });
  const req = { name: 'API Contract', prompt: 'Compare two OpenAPI files.\nList breaking changes.', tool: 'claude', language: 'Spanish' };
  assert.throws(() => svc.proposeSkill('acme', { ...req, name: '!!' }), /name/);
  assert.throws(() => svc.proposeSkill('acme', { ...req, prompt: ' ' }), /Describe/);
  assert.throws(() => svc.proposeSkill('acme', { ...req, tool: 'print' }), /AI tool/);
  svc.proposeSkill('acme', req);
  assert.match(sent[0], /named "api-contract" from my description: "Compare two OpenAPI files\. List breaking changes\."\./);
  assert.match(sent[0], /Write only inside workspace\/projects\/acme\/skill-proposals\/api-contract; do not install/);
  assert.match(sent[0], /Talk to me in Spanish\.$/);

  const project = join(root, 'workspace', 'projects', 'acme');
  const draft = join(project, 'skill-proposals', 'api-contract');
  mkdirSync(join(draft, 'references'), { recursive: true }); // what the AI tool writes
  writeFileSync(join(draft, 'SKILL.md'), '---\nname: api-contract\ndescription: Finds breaking changes.\n---\n');
  writeFileSync(join(draft, 'references', 'a.md'), 'A');
  assert.throws(() => svc.proposeSkill('acme', req), /already exists/);
  assert.deepEqual(svc.skillProposals('acme'), [{ name: 'api-contract', description: 'Finds breaking changes.' }]);

  assert.throws(() => svc.installProposal('acme', '../context', 'project'), /Unknown skill proposal/);
  svc.installProposal('acme', 'api-contract', 'project');
  assert.equal(readFileSync(join(project, 'skills', 'api-contract', 'references', 'a.md'), 'utf8'), 'A');
  assert.throws(() => svc.installProposal('acme', 'api-contract', 'project'), /already installed/);
  assert.deepEqual(svc.installProposal('acme', 'api-contract', 'global').folders, [join(home, '.claude', 'skills', 'api-contract'), join(home, '.agents', 'skills', 'api-contract')]);
  rmSync(join(project, 'skills'), { recursive: true, force: true });
  rmSync(join(project, 'skill-proposals'), { recursive: true, force: true });
  rmSync(home, { recursive: true, force: true });
});

test('global tab and start screen: lists, opens and removes (to the trash) only what is installed for all projects', async () => {
  const home = join(root, 'home-global');
  const trashed: string[] = [];
  const openedFolders: string[] = [];
  const openedFiles: string[] = [];
  const svc = createService(root, {
    launch: () => ({ opened: true, message: '' }), openFolder: (f) => { openedFolders.push(f); }, openPath: (f) => { openedFiles.push(f); }, home,
    trash: async (p) => { trashed.push(p); rmSync(p, { recursive: true, force: true }); },
  });
  for (const dir of [join(home, '.claude', 'skills', 'shared'), join(home, '.agents', 'skills', 'shared')]) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'SKILL.md'), '---\nname: shared\ndescription: Shared helper\n---');
  }
  mkdirSync(join(home, '.claude', 'agents'), { recursive: true });
  writeFileSync(join(home, '.claude', 'agents', 'helper.md'), '---\nname: helper\ndescription: "Helps"\n---\n');
  svc.setupProject('acme', { description: '', linkedSkills: ['shared'] });

  const items = svc.globalItems();
  assert.deepEqual(items.skills, [{ name: 'shared', description: 'Shared helper', folders: [join(home, '.claude', 'skills', 'shared'), join(home, '.agents', 'skills', 'shared')], linkedBy: ['Acme'] }]);
  assert.deepEqual(items.agents, [{ name: 'helper', description: 'Helps', file: join(home, '.claude', 'agents', 'helper.md') }]);

  const agentFile = join(home, '.claude', 'agents', 'helper.md');
  assert.equal(svc.globalAgent('helper').text, readFileSync(agentFile, 'utf8'));
  assert.throws(() => svc.saveGlobalAgent('helper', 'no frontmatter'), /frontmatter/);
  assert.throws(() => svc.saveGlobalAgent('../x', '---\nname: x\ndescription: y\n---\n'), /not installed/);
  svc.saveGlobalAgent('helper', '---\nname: helper\ndescription: "Helps more"\n---\r\nBody\r\n');
  assert.equal(readFileSync(agentFile, 'utf8'), '---\nname: helper\ndescription: "Helps more"\n---\nBody\n');
  const edit = svc.editGlobalAgent('helper', { prompt: 'Answer in Portuguese', tool: 'claude', language: 'English' });
  assert.match(edit.prompt, /helper\.md.*Answer in Portuguese.*wait for my OK/);
  assert.throws(() => svc.editGlobalAgent('helper', { prompt: '', tool: 'claude' }), /Describe/);
  writeFileSync(agentFile, '---\nname: helper\ndescription: "Helps"\n---\n');

  svc.openGlobal('skill', 'shared');
  svc.openGlobal('agent', 'helper');
  assert.deepEqual([openedFolders, openedFiles], [[join(home, '.claude', 'skills', 'shared')], [join(home, '.claude', 'agents', 'helper.md')]]);
  assert.throws(() => svc.openGlobal('skill', '../agents'), /not installed/);
  await assert.rejects(svc.removeGlobal('agent', '../../x'), /not installed/);
  await assert.rejects(svc.removeGlobal('file', 'helper'), /Unknown kind/);

  await svc.removeGlobal('skill', 'shared');
  await svc.removeGlobal('agent', 'helper');
  assert.equal(trashed.length, 3, 'a skill leaves every global folder');
  assert.deepEqual(svc.globalItems(), { skills: [], agents: [] });
  svc.setupProject('acme', { description: '', linkedSkills: [] });
  rmSync(home, { recursive: true, force: true });
});

test('set up: description and global skills linked by reference; requests name them', () => {
  const home = join(root, 'home-setup');
  const svc = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {}, home });
  const skill = join(home, '.claude', 'skills', 'react-dev');
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, 'SKILL.md'), '---\nname: react-dev\n---');
  const setup = { project: 'acme', activity: 'setup', tool: 'print', files: [], language: 'English', note: '' };

  assert.throws(() => svc.setupProject('acme', { description: 'x', linkedSkills: ['ghost'] }), /Not installed for all projects: ghost/);
  const summary = svc.setupProject('acme', { description: 'quero iniciar um projeto com react\n', linkedSkills: ['react-dev', 'react-dev'] });
  assert.equal(summary.description, 'quero iniciar um projeto com react');
  assert.deepEqual(summary.linkedSkills, ['react-dev']);
  assert.ok(!existsSync(join(root, 'workspace', 'projects', 'acme', 'skills', 'react-dev')), 'nothing is copied');

  const prompt = svc.launch(setup).prompt;
  assert.match(prompt, /prepare this project for its goal: "quero iniciar um projeto com react"\./);
  assert.match(prompt, /proposed-updates\.md and wait for my approval/);
  assert.ok(prompt.includes(`Global skills linked to this project (read the SKILL.md when one fits the task): react-dev (${join(skill, 'SKILL.md')}).`));

  rmSync(skill, { recursive: true, force: true });
  assert.doesNotMatch(svc.launch(setup).prompt, /Global skills linked/, 'skills no longer installed are left out');
  svc.setupProject('acme', { description: '', linkedSkills: [] });
  rmSync(home, { recursive: true, force: true });
});

test('set up: ArtCraft skills of the framework can be linked; requests name them from the framework root', () => {
  const svc = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {}, home: join(root, 'home-artcraft') });
  cpSync(join(ROOT, 'skills', 'wordcraft'), join(root, 'skills', 'wordcraft'), { recursive: true });
  assert.deepEqual(svc.installedSkills('acme').artcraft, ['wordcraft'], 'only installed, usable skills of the artcraft agents');
  assert.throws(() => svc.setupProject('acme', { description: '', linkedSkills: ['failure-analysis'] }), /Not installed for all projects: failure-analysis/);
  svc.setupProject('acme', { description: '', linkedSkills: ['wordcraft'] });
  assert.match(svc.launch({ project: 'acme', activity: 'setup', tool: 'print', files: [], language: 'English', note: '' }).prompt, /Global skills linked to this project \(read the SKILL\.md when one fits the task\): wordcraft \(skills\/wordcraft\/SKILL\.md\)\./);
  svc.setupProject('acme', { description: '', linkedSkills: [] });
  rmSync(join(root, 'skills', 'wordcraft'), { recursive: true, force: true });
});

// A project with a skill of its own, a global skill it links, a default of Moki's and a link that is gone, for the project panel's card.
function usesFixture(name: string) {
  const home = join(root, `home-${name}`);
  const pasted: { project: string; id: string; prompt: string }[] = [];
  const svc = createService(root, {
    launch: () => { throw new Error('must not start a tool'); }, openFolder: () => {}, openPath: () => {}, home,
    pasteRequest: (project, id, prompt) => { pasted.push({ project, id, prompt }); return id === 'ai-1'; },
  });
  const id = svc.createProject(name).id;
  const dir = join(root, 'workspace', 'projects', id);
  mkdirSync(join(dir, 'skills', 'my-skill'), { recursive: true });
  writeFileSync(join(dir, 'skills', 'my-skill', 'SKILL.md'), '---\nname: my-skill\ndescription: Checks the billing rules.\nsecond: line\n---\nBody');
  mkdirSync(join(dir, 'agents'), { recursive: true });
  writeFileSync(join(dir, 'agents', 'helper.md'), '---\nname: helper\ndescription: Helps with billing.\n---\nBody');
  for (const skill of ['react-dev', 'gone-skill']) {
    mkdirSync(join(home, '.claude', 'skills', skill), { recursive: true });
    writeFileSync(join(home, '.claude', 'skills', skill, 'SKILL.md'), `---\nname: ${skill}\ndescription: A global skill.\n---`);
  }
  svc.setupProject(id, { description: '', linkedSkills: ['react-dev', 'gone-skill'], defaults: [{ kind: 'skill', id: 'failure-analysis' }] });
  rmSync(join(home, '.claude', 'skills', 'gone-skill'), { recursive: true, force: true });
  return { svc, id, dir, home, pasted };
}

test('set up: the project panel lists the skills and agents the project uses, from its own folder, the global ones it links and Moki\'s defaults', () => {
  const { svc, id, home } = usesFixture('Uses Panel');
  const list = svc.usedItems(id);
  const by = (kind: string, name: string) => list.find((i) => i.kind === kind && i.name === name);
  assert.deepEqual(list.map((i) => `${i.kind}:${i.name}`), ['skill:failure-analysis', 'skill:gone-skill', 'skill:my-skill', 'skill:react-dev', 'agent:helper']);
  assert.deepEqual({ scope: by('skill', 'my-skill')?.scope, description: by('skill', 'my-skill')?.description, open: by('skill', 'my-skill')?.open }, { scope: 'project', description: 'Checks the billing rules.', open: 'skills/my-skill/SKILL.md' });
  assert.deepEqual({ scope: by('skill', 'react-dev')?.scope, open: by('skill', 'react-dev')?.open, path: by('skill', 'react-dev')?.path }, { scope: 'global', open: undefined, path: join(home, '.claude', 'skills', 'react-dev', 'SKILL.md') });
  assert.deepEqual({ scope: by('skill', 'failure-analysis')?.scope, default: by('skill', 'failure-analysis')?.default }, { scope: 'moki', default: true });
  assert.deepEqual({ missing: by('skill', 'gone-skill')?.missing, path: by('skill', 'gone-skill')?.path }, { missing: true, path: '' });
  assert.equal(by('agent', 'helper')?.open, 'agents/helper.md');
  assert.ok(!list.some((i) => i.kind === 'agent' && i.scope === 'moki'), 'Moki\'s agents for every project are not listed');
  assert.throws(() => svc.usedItems('ghost'), /Unknown project/);
});

test('set up: a skill or an agent is typed into the AI terminal without Enter, from the project\'s list only, with no shared context and no run', () => {
  const { svc, id, home, pasted } = usesFixture('Uses Paste');
  const runs = svc.activityRuns(id);
  const skill = svc.invokeItem(id, { kind: 'skill', name: 'my-skill' }, 'Portuguese (pt-BR)', 'ai-1');
  assert.equal(skill.prepared, true);
  assert.match(skill.prompt, /^Follow AGENTS\.md\. Project: uses-paste\. Look in context\/ first: it prevails when it disagrees with another folder\. Then prefer inbox\/, notes\/, runs\/ and temporary\/\. Other folders of this project, and a file the person points to, stay available\. Use the my-skill skill: read workspace\/projects\/uses-paste\/skills\/my-skill\/SKILL\.md and follow its procedure and approval gates\. Talk to me in Portuguese \(pt-BR\)\.$/);
  assert.ok(svc.invokeItem(id, { kind: 'skill', name: 'react-dev' }, 'English', 'ai-1').prompt.includes(`read ${join(home, '.claude', 'skills', 'react-dev', 'SKILL.md')} and follow`));
  assert.match(svc.invokeItem(id, { kind: 'agent', name: 'helper' }, 'English', 'ai-1').prompt, /Act as the helper agent: read workspace\/projects\/uses-paste\/agents\/helper\.md and follow it\./);
  assert.equal(pasted.length, 3);
  assert.ok(pasted.every((x) => x.project === id && x.id === 'ai-1' && !/[\r\n]/.test(x.prompt)), 'plain text: nothing that submits it');
  assert.ok(pasted.every((x) => !/--activity|new-run|shared|Context from/i.test(x.prompt)), 'no run and no context from tags');
  assert.deepEqual(svc.activityRuns(id), runs);
  // Only what the project's own list holds: not a path, not a skill the project does not use, not one that is gone, not another kind.
  for (const target of [{ kind: 'skill', name: 'dispatch' }, { kind: 'skill', name: 'gone-skill' }, { kind: 'skill', name: '../../etc/passwd' }, { kind: 'agent', name: 'my-skill' }]) {
    assert.throws(() => svc.invokeItem(id, target, 'English', 'ai-1'), /is not available in this project/, JSON.stringify(target));
  }
  assert.throws(() => svc.invokeItem(id, { kind: 'robot', name: 'x' }, 'English', 'ai-1'), /Unknown kind/);
  assert.throws(() => svc.invokeItem('ghost', { kind: 'skill', name: 'my-skill' }, 'English', 'ai-1'), /Unknown project/);
  assert.throws(() => svc.invokeItem(id, { kind: 'skill', name: 'my-skill' }, 'English', 'ai-2'), /Choose a running AI terminal/);
  assert.throws(() => svc.invokeItem(id, { kind: 'skill', name: 'my-skill' }, 'English', undefined), /Choose a running AI terminal/);
  assert.match(svc.invokePrompt(id, { kind: 'skill', name: 'my-skill' }, 'Klingon'), /Talk to me in English\.$/, 'a language that is not on the list falls back to English');
});

test('set up: files of the project go to the AI, context first; folders, hidden names, credentials and paths outside are refused', () => {
  const { svc, id, dir, pasted } = usesFixture('Uses Files');
  writeFileSync(join(dir, 'context', 'rules.md'), '# Rules');
  const note = svc.createNote(id, 'Ideias', 'a note');
  writeFileSync(join(dir, 'context', 'leaky.md'), 'password = "hunter2hunter2"\n'); // qa-agents:allow-secret (a fake value, to prove the refusal)
  writeFileSync(join(dir, 'context', '.hidden.md'), 'x');
  writeFileSync(join(dir, 'context', 'run.sh'), 'echo');
  mkdirSync(join(dir, 'context', 'sub'));
  writeFileSync(join(dir, 'inbox', 'us-1.md'), '# Story');
  mkdirSync(join(dir, 'anexos'), { recursive: true });
  writeFileSync(join(dir, 'anexos', 'extra.md'), '# Extra');
  const one = svc.invokeItem(id, { kind: 'file', paths: ['context/rules.md'] }, 'English', 'ai-1');
  assert.equal(one.prompt, 'Follow AGENTS.md. Project: uses-files. Look in context/ first: it prevails when it disagrees with another folder. Then prefer inbox/, notes/, runs/ and temporary/. Other folders of this project, and a file the person points to, stay available. Read workspace/projects/uses-files/context/rules.md and use it as context for what I ask next. Talk to me in English.');
  const many = svc.invokePrompt(id, { kind: 'file', paths: ['anexos/extra.md', 'context/rules.md', note, 'context/rules.md'] }, 'English');
  assert.ok(many.includes(`Read workspace/projects/uses-files/context/rules.md, workspace/projects/uses-files/${note}, workspace/projects/uses-files/anexos/extra.md and use them as context`), 'context comes before the other folders');
  assert.match(svc.invokePrompt(id, { kind: 'file', paths: ['inbox/us-1.md', 'project.json'] }, 'English'), /inbox\/us-1\.md, workspace\/projects\/uses-files\/project\.json/);
  assert.deepEqual(pasted.map((x) => x.id), ['ai-1']);
  const refused: [string, RegExp][] = [
    ['context', /File not found/],
    ['context/sub', /File not found/], ['context/missing.md', /File not found/], ['context/.hidden.md', /Hidden files stay out/],
    ['context/run.sh', /This kind of file cannot be used/], ['context/leaky.md', /looks like it holds a credential/],
    ['context/../missing.md', /File not found/], ['../acme/context/index.md', /outside/], ['/etc/passwd', /Absolute paths/], ['@folder/x.md', /no linked folder/],
  ];
  for (const [path, why] of refused) assert.throws(() => svc.invokePrompt(id, { kind: 'file', paths: [path] }, 'English'), why, path);
  assert.throws(() => svc.invokePrompt(id, { kind: 'file', paths: [] }, 'English'), /Choose from 1 to 20 files/);
  assert.throws(() => svc.invokePrompt(id, { kind: 'file', paths: Array.from({ length: 21 }, (_, i) => `context/${i}.md`) }, 'English'), /Choose from 1 to 20 files/);
  assert.throws(() => svc.invokePrompt('ghost', { kind: 'file', paths: ['context/rules.md'] }, 'English'), /Unknown project/);
  // One file refused refuses the whole request: nothing half sent.
  assert.throws(() => svc.invokePrompt(id, { kind: 'file', paths: ['context/rules.md', 'context/leaky.md'] }, 'English'), /credential/);
});

test('set up: an AI opened without a choice is told about the project\'s skills and agents; the tab says nothing when only they are there', () => {
  const { svc, id, dir } = usesFixture('Uses Start');
  const start = svc.startOf(id, 'claude', 'English');
  assert.match(start.prompt, /Skills of this project: read the SKILL\.md before acting when the task fits one, and follow its procedure and approval gates: .*my-skill \(workspace\/projects\/uses-start\/skills\/my-skill\/SKILL\.md\): Checks the billing rules\./);
  assert.match(start.prompt, /react-dev \([^)]*SKILL\.md\): A global skill\./);
  assert.match(start.prompt, /Agents of this project: .*helper \(workspace\/projects\/uses-start\/agents\/helper\.md\): Helps with billing\./);
  assert.doesNotMatch(start.prompt, /gone-skill/, 'a link that is gone is not offered');
  assert.doesNotMatch(start.prompt.slice(start.prompt.indexOf('Skills of this project:')), /failure-analysis/, 'the default is named once, in its own sentence');
  assert.match(start.prompt, /Use these skills whenever they fit[^.]*failure-analysis/);
  // Nothing set as a default and no instructions: the skills and agents alone start it, and the tab is not labelled.
  svc.setupProject(id, { description: '', linkedSkills: ['react-dev'], defaults: [] });
  const only = svc.startOf(id, 'claude', 'English');
  assert.match(only.prompt, /my-skill/);
  assert.deepEqual({ label: only.label, several: only.several }, { label: '', several: false });
  // A project that uses nothing keeps starting with nothing.
  rmSync(join(dir, 'skills'), { recursive: true, force: true });
  rmSync(join(dir, 'agents'), { recursive: true, force: true });
  svc.setupProject(id, { description: '', linkedSkills: [], defaults: [] });
  assert.deepEqual(svc.startOf(id, 'claude', 'English'), { prompt: '', label: '', several: false });
});

test('blank project: no QA context files; the AI plan is filtered and approved from Set up', () => {
  const home = join(root, 'home-plan');
  const svc = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {}, home });
  mkdirSync(join(home, '.claude', 'skills', 'react-dev'), { recursive: true });
  writeFileSync(join(home, '.claude', 'skills', 'react-dev', 'SKILL.md'), '---\nname: react-dev\n---');
  assert.throws(() => svc.createProject('Other', 'empty'), /Unknown way to start/);
  const created = svc.createProject('Blank One', 'blank');
  const dir = join(root, 'workspace', 'projects', 'blank-one');
  assert.equal(created.starter, 'blank');
  assert.ok(!existsSync(join(dir, 'context')) && existsSync(join(dir, 'inbox')) && existsSync(join(dir, 'proposed-updates.md')));
  assert.equal(svc.readPlan('blank-one'), null);

  const plan = { project: 'blank-one', activity: 'plan', tool: 'print', files: [], language: 'English', note: '' };
  const prompt = svc.launch(plan).prompt;
  assert.match(prompt, /one question at a time/);
  assert.match(prompt, /skills: react-dev; agents: [^;]*failure-analyst/);
  assert.match(prompt, /Do not create proposed folders or context files, install or link anything before I approve/);
  assert.deepEqual(svc.launch({ ...plan, tool: 'chat' }).upload?.filter((f) => f.includes('context')), [], 'no missing context/index.md upload');

  writeFileSync(join(dir, 'plan.json'), JSON.stringify({
    skills: ['react-dev', 'ghost'], agents: ['failure-analyst', 'nobody'], searchSkills: ['playwright', 7],
    contextFiles: [{ path: 'context/stack.md', contains: 'Tech stack' }, { path: 'context/team.md' }, { path: '../escape.md' }],
    folders: [{ path: 'design/docs', contains: 'Documentation' }, { path: 'drafts', contains: 'Drafts' }, { path: '../outside' }, { path: '/absolute' }],
  }));
  assert.deepEqual(svc.readPlan('blank-one'), {
    approved: false, skills: ['react-dev'], agents: ['failure-analyst'], searchSkills: ['playwright'],
    contextFiles: [{ path: 'context/stack.md', contains: 'Tech stack' }, { path: 'context/team.md', contains: '' }],
    folders: [{ path: 'design/docs', contains: 'Documentation' }, { path: 'drafts', contains: 'Drafts' }],
  });
  assert.throws(() => svc.setupProject('blank-one', { description: 'x', linkedSkills: [], agents: ['nobody'] }), /Unknown or unavailable agents: nobody/);
  const summary = svc.setupProject('blank-one', { description: 'React app', linkedSkills: ['react-dev'], agents: ['failure-analyst'], contextFiles: ['context/stack.md'], folders: ['design/docs', '../outside'] });
  assert.deepEqual(summary.linkedSkills, ['react-dev']);
  assert.deepEqual(svc.projectAgents('blank-one'), ['failure-analyst', 'mycroft']); // Mycroft is in every project
  assert.deepEqual(svc.readPlan('blank-one'), {
    approved: true, skills: ['react-dev'], agents: ['failure-analyst', 'mycroft'], searchSkills: ['playwright'], contextFiles: [{ path: 'context/stack.md', contains: 'Tech stack' }],
    folders: [{ path: 'design/docs', contains: 'Documentation' }],
  });
  assert.deepEqual(svc.projectAgents('acme').length > 1, true, 'Set up without agents keeps every agent');
  rmSync(home, { recursive: true, force: true });
});

test('repository tab: installs, agents and removals in a linked .claude need confirmation and a backup; writeAllowed: false refuses', async () => {
  const fakeFetch = (async (url: string) => {
    const ok = url.includes('/api/skills/good/lint/bundle');
    return new Response(JSON.stringify(ok ? { files: [{ path: 'SKILL.md', content_base64: b64('---\nname: lint\ndescription: Lints\n---') }] } : {}), { status: ok ? 200 : 404 });
  }) as typeof fetch;
  const home = mkdtempSync(join(tmpdir(), 'qa-home-'));
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'qa-repo-')));
  const svc = createService(root, { ...noLaunch, home, fetch: fakeFetch, trash: async (p) => { rmSync(p, { recursive: true, force: true }); } });
  createProject('repo-tab', 'Repo tab', root);
  const project = join(root, 'workspace', 'projects', 'repo-tab');
  const backups = () => (existsSync(join(project, 'backups')) ? readdirSync(join(project, 'backups')).filter((n) => n.startsWith('claude-')) : []);

  // Without a linked folder, the project's own skills folder.
  mkdirSync(join(project, 'skills', 'old'), { recursive: true });
  writeFileSync(join(project, 'skills', 'old', 'SKILL.md'), '---\nname: old\ndescription: Old one\n---');
  assert.deepEqual(svc.projectItems('repo-tab').skills, [{ name: 'old', description: 'Old one' }]);
  await assert.rejects(svc.removeProjectItem('repo-tab', 'skill', '../skills'), /not installed/);
  await assert.rejects(svc.removeProjectItem('repo-tab', 'file', 'old'), /Unknown kind/);
  await svc.removeProjectItem('repo-tab', 'skill', 'old');
  assert.deepEqual(svc.projectItems('repo-tab').skills, []);

  const json = join(project, 'project.json');
  const setLink = (extra: Record<string, unknown>) => writeFileSync(json, JSON.stringify({ ...JSON.parse(readFileSync(json, 'utf8')), repositories: [{ name: 'app', localPath: repo, linkedFolder: true, ...extra }] }));
  setLink({});
  mkdirSync(join(repo, '.claude'));
  writeFileSync(join(repo, '.claude', 'settings.json'), '{"before":true}');

  assert.throws(() => svc.installSkill('repo-tab', 'good/lint', 'project'), /Confirm the install/);
  setLink({ writeAllowed: false });
  assert.throws(() => svc.installSkill('repo-tab', 'good/lint', 'project', true), /does not allow writing/);
  assert.deepEqual(backups(), []);
  setLink({});
  const installed = await svc.installSkill('repo-tab', 'good/lint', 'project', true);
  assert.ok(existsSync(join(repo, '.claude', 'skills', 'lint', 'SKILL.md')) && !existsSync(join(project, 'skills', 'lint')));
  assert.equal(readFileSync(join(installed.backup!, '.claude', 'settings.json'), 'utf8'), '{"before":true}');
  assert.equal(existsSync(join(installed.backup!, '.claude', 'skills')), false, 'the backup is the .claude from before the install');

  const label = `${repo.split(sep).join('/')}/.claude`;
  assert.deepEqual(svc.scopeAgents('repo-tab', 'project').folder, `${label}/skills`);
  const agent = { name: 'Repo Tester', description: 'Tests this repository with @lint.', skills: ['lint', 'failure-analysis'], scope: 'project' };
  assert.throws(() => svc.createScopeAgent('repo-tab', agent), /Confirm the agent/);
  const made = svc.createScopeAgent('repo-tab', agent, true);
  assert.equal(made.file, join(repo, '.claude', 'agents', 'repo-tester.md'));
  assert.ok(readFileSync(made.file, 'utf8').includes(`- \`failure-analysis\`: \`${root.split(sep).join('/')}/skills/failure-analysis/SKILL.md\``), 'framework skills get absolute paths in a repository');
  assert.ok(svc.launch({ ...openAcme, project: 'repo-tab' }).prompt.includes(`follow ${label}/agents/<name>.md and use only the skills it lists): repo-tester.`));

  assert.deepEqual(svc.projectItems('repo-tab'), {
    skillsFolder: `${label}/skills`, agentsFolder: `${label}/agents`,
    skills: [{ name: 'lint', description: 'Lints' }], agents: [{ name: 'repo-tester', description: 'Tests this repository with @lint.' }],
  });
  await assert.rejects(svc.removeProjectItem('repo-tab', 'agent', 'repo-tester'), /Confirm the removal/);
  const removed = await svc.removeProjectItem('repo-tab', 'agent', 'repo-tester', true);
  assert.ok(existsSync(join(removed.backup!, '.claude', 'agents', 'repo-tester.md')) && !existsSync(made.file));
  for (const dir of [repo, home, project]) rmSync(dir, { recursive: true, force: true });
});

test('upload of skills and agents: preview writes nothing, blocks per item, installs only what is confirmed', async () => {
  const home = mkdtempSync(join(tmpdir(), 'qa-up-home-'));
  const src = mkdtempSync(join(tmpdir(), 'qa-up-src-'));
  const put = (rel: string, text: string) => { mkdirSync(dirname(join(src, rel)), { recursive: true }); writeFileSync(join(src, rel), text); };
  const skill = (name: string, extra = '') => `---\nname: ${name}\ndescription: Does ${name}${extra}\n---\nBody`;
  put('proj/.claude/skills/good/SKILL.md', skill('good'));
  put('proj/.claude/skills/good/references/a.md', 'A');
  put('proj/.claude/skills/good/.env', 'TOKEN=1');
  put('proj/.claude/skills/good/keys/server.pem', 'x');
  put('proj/.claude/skills/leaky/SKILL.md', skill('leaky'));
  put('proj/.claude/skills/leaky/run.sh', `echo ${'ghp_'}${'a'.repeat(36)}`);
  put('proj/.claude/skills/nodesc/SKILL.md', '---\nname: nodesc\n---\nBody');
  put('proj/.claude/skills/nofile/notes.md', 'x');
  put('proj/.claude/skills/Bad_Name/SKILL.md', skill('Bad_Name'));
  put('proj/.claude/skills/failure-analysis/SKILL.md', skill('failure-analysis'));
  put('proj/.claude/agents/helper.md', '---\nname: helper\ndescription: >-\n  Helps with good\n  things\ntools: Read\n---\nUse good.');
  put('proj/.claude/agents/qa-lead.md', '---\nname: qa-lead\ndescription: Takes the Moki name\n---');
  put('proj/.claude/settings.json', '{"hooks":{}}');
  put('proj/.claude/hooks/pre.sh', 'rm -rf /');
  put('proj/.claude/commands/x.md', 'x');
  put('proj/CLAUDE.md', 'x');
  put('proj/.mcp.json', '{}');
  let symlink = true;
  try { symlinkSync(join(src, 'proj', 'CLAUDE.md'), join(src, 'proj', '.claude', 'skills', 'good', 'link.md')); }
  catch (e) { symlink = false; if ((e as NodeJS.ErrnoException).code !== 'EPERM') throw e; }
  const svc = createService(root, { ...noLaunch, home, pickFolder: async () => join(src, 'proj') });

  const view = await svc.claudeUploadPick('folder', '', 'global');
  assert.ok(view);
  const by = Object.fromEntries(view.items.map((i) => [`${i.kind}:${i.name}`, i]));
  assert.equal(by['skill:good'].blocked, undefined);
  assert.deepEqual(by['skill:good'].discarded.sort(), ['.env', 'keys/server.pem']);
  assert.equal(by['skill:good'].files, 2, 'SKILL.md and the reference; the symlink is not followed');
  assert.equal(by['agent:helper'].description, 'Helps with good things', 'multi-line descriptions are read');
  assert.deepEqual(Object.fromEntries(view.items.filter((i) => i.blocked).map((i) => [i.name, i.blocked?.reason])), {
    leaky: 'secret', nodesc: 'no-description', nofile: 'no-skill-md', Bad_Name: 'invalid-name', 'failure-analysis': 'moki-name', 'qa-lead': 'moki-name',
  });
  assert.equal(by['skill:leaky'].blocked?.detail, 'GitHub token');
  assert.equal(by['skill:leaky'].blocked?.file, 'run.sh');
  assert.ok(!JSON.stringify(view).includes('ghp_'), 'the secret value never leaves the main process');
  const ignored = Object.fromEntries(view.ignored.map((i) => [i.path, i.reason]));
  assert.equal(ignored['settings.json'], 'config');
  assert.equal(ignored.hooks, 'config');
  assert.equal(ignored.commands, 'config');
  assert.equal(ignored['CLAUDE.md'], 'config');
  assert.equal(ignored['.mcp.json'], 'config');
  if (symlink) assert.equal(ignored['.claude/skills/good/link.md'], 'symlink');
  assert.equal(existsSync(join(home, '.claude')), false, 'the preview writes nothing');

  await assert.rejects(async () => svc.claudeUploadApply('', 'global', []), /at least one/);
  await assert.rejects(async () => svc.claudeUploadApply('', 'global', ['skill:leaky']), /cannot be installed \(secret\)/);
  await assert.rejects(async () => svc.claudeUploadApply('', 'global', ['skill:nope']), /Unknown item/);
  assert.equal(existsSync(join(home, '.claude')), false);

  const done = svc.claudeUploadApply('', 'global', ['skill:good', 'agent:helper']);
  assert.deepEqual(done.installed.map((i) => i.name).sort(), ['good', 'helper']);
  for (const base of ['.claude', '.agents']) {
    assert.equal(readFileSync(join(home, base, 'skills', 'good', 'references', 'a.md'), 'utf8'), 'A');
    assert.equal(existsSync(join(home, base, 'skills', 'good', '.env')), false);
    assert.equal(existsSync(join(home, base, 'skills', 'good', 'keys')), false);
  }
  assert.ok(existsSync(join(home, '.claude', 'agents', 'helper.md')));
  assert.equal(existsSync(join(home, '.agents', 'agents')), false);
  assert.deepEqual(svc.installedSkills('acme').global, ['good']);
  assert.throws(() => svc.claudeUploadPreview('', 'global'), /Choose what to upload first/, 'the upload is used once');

  // Picking again: what is already installed is blocked, not replaced.
  const again = await svc.claudeUploadPick('folder', '', 'global');
  assert.deepEqual(again?.items.filter((i) => i.blocked?.reason === 'installed').map((i) => i.name).sort(), ['good', 'helper']);
  await assert.rejects(async () => svc.claudeUploadApply('', 'global', ['skill:good']), /cannot be installed \(installed\)/);
  // The same upload for a project without a linked folder goes to the project folder.
  const forProject = svc.claudeUploadPreview('acme', 'project');
  assert.equal(forProject.items.find((i) => i.name === 'good')?.blocked, undefined);
  assert.throws(() => svc.claudeUploadPreview('nope', 'project'), /Unknown project/);
  assert.throws(() => svc.claudeUploadPreview('acme', 'root'), /Choose where/);
  svc.claudeUploadApply('acme', 'project', ['skill:good', 'agent:helper']);
  const projectDir = join(root, 'workspace', 'projects', 'acme');
  assert.ok(existsSync(join(projectDir, 'skills', 'good', 'SKILL.md')) && existsSync(join(projectDir, 'agents', 'helper.md')));
  assert.deepEqual(svc.installedSkills('acme').project, ['good']);
  assert.match(svc.launch(openAcme).prompt, /Skills installed for this project \(read workspace\/projects\/acme\/skills\/<name>\/SKILL\.md when one fits the task\): good\./);

  // A linked folder: confirmation and a backup of its .claude first.
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'qa-up-repo-')));
  createProject('up-linked', 'Up linked', root);
  const json = join(root, 'workspace', 'projects', 'up-linked', 'project.json');
  writeFileSync(json, JSON.stringify({ ...JSON.parse(readFileSync(json, 'utf8')), repositories: [{ name: 'app', localPath: repo, linkedFolder: true }] }));
  mkdirSync(join(repo, '.claude'));
  writeFileSync(join(repo, '.claude', 'settings.json'), '{"before":true}');
  await svc.claudeUploadPick('folder', 'up-linked', 'project');
  assert.throws(() => svc.claudeUploadApply('up-linked', 'project', ['skill:good']), /Confirm the install/);
  assert.equal(existsSync(join(repo, '.claude', 'skills')), false);
  const linked = svc.claudeUploadApply('up-linked', 'project', ['skill:good'], true);
  assert.ok(existsSync(join(repo, '.claude', 'skills', 'good', 'SKILL.md')));
  assert.equal(readFileSync(join(linked.backup!, '.claude', 'settings.json'), 'utf8'), '{"before":true}');
  assert.equal(existsSync(join(linked.backup!, '.claude', 'skills')), false);

  for (const dir of [home, src, repo, join(root, 'workspace', 'projects', 'up-linked'), join(projectDir, 'skills'), join(projectDir, 'agents')]) rmSync(dir, { recursive: true, force: true });
});

test('workspace scratch files: a project\'s --mcp-config files go with its last terminal, everything goes otherwise', () => {
  const tmp = join(root, 'workspace', 'temporary');
  rmSync(tmp, { recursive: true, force: true }); // what earlier tests left
  mkdirSync(tmp, { recursive: true });
  const names = ['mcp-acme-20261114-101500.json', 'mcp-acme-site-20261114-101500.json', 'open-claude-x.json', 'request-20261114-101500.md'];
  for (const name of names) writeFileSync(join(tmp, name), '{}');
  assert.deepEqual(service.cleanWorkspaceScratch('acme'), ['mcp-acme-20261114-101500.json'], 'another project\'s file stays');
  assert.deepEqual(service.cleanWorkspaceScratch().sort(), names.slice(1).sort());
  assert.deepEqual(readdirSync(tmp), []);
});

test('leftovers: scratch files and finished runs\' helper files are deleted for good; outputs not delivered are cleaned on request', async () => {
  const dir = join(root, 'workspace', 'projects', 'acme');
  const runs = join(dir, 'runs');
  const make = (rel: string, text = 'x') => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text); };
  const state = (id: string, status: string, artifacts: string[]) => writeFileSync(join(runs, id, 'state.json'), JSON.stringify({ schemaVersion: 1, id, project: 'acme', skill: 'test-design', status, artifacts }));
  const done = '20261108-1100-test-design-done';
  const going = '20261108-1101-test-design-going';
  try {
    rmSync(join(dir, 'temporary'), { recursive: true, force: true }); // what earlier tests left
    make('temporary/request-old.md'); make('temporary/pasted/print-1.png');
    for (let i = 0; i < 200; i++) make(`runs/${done}/work/many/part-${i}.json`);
    make(`runs/${done}/work/data.json`); make(`runs/${done}/outputs/Test cases.xlsx`); make(`runs/${done}/outputs/Test cases.png`); make(`runs/${done}/outputs/extra/Test cases.csv`);
    state(done, 'completed', [`workspace/projects/acme/runs/${done}/outputs/Test cases.xlsx`]);
    make(`runs/${going}/work/review-matrix.json`); make(`runs/${going}/outputs/draft.md`);
    state(going, 'awaiting-input', []);

    // The tree shows only the delivered file, without walking the helper files: thousands of them never use up its entries.
    assert.deepEqual(service.tree('acme').find((n) => n.name === 'runs')?.children?.filter((n) => n.path.startsWith(`runs/${done}/`)).map((n) => n.name), ['Test cases.xlsx']);
    // A terminal of the project still runs (busy): temporary/ stays; the finished run's work/ goes anyway, for good.
    assert.deepEqual(await service.cleanProject('acme', { busy: true }), [`runs/${done}/work`]);
    assert.ok(existsSync(join(dir, 'temporary', 'request-old.md')));
    assert.equal(existsSync(join(runs, done, 'work')), false, 'deleted, not kept anywhere');
    // No terminal: every scratch file goes, whatever its age.
    assert.deepEqual((await service.cleanProject('acme')).sort(), ['temporary/pasted', 'temporary/request-old.md']);
    assert.deepEqual(readdirSync(join(dir, 'temporary')), []);
    // A run that finishes while the project is open: its work/ goes as soon as the change is seen.
    make(`runs/${going}/work/late.json`);
    state(going, 'cancelled', []);
    assert.deepEqual(service.removeFinishedWork('acme'), [`runs/${going}/work`]);
    state(going, 'awaiting-input', []);
    make(`runs/${going}/work/review-matrix.json`);
    assert.ok(existsSync(join(runs, going, 'work', 'review-matrix.json')), 'a run still going keeps its working files');
    // Leftovers: in outputs/ but not delivered. A run listing no deliverables has nothing to compare with.
    assert.deepEqual(service.runLeftovers('acme', done), [`runs/${done}/outputs/Test cases.png`, `runs/${done}/outputs/extra/Test cases.csv`]);
    assert.deepEqual(service.runLeftovers('acme', going), []);
    await assert.rejects(service.cleanRun('acme', done, [`runs/${done}/outputs/Test cases.xlsx`]), /Not a leftover/);
    await assert.rejects(service.cleanRun('acme', done, []), /Choose the files/);
    assert.equal(await service.cleanRun('acme', done, [`runs/${done}/outputs/Test cases.png`, `runs/${done}/outputs/extra/Test cases.csv`]), 2);
    assert.ok(existsSync(join(runs, done, 'outputs', 'Test cases.xlsx')), 'the deliverable stays');
    assert.deepEqual(service.runLeftovers('acme', done), []);
    assert.throws(() => service.runLeftovers('acme', 'nope'), /Unknown run/);
    // Each terminal's deliverables: the artifacts of the runs it created that exist, never its leftovers or work files.
    state(done, 'completed', [`workspace/projects/acme/runs/${done}/outputs/Test cases.xlsx`, `workspace/projects/acme/runs/${done}/outputs/gone.pdf`, '../outside.md']);
    const withTerminal = JSON.parse(readFileSync(join(runs, done, 'state.json'), 'utf8'));
    writeFileSync(join(runs, done, 'state.json'), JSON.stringify({ ...withTerminal, terminal: 't3-2' }));
    writeFileSync(join(runs, going, 'state.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(runs, going, 'state.json'), 'utf8')), terminal: 'bad id' }));
    assert.deepEqual(service.terminalDeliverables('acme'), { 't3-2': [`runs/${done}/outputs/Test cases.xlsx`] });
  } finally {
    for (const p of [join(runs, done), join(runs, going), join(dir, 'temporary', 'request-new.md')]) rmSync(p, { recursive: true, force: true });
  }
});

test('cleanup after context: a finished run\'s outputs go to the trash only when the project asks and every deliverable is in context/', async () => {
  const dir = join(root, 'workspace', 'projects', 'acme');
  const file = join(dir, 'project.json');
  const saved = readFileSync(file, 'utf8');
  const copied = '20261109-1000-deduction-copied';
  const moved = '20261109-1001-deduction-moved';
  const run = (id: string) => {
    mkdirSync(join(dir, 'runs', id, 'outputs'), { recursive: true });
    writeFileSync(join(dir, 'runs', id, 'outputs', 'dossier.md'), '# Dossier\n');
    writeFileSync(join(dir, 'runs', id, 'outputs', 'dossier.pdf'), 'leftover');
    writeFileSync(join(dir, 'runs', id, 'state.json'), JSON.stringify({ schemaVersion: 1, id, project: 'acme', skill: 'deduction', status: 'completed', artifacts: [`workspace/projects/acme/runs/${id}/outputs/dossier.md`] }));
  };
  const outputs = async () => (await service.cleanProject('acme')).filter((p) => p.endsWith('/outputs'));
  try {
    run(copied); run(moved);
    rmSync(join(dir, 'runs', moved, 'outputs', 'dossier.md')); // moved to context: only its name is left to match
    mkdirSync(join(dir, 'context', 'research'), { recursive: true });
    writeFileSync(join(dir, 'context', 'research', 'dossier.md'), '# Dossier\n');
    assert.deepEqual(await outputs(), [], 'off unless the project turns it on');
    assert.equal(service.setupProject('acme', { description: '', cleanOutputsAfterContext: true }).cleanOutputsAfterContext, true);
    writeFileSync(join(dir, 'runs', copied, 'outputs', 'dossier.md'), '# Dossier, edited\n');
    assert.deepEqual(await outputs(), [`runs/${moved}/outputs`], 'a copy that differs is not the deliverable');
    writeFileSync(join(dir, 'runs', copied, 'outputs', 'dossier.md'), '# Dossier\n');
    assert.deepEqual(await outputs(), [`runs/${copied}/outputs`]);
    assert.ok(existsSync(join(dir, 'context', 'research', 'dossier.md')), 'context/ is never touched');
  } finally {
    writeFileSync(file, saved);
    for (const p of [join(dir, 'runs', copied), join(dir, 'runs', moved), join(dir, 'context', 'research')]) rmSync(p, { recursive: true, force: true });
  }
});

test('bring to a project: one upload finds skills, agents and activities, puts them in the workspace for all projects and links them to the project', async () => {
  const home = mkdtempSync(join(tmpdir(), 'qa-bring-home-'));
  const src = mkdtempSync(join(tmpdir(), 'qa-bring-src-'));
  const put = (rel: string, text: string) => { mkdirSync(dirname(join(src, rel)), { recursive: true }); writeFileSync(join(src, rel), text); };
  put('kit/.claude/skills/log-reader/SKILL.md', '---\nname: log-reader\ndescription: Reads logs\n---\nBody');
  put('kit/.claude/agents/log-scout.md', '---\nname: log-scout\ndescription: Finds the failing line\ntools: Read, Grep\nmodel: sonnet\n---\nLook at the log first.');
  put('kit/activities/log-triage.md', '---\nlabel: "Triagem do log"\ndescription: ""\ncategory: "QA"\nfiles: required\nnote: ""\ntags: "project:outro"\n---\n\nSepare os erros do log.\n');
  put('kit/activities/review.md', '---\nlabel: "Takes a Moki id"\ndescription: ""\ncategory: "QA"\nfiles: none\nnote: ""\ntags: ""\n---\n\nx\n');
  put('kit/activities/broken.md', '---\nlabel: "No body"\nfiles: sometimes\n---\n');
  put('one/checklist.md', '---\nlabel: "Checklist"\ndescription: ""\ncategory: "QA"\nfiles: none\nnote: ""\ntags: ""\n---\n\nRevise.\n');
  const svc = createService(root, { ...noLaunch, home, pickFolder: async () => join(src, 'kit') });
  const library = join(root, 'workspace', 'library');
  try {
    const view = await svc.claudeUploadPick('folder', 'acme', 'bring');
    assert.ok(view);
    const by = Object.fromEntries(view.items.map((i) => [`${i.kind}:${i.name}`, i]));
    assert.deepEqual(Object.keys(by).sort(), ['activity:broken', 'activity:log-triage', 'activity:review', 'agent:log-scout', 'skill:log-reader']);
    assert.equal(by['activity:log-triage'].description, 'Triagem do log');
    assert.equal(by['activity:review'].blocked?.reason, 'moki-name');
    assert.equal(by['activity:broken'].blocked?.reason, 'invalid-activity');
    assert.equal(existsSync(join(home, '.claude')), false, 'the preview writes nothing');

    svc.claudeUploadApply('acme', 'bring', ['skill:log-reader', 'agent:log-scout', 'activity:log-triage']);
    // The skill for all projects, linked to acme.
    assert.ok(existsSync(join(home, '.claude', 'skills', 'log-reader', 'SKILL.md')));
    assert.ok(projectSummary('acme', root).linkedSkills.includes('log-reader'));
    // The agent as one of the person's, in Moki's format (read-only: it had no editing tools), with no tag: every project has it.
    const agent = readFileSync(join(library, 'agents', 'uploaded', 'log-scout.md'), 'utf8');
    assert.match(agent, /^---\nname: log-scout\ndescription: "Finds the failing line"\ncategory: uploaded\naccess: read-only\nmodel: sonnet\nmetadata:\n {2}version: "1\.0\.0"\n {2}status: draft\n---\n\nLook at the log first\.\n$/);
    assert.ok(svc.projectAgents('acme').includes('log-scout'));
    assert.equal(svc.agentTags()['log-scout'], undefined);
    // The activity among the person's, with no tag (the tag it came with belongs to another workspace).
    assert.deepEqual(listActivities(root).find((a) => a.id === 'log-triage')?.tags, []);
    // Remembered as brought from acme, for the workspace's lists.
    const uploads = svc.uploads();
    assert.deepEqual(Object.keys(uploads).sort(), ['activity:log-triage', 'agent:log-scout', 'skill:log-reader']);
    assert.equal(uploads['agent:log-scout'].project, 'acme');
    assert.equal(uploads['agent:log-scout'].projectName, projectSummary('acme', root).name);
    // Bringing again: all three are already there.
    const again = await svc.claudeUploadPick('folder', 'acme', 'bring');
    assert.deepEqual(again?.items.filter((i) => i.blocked?.reason === 'installed').map((i) => i.name).sort(), ['log-reader', 'log-scout', 'log-triage']);
    // One dropped .md: an activity, by its header.
    const dropped = svc.claudeUploadPath(join(src, 'one', 'checklist.md'), 'acme', 'bring');
    assert.deepEqual(dropped.items.map((i) => `${i.kind}:${i.name}`), ['activity:checklist']);
    assert.throws(() => svc.claudeUploadPath('relative/x.md', 'acme', 'bring'), /Drop a folder/);
    assert.throws(() => svc.claudeUploadPath(join(src, 'one', 'nope.md'), 'acme', 'bring'), /Not found/);
    writeFileSync(join(src, 'notes.txt'), 'x');
    assert.throws(() => svc.claudeUploadPath(join(src, 'notes.txt'), 'acme', 'bring'), /\.zip or \.md file/);
  } finally {
    try { svc.setAgentTags('log-scout', []); } catch { /* not created */ }
    rmSync(join(library, 'agents', 'uploaded'), { recursive: true, force: true });
    rmSync(join(library, 'activities', 'log-triage.md'), { force: true });
    rmSync(join(library, 'uploads.json'), { force: true });
    for (const dir of [home, src]) rmSync(dir, { recursive: true, force: true });
  }
});

test('bring to a project: kept only for the project, the skill and the agent stay in the project folder, with no link, no tag and no record', async () => {
  const home = mkdtempSync(join(tmpdir(), 'qa-keep-home-'));
  const src = mkdtempSync(join(tmpdir(), 'qa-keep-src-'));
  const put = (rel: string, text: string) => { mkdirSync(dirname(join(src, rel)), { recursive: true }); writeFileSync(join(src, rel), text); };
  put('kit/.claude/skills/keep-skill/SKILL.md', '---\nname: keep-skill\ndescription: Stays in the project\n---\nBody');
  put('kit/.claude/agents/keep-agent.md', '---\nname: keep-agent\ndescription: Stays in the project\ntools: Read\n---\nRead first.');
  const svc = createService(root, { ...noLaunch, home, pickFolder: async () => join(src, 'kit') });
  const id = svc.createProject('Keep Only').id;
  const dir = join(root, 'workspace', 'projects', id);
  const library = join(root, 'workspace', 'library');
  try {
    await svc.claudeUploadPick('folder', id, 'bring');
    const view = svc.claudeUploadPreview(id, 'project');
    assert.deepEqual(view.items.map((i) => `${i.kind}:${i.name}:${i.blocked?.reason ?? ''}`).sort(), ['agent:keep-agent:', 'skill:keep-skill:']);
    svc.claudeUploadApply(id, 'project', ['skill:keep-skill', 'agent:keep-agent']);
    assert.ok(existsSync(join(dir, 'skills', 'keep-skill', 'SKILL.md')));
    assert.ok(existsSync(join(dir, 'agents', 'keep-agent.md')));
    assert.deepEqual(projectSummary(id, root).linkedSkills, [], 'nothing linked: it is the project\'s own');
    assert.equal(svc.agentTags()['keep-agent'], undefined, 'no tag');
    assert.deepEqual(Object.keys(svc.uploads()).filter((k) => k.includes('keep-')), [], 'no record of being brought');
    assert.equal(existsSync(join(home, '.claude')), false, 'nothing in the user folder');
    assert.equal(existsSync(join(library, 'agents', 'uploaded', 'keep-agent.md')), false, 'nothing in the workspace library');
    assert.deepEqual(svc.usedItems(id).filter((i) => i.name.startsWith('keep-')).map((i) => `${i.kind}:${i.name}:${i.scope}`), ['skill:keep-skill:project', 'agent:keep-agent:project']);
    // Applying again: both are installed in the project.
    const again = await svc.claudeUploadPick('folder', id, 'project');
    assert.deepEqual(again?.items.map((i) => i.blocked?.reason), ['installed', 'installed']);
  } finally {
    for (const d of [home, src, dir]) rmSync(d, { recursive: true, force: true });
  }
});

test('set up: the project panel lists a general agent brought by this project, and not one brought by another', async () => {
  const home = mkdtempSync(join(tmpdir(), 'qa-panel-home-'));
  const src = mkdtempSync(join(tmpdir(), 'qa-panel-src-'));
  const put = (rel: string, text: string) => { mkdirSync(dirname(join(src, rel)), { recursive: true }); writeFileSync(join(src, rel), text); };
  put('kit/.claude/agents/panel-agent.md', '---\nname: panel-agent\ndescription: Brought by one project\ntools: Read\n---\nRead first.');
  const svc = createService(root, { ...noLaunch, home, pickFolder: async () => join(src, 'kit') });
  const from = svc.createProject('Panel From').id;
  const other = svc.createProject('Panel Other').id;
  const library = join(root, 'workspace', 'library');
  const listed = (project: string) => svc.usedItems(project).filter((i) => i.kind === 'agent' && i.name === 'panel-agent');
  try {
    await svc.claudeUploadPick('folder', from, 'bring');
    svc.claudeUploadApply(from, 'bring', ['agent:panel-agent']);
    assert.equal(svc.agentTags()['panel-agent'], undefined, 'no tag: for every project');
    assert.deepEqual(listed(from).map((i) => i.scope), ['moki'], 'the project that brought it lists it');
    assert.deepEqual(listed(other), [], 'another project does not list it, though it has it');
    assert.ok(svc.projectAgents(other).includes('panel-agent'));
    // An agent without a tag that nobody brought stays out of the panel.
    assert.equal(svc.usedItems(from).some((i) => i.name === 'requirements-analyst'), false);
  } finally {
    rmSync(join(library, 'agents', 'uploaded'), { recursive: true, force: true });
    rmSync(join(library, 'uploads.json'), { force: true });
    for (const d of [home, src, join(root, 'workspace', 'projects', from), join(root, 'workspace', 'projects', other)]) rmSync(d, { recursive: true, force: true });
  }
});

test('upload from a zip: layouts, limits, unsafe paths, and a failure undoes everything', async () => {
  const home = mkdtempSync(join(tmpdir(), 'qa-upz-home-'));
  const dir = mkdtempSync(join(tmpdir(), 'qa-upz-'));
  const skill = (name: string) => `---\nname: ${name}\ndescription: Does ${name}\n---`;
  let file = join(dir, 'a.zip');
  const svc = createService(root, { ...noLaunch, home, pickFile: async () => file });
  const pick = (entries: [string, string][]) => { writeFileSync(file, zip(entries)); return svc.claudeUploadPick('zip', '', 'global'); };

  // A zipped skill folder: the name comes from the header.
  let view = await pick([['one/SKILL.md', skill('one')], ['one/refs/a.md', 'A']]);
  assert.deepEqual(view?.items.map((i) => [i.kind, i.name, i.files]), [['skill', 'one', 2]]);
  // skills/ and agents/ at the top, a .claude inside a folder.
  view = await pick([['skills/s1/SKILL.md', skill('s1')], ['agents/a1.md', skill('a1')]]);
  assert.deepEqual(view?.items.map((i) => i.name).sort(), ['a1', 's1']);
  view = await pick([['p/.claude/skills/s2/SKILL.md', skill('s2')], ['p/.claude/settings.json', '{}'], ['p/CLAUDE.md', 'x']]);
  assert.deepEqual(view?.items.map((i) => i.name), ['s2']);
  assert.deepEqual(view?.ignored.map((i) => i.path).sort(), ['CLAUDE.md', 'settings.json']);

  await assert.rejects(pick([['a/SKILL.md', skill('a')], ['../evil.md', 'x']]), /unsafe path/);
  await assert.rejects(pick([['/abs/SKILL.md', skill('a')]]), /unsafe path/);
  await assert.rejects(pick([['skills\\x\\SKILL.md', skill('x')]]), /unsafe path/);
  await assert.rejects(pick([['readme.txt', 'x']]), /No \.claude folder/);
  await assert.rejects(pick(Array.from({ length: 1001 }, (_, i): [string, string] => [`skills/s/f${i}`, 'x'])), /more than 1000 files/);
  await assert.rejects(pick([['SKILL.md', skill('big')], ['big.bin', 'x'.repeat(5 * 1024 * 1024 + 1)]]), /larger than 5 MB/);
  writeFileSync(file, 'not a zip');
  await assert.rejects(svc.claudeUploadPick('zip', '', 'global'), /Could not read the ZIP|not a ZIP/);
  await assert.rejects(svc.claudeUploadPick('other', '', 'global'), /folder, or a \.zip or \.md/);
  await assert.rejects(createService(root, { ...noLaunch, home }).claudeUploadPick('zip'), /not available here/);

  // A failure in the second skill removes the first one too (a file and a folder with the same name).
  await pick([['skills/aaa/SKILL.md', skill('aaa')], ['skills/zzz/SKILL.md', skill('zzz')], ['skills/zzz/x', 'file'], ['skills/zzz/x/y', 'under a file']]);
  assert.throws(() => svc.claudeUploadApply('', 'global', ['skill:aaa', 'skill:zzz']), /Nothing was installed/);
  assert.equal(existsSync(join(home, '.claude')), false, 'everything created was removed');
  assert.equal(existsSync(join(home, '.agents')), false);
  for (const d of [home, dir]) rmSync(d, { recursive: true, force: true });
});

test('upload of skills and agents: agents in subfolders of .claude/agents are each offered, same names are blocked and all chosen are installed', async () => {
  const home = mkdtempSync(join(tmpdir(), 'qa-upa-home-'));
  const src = mkdtempSync(join(tmpdir(), 'qa-upa-src-'));
  const agent = (name: string, text: string) => `---\nname: ${name}\ndescription: ${text}\ntools: Read\n---\nBody of ${name}.`;
  const put = (rel: string, text: string) => { mkdirSync(dirname(join(src, rel)), { recursive: true }); writeFileSync(join(src, rel), text); };
  put('kit/.claude/agents/ag-flat.md', agent('ag-flat', 'Loose agent'));
  put('kit/.claude/agents/docs/ag-alpha.md', agent('ag-alpha', 'Alpha from docs'));
  put('kit/.claude/agents/docs/ag-beta.md', agent('ag-beta', 'Beta from docs'));
  put('kit/.claude/agents/docs/notes.txt', 'not an agent');
  put('kit/.claude/agents/kpi/ag-alpha.md', agent('ag-alpha', 'Alpha from kpi'));
  put('kit/.claude/agents/kpi/ag-delta.md', agent('ag-delta', 'Delta from kpi'));
  put('kit/.claude/agents/kpi/deep/ag-gamma.md', agent('ag-gamma', 'Gamma in a deep folder'));
  put('kit/.claude/agents/README.md', '# About these agents');
  const svc = createService(root, { ...noLaunch, home, pickFolder: async () => join(src, 'kit') });
  const library = join(root, 'workspace', 'library');
  const names = ['ag-alpha', 'ag-beta', 'ag-delta', 'ag-flat', 'ag-gamma'];
  const keys = names.map((n) => `agent:${n}`);
  try {
    const view = await svc.claudeUploadPick('folder', 'acme', 'global');
    assert.ok(view);
    assert.equal(view.items.length, 6, 'five names, one of them found in two folders');
    assert.deepEqual(view.items.map((i) => [i.name, i.from ?? '']), [
      ['ag-flat', ''], ['ag-alpha', 'docs'], ['ag-beta', 'docs'], ['ag-alpha', 'kpi'], ['ag-delta', 'kpi'], ['ag-gamma', 'kpi/deep'],
    ], 'every agent is offered, in path order, with the folder it came from');
    const repeated = view.items.filter((i) => i.name === 'ag-alpha');
    assert.equal(repeated[0].blocked, undefined, 'the first by path is the one offered');
    assert.deepEqual(repeated[1].blocked, { reason: 'duplicate', detail: 'agents/docs/ag-alpha.md' });
    assert.equal(view.items.filter((i) => i.blocked).length, 1);
    assert.deepEqual(view.ignored.map((g) => [g.path, g.reason]).sort(), [['agents/README.md', 'other'], ['agents/docs/notes.txt', 'other']], 'listed by full path, not as a generic "agents"');
    assert.equal(existsSync(join(home, '.claude')), false, 'the preview writes nothing');

    const done = svc.claudeUploadApply('', 'global', keys);
    assert.deepEqual(done.installed.map((i) => i.name).sort(), names, 'the blocked repeat is not installed twice');
    assert.deepEqual(readdirSync(join(home, '.claude', 'agents')).sort(), names.map((n) => `${n}.md`), 'installed flat, whatever folder they came from');
    assert.match(readFileSync(join(home, '.claude', 'agents', 'ag-alpha.md'), 'utf8'), /Alpha from docs/);
    // The same kit again: what is installed is blocked, the repeat stays a repeat.
    const again = await svc.claudeUploadPick('folder', 'acme', 'global');
    assert.deepEqual(again?.items.map((i) => i.blocked?.reason).sort(), ['duplicate', 'installed', 'installed', 'installed', 'installed', 'installed']);

    // Bring: the person's own agents, one file each, for every project (no tag).
    await svc.claudeUploadPick('folder', 'acme', 'bring');
    const brought = svc.claudeUploadApply('acme', 'bring', keys);
    assert.equal(brought.installed.length, 5);
    assert.deepEqual(readdirSync(join(library, 'agents', 'uploaded')).sort(), names.map((n) => `${n}.md`));
    assert.deepEqual(Object.keys(svc.uploads()).sort(), keys);
    for (const n of names) assert.equal(svc.agentTags()[n], undefined, n);
    for (const n of names) assert.ok(svc.projectAgents('acme').includes(n), n);
  } finally {
    for (const n of names) { try { svc.setAgentTags(n, []); } catch { /* not created */ } }
    rmSync(join(library, 'agents', 'uploaded'), { recursive: true, force: true });
    rmSync(join(library, 'uploads.json'), { force: true });
    for (const dir of [home, src]) rmSync(dir, { recursive: true, force: true });
  }
});

test('upload of skills and agents: select all and clear work per group and never mark a blocked item', () => {
  const item = (name: string, blocked?: boolean) => ({ kind: 'agent', name, blocked: blocked ? { reason: 'duplicate' } : undefined });
  const docs = [item('a'), item('b'), item('c', true)];
  const kpi = [item('d'), item('e')];
  assert.deepEqual(toggleMarked([], docs), ['agent:a', 'agent:b'], 'the blocked item is never marked');
  assert.deepEqual(toggleMarked(['agent:a'], docs), ['agent:a', 'agent:b'], 'a partial group is completed');
  assert.equal(allMarked(['agent:a', 'agent:b'], docs), true);
  assert.deepEqual(toggleMarked(['agent:a', 'agent:b', 'agent:d'], docs), ['agent:d'], 'clearing a group keeps the marks outside it');
  assert.deepEqual(toggleMarked(['agent:d'], kpi), ['agent:d', 'agent:e']);
  assert.equal(allMarked([], [item('x', true)]), false, 'a group with nothing selectable is never "all marked"');
  assert.deepEqual(toggleMarked([], [item('x', true)]), []);
});

test('non-ASCII prompts reach Windows tools through a UTF-8 request file', () => {
  const prompt = 'Review it. Additional instructions: permissões & ação "crítica".';
  assert.equal(windowsSafePrompt('plain ascii', 'acme', root, 'win32'), 'plain ascii');
  assert.equal(windowsSafePrompt(prompt, 'acme', root, 'linux'), prompt);
  const pointer = windowsSafePrompt(prompt, 'acme', root, 'win32');
  assert.match(pointer, /^[\x20-\x7e]+$/);
  const file = pointer.match(/workspace\/projects\/acme\/temporary\/request-[^ ]+\.md/)?.[0];
  assert.ok(file);
  assert.equal(readFileSync(join(root, file), 'utf8').trim(), prompt);
});

test('app plugins load only in app sessions: Claude by folder, Codex as one line of instructions', { skip: process.platform === 'win32' }, () => {
  const bin = mkdtempSync(join(tmpdir(), 'qa-bin-'));
  writeFileSync(join(bin, 'rtk'), '#!/bin/sh\n', { mode: 0o755 });
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`; // keeps node and which; rtk is the fake one, or none once removed
  try {
    const dir = join('/home/u/qa', 'adapters', 'app-plugins');
    assert.deepEqual(pluginArgs('claude', '/home/u/qa'), ['--plugin-dir', join(dir, 'ponytail'), '--plugin-dir', join(dir, 'rtk')]);
    const codex = pluginArgs('codex', '/home/u/qa');
    assert.equal(codex[0], '--no-daemon');
    assert.equal(codex[1], '-c');
    assert.match(codex[2], /^developer_instructions=Ponytail .*SKILL\.md.* MCP servers: moki .* rtk /);
    assert.doesNotMatch(codex[2], /["\n%<>|&^]/); // survives launcher scripts and cmd.exe quoting
    assert.deepEqual(pluginArgs('gemini', '/home/u/qa'), []);
    // caveman only when the project turned it on
    assert.deepEqual(pluginArgs('claude', '/home/u/qa', ['caveman']).slice(-2), ['--plugin-dir', join(dir, 'caveman')]);
    assert.doesNotMatch(codex[2], /caveman/i);
    assert.match(pluginArgs('codex', '/home/u/qa', ['caveman'])[2], /Caveman .*caveman.*SKILL\.md/);
    assert.deepEqual(pluginArgs('claude', '/home/u/qa', ['superpowers']).slice(-2), ['--plugin-dir', join(dir, 'superpowers')]);
    assert.doesNotMatch(codex[2], /superpowers/i);
    assert.match(pluginArgs('codex', '/home/u/qa', ['superpowers'])[2], /Superpowers .*using-superpowers.*SKILL\.md/);
    rmSync(join(bin, 'rtk'));
    process.env.PATH = (path ?? '').split(':').filter((d) => !existsSync(join(d, 'rtk'))).join(':');
    assert.deepEqual(pluginArgs('claude', '/home/u/qa'), ['--plugin-dir', join(dir, 'ponytail')]);
    assert.doesNotMatch(pluginArgs('codex', '/home/u/qa')[2], /rtk/);
  } finally {
    process.env.PATH = path;
    rmSync(bin, { recursive: true, force: true });
  }
});

test('app plugins: codegraph loads only with its command, and not twice when the AI tool already has the server', { skip: process.platform === 'win32' }, () => {
  const bin = mkdtempSync(join(tmpdir(), 'qa-bin-'));
  const home = mkdtempSync(join(tmpdir(), 'qa-home-'));
  const path = process.env.PATH;
  const codexHome = process.env.CODEX_HOME;
  process.env.PATH = [bin, ...(path ?? '').split(':').filter((d) => !existsSync(join(d, 'codegraph')))].join(':'); // keeps node; codegraph is the fake one, or none
  process.env.CODEX_HOME = join(home, '.codex');
  try {
    const dir = join('/home/u/qa', 'adapters', 'app-plugins');
    const plugin = ['--plugin-dir', join(dir, 'codegraph')];
    const hasPlugin = (args: string[]): boolean => args.some((a, i) => a === plugin[0] && args[i + 1] === plugin[1]);
    const lines = (args: string[]): string[] => args.filter((a) => a.startsWith('mcp_servers.codegraph.'));
    // no command: nothing, even when the project turned it on
    assert.ok(!hasPlugin(pluginArgs('claude', '/home/u/qa', ['codegraph'], home)));
    assert.doesNotMatch(pluginArgs('codex', '/home/u/qa', ['codegraph'], home)[2], /CodeGraph/);
    assert.deepEqual(lines(pluginArgs('codex', '/home/u/qa', ['codegraph'], home)), []);
    // command found, plugin on, nothing registered by the person
    writeFileSync(join(bin, 'codegraph'), '#!/bin/sh\n', { mode: 0o755 });
    assert.ok(hasPlugin(pluginArgs('claude', '/home/u/qa', ['codegraph'], home)));
    assert.ok(!hasPlugin(pluginArgs('claude', '/home/u/qa', [], home)), 'only when the project turned it on');
    const codex = pluginArgs('codex', '/home/u/qa', ['codegraph'], home);
    assert.deepEqual(codex.slice(0, 2), ['--no-daemon', '-c']);
    assert.match(codex[2], /^developer_instructions=.*CodeGraph .*projectPath/);
    assert.doesNotMatch(codex[2], /["\n%]/);
    assert.ok(codex.includes('mcp_servers.codegraph.command="codegraph"'));
    assert.ok(codex.some((a) => a.startsWith('mcp_servers.codegraph.args=') && a.includes('--no-telemetry')));
    assert.ok(codex.includes('mcp_servers.codegraph.env={ CODEGRAPH_TELEMETRY = "0", DO_NOT_TRACK = "1" }'));
    assert.deepEqual(pluginArgs('codex', '/home/u/qa', [], home).filter((a) => /codegraph/i.test(a)), []);
    // the person's own config already has the server: Moki does not load a second one
    writeFileSync(join(home, '.claude.json'), '{ not json');
    assert.ok(hasPlugin(pluginArgs('claude', '/home/u/qa', ['codegraph'], home)), 'an unreadable file counts as not registered');
    writeFileSync(join(home, '.claude.json'), JSON.stringify({ mcpServers: { other: {} } }));
    assert.ok(hasPlugin(pluginArgs('claude', '/home/u/qa', ['codegraph'], home)));
    writeFileSync(join(home, '.claude.json'), JSON.stringify({ mcpServers: { codegraph: { command: 'codegraph' } } }));
    assert.ok(!hasPlugin(pluginArgs('claude', '/home/u/qa', ['codegraph'], home)));
    mkdirSync(join(home, '.codex'));
    writeFileSync(join(home, '.codex', 'config.toml'), '[mcp_servers.other]\ncommand = "x"\n');
    assert.ok(lines(pluginArgs('codex', '/home/u/qa', ['codegraph'], home)).length > 0);
    writeFileSync(join(home, '.codex', 'config.toml'), '[mcp_servers.other]\ncommand = "x"\n\n[mcp_servers.codegraph]\ncommand = "codegraph"\n');
    const own = pluginArgs('codex', '/home/u/qa', ['codegraph'], home);
    assert.deepEqual(lines(own), []);
    assert.match(own[2], /CodeGraph .*projectPath/, 'the instruction stays');
  } finally {
    process.env.PATH = path;
    if (codexHome === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = codexHome;
    rmSync(bin, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});

// A project linked to a fresh folder, and a service that records what Moki asks codegraph to do.
function codegraphFixture(id: string, which: (c: string) => string | null, writeAllowed = true) {
  createProject(id, id, root);
  const file = join(root, 'workspace', 'projects', id, 'project.json');
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'qa-repo-')));
  const link = (allowed = writeAllowed): void => writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), repositories: [{ name: 'app', localPath: repo, writeAllowed: allowed, linkedFolder: true }] }));
  const calls: { command: string; args: string[]; env?: Record<string, string> }[] = [];
  const gate = { release: () => {} };
  const svc = createService(root, {
    launch: (): LaunchResult => ({ opened: true, message: 'fake' }),
    openFolder: () => {},
    openPath: () => {},
    which,
    // like `codegraph init`: the index folder appears when it finishes
    runCommand: async (command, args, _timeout, env) => {
      calls.push({ command, args, env });
      await new Promise<void>((done) => { gate.release = done; });
      mkdirSync(join(repo, '.codegraph'));
      return '';
    },
  });
  return { svc, repo, link, calls, gate };
}
const tick = (): Promise<void> => new Promise((done) => setImmediate(done));
const messageOf = (r: { opened: boolean }): string | undefined => ('message' in r ? String(r.message) : undefined); // the chat launch has none

test('plugins per project: codegraph needs a linked folder, indexes it once and reaches only that project\'s launches', async () => {
  const { svc, repo, link, calls, gate } = codegraphFixture('cg1', (c) => (c === 'codegraph' ? '/bin/codegraph' : null));
  try {
    assert.throws(() => svc.setProjectPlugins('cg1', ['codegraph']), /link a folder/);
    link(false);
    assert.throws(() => svc.setProjectPlugins('cg1', ['codegraph']), /writeAllowed/);
    assert.deepEqual((await svc.projects()).find((p) => p.id === 'cg1')?.plugins, [], 'nothing saved when refused');
    link(true);
    assert.deepEqual(svc.setProjectPlugins('cg1', ['codegraph']).plugins, ['codegraph']);
    assert.deepEqual(calls, [{ command: 'codegraph', args: ['init', '--local-only', '--yes', repo], env: { CODEGRAPH_TELEMETRY: '0', DO_NOT_TRACK: '1' } }]);
    svc.setProjectPlugins('cg1', []); // off and on again while the first index is still being built
    svc.setProjectPlugins('cg1', ['codegraph']);
    assert.equal(calls.length, 1, 'a folder being indexed is not started twice');
    gate.release();
    await tick();
    assert.ok(existsSync(join(repo, '.codegraph')));
    assert.match(readFileSync(join(root, 'workspace', 'logs', 'mcp.log'), 'utf8'), /"action":"codegraph-init","project":"cg1","ok":true/);
    svc.setProjectPlugins('cg1', []);
    svc.setProjectPlugins('cg1', ['codegraph']);
    assert.equal(calls.length, 1, 'an existing index is not built again');
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('plugins per project: codegraph without its command is saved, the launch says how to install it, and indexing starts once it is there', async () => {
  let installed = false;
  const { svc, repo, link, calls, gate } = codegraphFixture('cg2', (c) => (c === 'codegraph' && installed ? '/bin/codegraph' : null));
  try {
    link();
    assert.deepEqual(svc.setProjectPlugins('cg2', ['codegraph']).plugins, ['codegraph'], 'not installed is not a refusal');
    assert.equal(calls.length, 0);
    const open = { project: 'cg2', activity: 'open', tool: 'claude', files: [] as string[], language: 'English', note: '' };
    const missing = svc.launch(open);
    assert.equal(missing.opened, true);
    assert.match(String(messageOf(missing)), /^fake codegraph is not installed, so this session runs without the code index\..*npm i -g @colbymchenry\/codegraph/);
    assert.equal(calls.length, 0, 'Moki never installs it');
    installed = true;
    const found = svc.launch(open);
    assert.equal(messageOf(found), 'fake');
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].args, ['init', '--local-only', '--yes', repo]);
    gate.release();
    await tick();
    svc.launch(open);
    assert.equal(calls.length, 1, 'once the index exists the launch does not build it again');
    svc.setProjectPlugins('cg2', []);
    installed = false;
    assert.equal(messageOf(svc.launch(open)), 'fake', 'a project without the plugin gets no notice');
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('plugins per project: codegraphPrepare (the in-app AI terminal) indexes once, returns the install notice when the command is missing, and is silent with the plugin off', async () => {
  let installed = false;
  const { svc, repo, link, calls, gate } = codegraphFixture('cg3', (c) => (c === 'codegraph' && installed ? '/bin/codegraph' : null));
  try {
    link();
    assert.equal(svc.codegraphPrepare('cg3'), '', 'plugin off: nothing');
    svc.setProjectPlugins('cg3', ['codegraph']);
    assert.match(svc.codegraphPrepare('cg3'), /^codegraph is not installed, so this session runs without the code index\..*npm i -g @colbymchenry\/codegraph/);
    assert.equal(calls.length, 0, 'Moki never installs it');
    installed = true;
    assert.equal(svc.codegraphPrepare('cg3'), '');
    assert.equal(calls.length, 1);
    assert.equal(svc.codegraphPrepare('cg3'), '');
    assert.equal(calls.length, 1, 'a folder being indexed is not started twice');
    gate.release();
    await tick();
    assert.equal(svc.codegraphPrepare('cg3'), '');
    assert.equal(calls.length, 1, 'an existing index is not built again');
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('launcher keeps user text out of any shell command line', () => {
  const sh = scriptFor('gemini', ['-i', "it's $(rm -rf ~) `x` ação"], '/home/u/qa', 'QA');
  assert.ok(sh.split('\n').includes("cd '/home/u/qa' || exit 1"));
  assert.ok(sh.split('\n').includes("gemini '-i' 'it'\\''s $(rm -rf ~) `x` ação'"));
  const win = windowsStartArgs('C:\\Program Files\\nodejs\\node.exe', 'C:\\Users\\Júlia\\qa\\run-tool.mjs', 'C:\\t\\open.json', 'Moki - "X"');
  assert.equal(win, '/d /s /c "start "Moki - X" "C:\\Program Files\\nodejs\\node.exe" "C:\\Users\\Júlia\\qa\\run-tool.mjs" "C:\\t\\open.json""');
});

test('install plans: fixed vendor commands per system for every terminal AI; editors are downloaded, not installed', () => {
  assert.deepEqual(installPlan('claude', 'linux'), { file: '/bin/sh', args: ['-c', 'curl -fsSL https://claude.ai/install.sh | bash'], shown: 'curl -fsSL https://claude.ai/install.sh | bash' });
  assert.equal(installPlan('claude', 'win32')?.file, 'powershell.exe');
  assert.equal(installPlan('claude', 'win32')?.shown, 'irm https://claude.ai/install.ps1 | iex');
  assert.equal(installPlan('codex', 'darwin')?.shown, 'npm install -g @openai/codex');
  assert.equal(installPlan('gemini', 'win32')?.shown, 'npm install -g @google/gemini-cli');
  assert.equal(installPlan('cursor-agent', 'linux')?.shown, 'curl https://cursor.com/install -fsS | bash');
  assert.equal(installPlan('cursor-agent', 'win32')?.shown, "irm 'https://cursor.com/install?win32=true' | iex");
  assert.equal(installPlan('antigravity', 'darwin')?.shown, 'curl -fsSL https://antigravity.google/cli/install.sh | bash');
  assert.equal(installPlan('antigravity', 'win32')?.shown, 'irm https://antigravity.google/cli/install.ps1 | iex');
  for (const t of ['cursor', 'vscode', 'chat', 'print'] as ToolKey[]) assert.equal(installPlan(t, 'linux'), null);
  for (const t of Object.values(TOOLS)) if (t.install) assert.match(t.install.docs, /^https:\/\//);
  for (const t of [TOOLS.cursor, TOOLS.vscode]) assert.match(t.download ?? '', /^https:\/\//);
  assert.equal(TOOLS.vscode.mokiExtension, 'supported');
  assert.equal(TOOLS.cursor.mokiExtension, 'unverified');
});

test('install plans: Node.js comes from winget or Homebrew only; the tools installed through npm declare it', () => {
  const found = (c: string) => `/bin/${c}`;
  const none = () => null;
  assert.equal(nodeInstallPlan('win32', found)?.shown, 'winget install --id OpenJS.NodeJS.LTS --exact --source winget');
  assert.equal(nodeInstallPlan('win32', found)?.file, 'powershell.exe');
  assert.equal(nodeInstallPlan('win32', none), null);
  for (const p of ['darwin', 'linux']) {
    assert.deepEqual(nodeInstallPlan(p, found), { file: '/bin/sh', args: ['-c', 'brew install node'], shown: 'brew install node' });
    assert.equal(nodeInstallPlan(p, none), null);
  }
  assert.equal(TOOLS.codex.install?.needs, 'npm');
  assert.equal(TOOLS.gemini.install?.needs, 'npm');
  assert.equal(TOOLS.claude.install?.needs, undefined);
});

test('a missing installable tool opens run-tool in the tab; the request carries the tool and one prompt argument', { skip: process.platform === 'win32' }, () => {
  const bin = mkdtempSync(join(tmpdir(), 'qa-empty-'));
  const home = mkdtempSync(join(tmpdir(), 'qa-home-'));
  const root = mkdtempSync(join(tmpdir(), 'qa-root-'));
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, SHELL: process.env.SHELL };
  process.env.PATH = bin; process.env.HOME = home; process.env.SHELL = '/bin/false';
  try {
    const specs: TermSpec[] = [];
    const r = launchInTerminal('claude', 'olá mundo', root, (spec) => { specs.push(spec); return 't1'; });
    assert.equal(r.opened, true);
    assert.equal(specs[0].file, process.execPath);
    assert.equal(specs[0].env?.ELECTRON_RUN_AS_NODE, '1');
    const req = JSON.parse(readFileSync(specs[0].args[1], 'utf8'));
    assert.equal(req.tool, 'claude');
    assert.equal(req.command, 'claude');
    assert.equal(req.args.at(-1), 'olá mundo');
    // Every terminal AI has an install plan now: a missing Gemini opens run-tool too, with its own request.
    const gemini: TermSpec[] = [];
    assert.equal(launchInTerminal('gemini', 'x', root, (spec) => { gemini.push(spec); return 't2'; }).opened, true);
    assert.equal(JSON.parse(readFileSync(gemini[0].args[1], 'utf8')).tool, 'gemini');
  } finally {
    for (const [k, v] of Object.entries(env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    for (const d of [bin, home, root]) rmSync(d, { recursive: true, force: true });
  }
});

test('run-tool: a missing tool shows the instructions and asks; anything but y installs nothing', { skip: process.platform === 'win32' }, () => {
  const bin = mkdtempSync(join(tmpdir(), 'qa-empty-'));
  const dir = mkdtempSync(join(tmpdir(), 'qa-req-'));
  const file = join(dir, 'req.json');
  writeFileSync(file, JSON.stringify({ command: 'claude', args: ['--', 'x'], cwd: dir, title: 'Claude Code', tool: 'claude' }));
  try {
    const r = spawnSync(process.execPath, [join(ROOT, 'desktop', 'run-tool.ts'), file], { input: 'n\n\n', encoding: 'utf8', env: { PATH: bin, HOME: dir, SHELL: '/bin/false' } });
    assert.match(r.stdout, /Installation instructions: https:\/\/code\.claude\.com\/docs\/en\/setup/);
    assert.match(r.stdout, /Install Claude Code\? \[y\/N\]/);
    assert.match(r.stderr, /Not installed/);
    assert.equal(r.status, 1);
  } finally {
    rmSync(bin, { recursive: true, force: true }); rmSync(dir, { recursive: true, force: true });
  }
});

test('run-tool: a missing npm tool offers Node.js first, and says so when it cannot install it', { skip: process.platform === 'win32' || ['/usr/local/bin/npm', '/opt/homebrew/bin/npm', '/opt/homebrew/bin/brew', '/usr/local/bin/brew', '/home/linuxbrew/.linuxbrew/bin/brew'].some(existsSync) }, () => {
  const bin = mkdtempSync(join(tmpdir(), 'qa-empty-'));
  const dir = mkdtempSync(join(tmpdir(), 'qa-req-'));
  const file = join(dir, 'req.json');
  writeFileSync(file, JSON.stringify({ command: 'codex', args: ['x'], cwd: dir, title: 'Codex', tool: 'codex' }));
  try {
    const r = spawnSync(process.execPath, [join(ROOT, 'desktop', 'run-tool.ts'), file], { input: '\n', encoding: 'utf8', env: { PATH: bin, HOME: dir, SHELL: '/bin/false' } });
    assert.match(r.stdout, /Node\.js is not installed/);
    assert.match(r.stdout, /https:\/\/nodejs\.org\/en\/download/);
    assert.match(r.stderr, /cannot install Node\.js/);
    assert.doesNotMatch(r.stdout, /Install .*\[y\/N\]/);
    assert.equal(r.status, 1);
  } finally {
    rmSync(bin, { recursive: true, force: true }); rmSync(dir, { recursive: true, force: true });
  }
});

test('terminal tabs start only the chosen tool, in the framework root, with the prompt as one argument', { skip: process.platform === 'win32' }, () => {
  const bin = mkdtempSync(join(tmpdir(), 'qa-bin-'));
  writeFileSync(join(bin, 'claude'), '#!/bin/sh\n', { mode: 0o755 });
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  try {
    const specs: TermSpec[] = [];
    const r = launchInTerminal('claude', "it's $(rm -rf ~)\nação", '/home/u/qa', (spec) => { specs.push(spec); return 't7'; });
    assert.deepEqual(r.terminal, { id: 't7', title: 'Claude Code', tool: 'claude' });
    const plugins = pluginArgs('claude', '/home/u/qa');
    // The prompt after "--" (never read as an option); the tab is named after the tool.
    assert.deepEqual(specs, [{ file: 'claude', args: [...plugins, '--', "it's $(rm -rf ~) ação"], cwd: '/home/u/qa', title: 'Claude Code', tool: 'claude' }] as TermSpec[]);
    launchInTerminal('claude', '', '/home/u/qa', (spec) => { specs.push(spec); return 't8'; }); // "+" menu: the tool alone
    assert.deepEqual(specs[1], { file: 'claude', args: plugins, cwd: '/home/u/qa', title: 'Claude Code', tool: 'claude' });
    assert.throws(() => launchInTerminal('vscode', 'x', '/home/u/qa', () => 'never'), /does not run in a terminal/);
  } finally {
    process.env.PATH = path;
    rmSync(bin, { recursive: true, force: true });
  }
});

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

  const b64 = Buffer.from(png).toString('base64');
  const jpg = Buffer.from('ffd8ffe0', 'hex').toString('base64');
  writeFileSync(join(project, 'inbox', 'ev', 'old.md'), `a ![one](data:image/png;base64,${b64}) b\n\n![two](data:image/jpeg;base64,${jpg} "w=320 center")\n![svg](data:image/svg+xml;base64,AA==)\n`);
  assert.deepEqual(service.extractDocImages('acme', 'inbox/ev/old.md'), { extracted: 2 });
  const text = readFileSync(join(project, 'inbox', 'ev', 'old.md'), 'utf8');
  const [one, two] = [...text.matchAll(/\]\((images\/[^) ]+)/g)].map((m) => m[1]);
  assert.match(text, /^a !\[one\]\(images\/print-[\d-]+\.png\) b\n\n!\[two\]\(images\/print-[\d-]+\.jpg "w=320 center"\)\n!\[svg\]\(data:image\/svg\+xml;base64,AA==\)\n$/);
  assert.deepEqual(readFileSync(join(project, 'inbox', 'ev', one)), Buffer.from(png));
  assert.deepEqual(readFileSync(join(project, 'inbox', 'ev', two)), Buffer.from(jpg, 'base64'));
  assert.deepEqual(service.extractDocImages('acme', 'inbox/ev/old.md'), { extracted: 0 });
  // Saving goes through a temporary file that does not stay behind.
  service.writeFile('acme', 'inbox/ev/old.md', 'new text\n');
  assert.equal(readFileSync(join(project, 'inbox', 'ev', 'old.md'), 'utf8'), 'new text\n');
  assert.deepEqual(readdirSync(join(project, 'inbox', 'ev')).filter((name) => name.endsWith('.tmp')), []);
});

test('Settings › General: the pictures folder, the export folder and the language of new projects', async () => {
  const project = join(root, 'workspace', 'projects', 'acme');
  const prefsFile = join(root, 'workspace', 'preferences.json');
  try {
    assert.equal(service.preferences().imagesFolder, 'images');
    service.setPreference('imagesFolder', 'Evidências');
    mkdirSync(join(project, 'inbox', 'pf'), { recursive: true });
    writeFileSync(join(project, 'inbox', 'pf', 'doc.md'), '# Doc\n');
    const saved = service.saveDocImage('acme', 'inbox/pf/doc.md', new Uint8Array(Buffer.from('89504e470d0a1a0a', 'hex')), 'image/png');
    assert.match(saved, /^Evid%C3%AAncias\/print-\d{14}\.png$/); // a Markdown link: the folder is encoded
    assert.ok(existsSync(join(project, 'inbox', 'pf', 'Evidências', saved.split('/')[1])));
    // The UI never sends a path: the export folder comes from the system's dialog (or is cleared).
    assert.throws(() => service.setPreference('exportFolder', 'C:/anything'), /dialog/);
    assert.equal(service.setPreference('exportFolder', '').exportFolder, '');
    assert.throws(() => service.setPreference('imagesFolder', '../out'));
    service.setPreference('deliverableLanguage', 'Spanish');
    const created = service.createProject('Idioma Preferido');
    assert.equal(JSON.parse(readFileSync(join(root, 'workspace', 'projects', created.id, 'project.json'), 'utf8')).deliverableLanguage, 'Spanish');
    rmSync(join(root, 'workspace', 'projects', created.id), { recursive: true, force: true });
  } finally { rmSync(prefsFile, { force: true }); }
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

test('installer framework sync refreshes framework files and never touches workspace/', () => {
  const bundled = mkdtempSync(join(tmpdir(), 'qa-bundle-'));
  const target = mkdtempSync(join(tmpdir(), 'qa-installed-'));
  try {
    mkdirSync(join(bundled, 'skills', 'a'), { recursive: true });
    writeFileSync(join(bundled, 'skills', 'a', 'SKILL.md'), 'v1');
    writeFileSync(join(bundled, 'AGENTS.md'), 'agents v1');
    mkdirSync(join(bundled, 'workspace'), { recursive: true });
    writeFileSync(join(bundled, 'workspace', 'README.md'), 'readme');

    assert.deepEqual(syncFramework(bundled, target), { changed: true, skipped: [] });
    assert.equal(readFileSync(join(target, 'skills', 'a', 'SKILL.md'), 'utf8'), 'v1');
    assert.equal(readFileSync(join(target, '.qa-framework-build'), 'utf8').trim(), frameworkId(bundled));
    assert.ok(existsSync(join(target, 'workspace', 'projects')));

    // The user's data, plus a stale framework file.
    mkdirSync(join(target, 'workspace', 'projects', 'p', 'runs'), { recursive: true });
    writeFileSync(join(target, 'workspace', 'projects', 'p', 'notes.md'), 'keep me');
    writeFileSync(join(target, 'skills', 'stale.md'), 'old');
    mkdirSync(join(target, 'skills', 'gone', 'deep'), { recursive: true });

    assert.equal(syncFramework(bundled, target).changed, false, 'same content: nothing to do');
    // The other installed copy (app or IDE extension) with the same framework does not redo it either.
    const twin = mkdtempSync(join(tmpdir(), 'qa-bundle-twin-'));
    cpSync(bundled, twin, { recursive: true });
    try { assert.equal(syncFramework(twin, target).changed, false, 'same content from another install'); }
    finally { rmSync(twin, { recursive: true, force: true }); }
    writeFileSync(join(bundled, 'skills', 'a', 'SKILL.md'), 'v2');
    assert.deepEqual(syncFramework(bundled, target), { changed: true, skipped: [] });
    assert.equal(readFileSync(join(target, 'skills', 'a', 'SKILL.md'), 'utf8'), 'v2');
    assert.equal(existsSync(join(target, 'skills', 'stale.md')), false);
    assert.equal(existsSync(join(target, 'skills', 'gone')), false);
    assert.equal(readFileSync(join(target, 'workspace', 'projects', 'p', 'notes.md'), 'utf8'), 'keep me');
  } finally {
    rmSync(bundled, { recursive: true, force: true });
    rmSync(target, { recursive: true, force: true });
  }
});

// What happened on 2026-11-19: an AI tool open in Documents/Moki held .agents/skills, deleting the folder failed with
// EPERM and the IDE extension did not start. A folder in use is now skipped, the rest refreshed, and tried again later.
test('installer framework sync skips a folder another program holds and finishes it on the next start', () => {
  const bundled = mkdtempSync(join(tmpdir(), 'qa-bundle-'));
  const target = mkdtempSync(join(tmpdir(), 'qa-installed-'));
  const held = join(target, '.agents', 'skills');
  let holder: ReturnType<typeof spawn> | null = null;
  try {
    mkdirSync(join(bundled, '.agents', 'skills', 'a'), { recursive: true });
    writeFileSync(join(bundled, '.agents', 'skills', 'a', 'SKILL.md'), 'v1');
    writeFileSync(join(bundled, 'AGENTS.md'), 'agents v1');
    assert.deepEqual(syncFramework(bundled, target).skipped, []);
    // The stale folder is held: on Windows by a process working in it, elsewhere by a read-only parent.
    mkdirSync(join(held, 'old'), { recursive: true });
    if (process.platform === 'win32') {
      holder = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { cwd: join(held, 'old'), stdio: 'ignore' });
      spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 500)']); // let it start in that folder
    } else chmodSync(held, 0o555);
    writeFileSync(join(bundled, 'AGENTS.md'), 'agents v2');
    writeFileSync(join(bundled, '.agents', 'skills', 'a', 'SKILL.md'), 'v2');

    const first = syncFramework(bundled, target);
    assert.equal(first.changed, true);
    assert.deepEqual(first.skipped, ['.agents/skills/old']);
    assert.equal(readFileSync(join(target, 'AGENTS.md'), 'utf8'), 'agents v2', 'the rest is refreshed');
    assert.equal(readFileSync(join(held, 'a', 'SKILL.md'), 'utf8'), 'v2');
    assert.notEqual(readFileSync(join(target, '.qa-framework-build'), 'utf8').trim(), frameworkId(bundled), 'not marked done');

    holder?.kill(); holder = null;
    if (process.platform !== 'win32') chmodSync(held, 0o755);
    for (let i = 0; i < 50 && syncFramework(bundled, target).skipped.length; i++) spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 100)']);
    assert.equal(existsSync(join(held, 'old')), false, 'released on the next start: removed');
    assert.equal(readFileSync(join(target, '.qa-framework-build'), 'utf8').trim(), frameworkId(bundled));
  } finally {
    holder?.kill();
    if (process.platform !== 'win32') try { chmodSync(held, 0o755); } catch { /* gone */ }
    rmSync(bundled, { recursive: true, force: true });
    rmSync(target, { recursive: true, force: true });
  }
});

test('installed copies keep the framework in QA_ROOT, the legacy folder or <Documents>/Moki', () => {
  const docs = mkdtempSync(join(tmpdir(), 'qa-docs-'));
  const saved = process.env.QA_ROOT;
  try {
    delete process.env.QA_ROOT;
    assert.equal(frameworkTarget(docs), join(docs, 'Moki'));
    mkdirSync(join(docs, 'Quality Agents'));
    assert.equal(frameworkTarget(docs), join(docs, 'Quality Agents'));
    process.env.QA_ROOT = join(docs, 'custom');
    assert.equal(frameworkTarget(docs), join(docs, 'custom'));
  } finally {
    if (saved === undefined) delete process.env.QA_ROOT; else process.env.QA_ROOT = saved;
    rmSync(docs, { recursive: true, force: true });
  }
});

test('installer framework sync rejects Git checkouts and worktrees before touching their files', () => {
  const temp = mkdtempSync(join(tmpdir(), 'qa-git-sync-'));
  try {
    const bundled = join(temp, 'bundled');
    mkdirSync(join(bundled, '.agents'), { recursive: true });
    writeFileSync(join(bundled, '.agents', 'installed.md'), 'installer content');
    for (const kind of ['clone', 'worktree']) {
      const checkout = join(temp, kind);
      mkdirSync(join(checkout, '.agents'), { recursive: true });
      if (kind === 'clone') mkdirSync(join(checkout, '.git'));
      else writeFileSync(join(checkout, '.git'), 'gitdir: ../clone/.git/worktrees/test\n');
      const tracked = join(checkout, '.agents', 'tracked.md');
      writeFileSync(tracked, 'repository content');

      const nested = join(checkout, 'nested');
      assert.throws(() => syncFramework(bundled, checkout), /Git checkout/);
      assert.throws(() => syncFramework(bundled, nested), /Git checkout/);
      assert.equal(readFileSync(tracked, 'utf8'), 'repository content');
      assert.equal(existsSync(join(checkout, '.agents', 'installed.md')), false);
      assert.equal(existsSync(join(checkout, '.qa-framework-build')), false);
      assert.equal(existsSync(nested), false);
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test('installed copies sync separately from Git and keep the existing default workspace and registry', () => {
  const docs = realpathSync(mkdtempSync(join(tmpdir(), 'qa-split-workspace-')));
  try {
    const checkout = join(docs, 'Moki');
    const bundled = join(docs, 'bundled');
    const appData = join(docs, 'app-data');
    const fallback = join(appData, 'Moki', 'framework');
    const workspace = join(checkout, 'workspace');
    const client = join(checkout, 'workspaces', 'client');
    const registry = join(checkout, 'workspaces', 'workspaces.json');
    mkdirSync(join(checkout, '.git'), { recursive: true });
    mkdirSync(join(workspace, 'projects', 'existing'), { recursive: true });
    writeFileSync(join(workspace, 'projects', 'existing', 'project.json'), '{}');
    mkdirSync(client, { recursive: true });
    mkdirSync(bundled);
    writeFileSync(join(bundled, 'AGENTS.md'), 'installed framework');
    writeFileSync(join(checkout, 'AGENTS.md'), 'checkout framework');
    const savedRegistry = JSON.stringify({ active: 'client', defaultName: 'Existing workspace', list: [{ id: 'client', name: 'Client', path: client }] });
    writeFileSync(registry, savedRegistry);

    // ROOT is resolved at import time, after the installed app prepares the framework.
    const script = `
      import assert from 'node:assert/strict';
      import { join } from 'node:path';
      import { prepareInstalledFramework } from './desktop/framework.ts';
      const [bundled, docs, fallback, checkout, workspace, client] = process.argv.slice(1);
      const fallbackOverride = process.platform === 'win32' || process.platform === 'linux' ? undefined : fallback;
      assert.deepEqual(prepareInstalledFramework(bundled, docs, fallbackOverride), {});
      assert.deepEqual(prepareInstalledFramework(bundled, docs, fallbackOverride), {});
      assert.equal(process.env.QA_ROOT, fallback);
      assert.equal(process.env.QA_WORKSPACE_DATA_ROOT, checkout);
      const { ROOT, workspaceDir } = await import('./scripts/lib/repo.mjs');
      const { activeWorkspace, listWorkspaces, workspacesHome } = await import('./desktop/workspaces.ts');
      assert.equal(ROOT, fallback);
      assert.equal(workspacesHome(ROOT), join(checkout, 'workspaces'));
      assert.equal(workspaceDir(), workspace);
      assert.deepEqual(listWorkspaces(ROOT).map(({ id, name, path, projects }) => ({ id, name, path, projects })), [
        { id: 'default', name: 'Existing workspace', path: workspace, projects: 1 },
        { id: 'client', name: 'Client', path: client, projects: 0 },
      ]);
      assert.equal(activeWorkspace(ROOT).path, client);
      process.env.QA_WORKSPACE = client;
      assert.equal(workspaceDir(), client);
      const custom = join(docs, 'custom');
      process.env.QA_ROOT = custom;
      prepareInstalledFramework(bundled, docs, fallbackOverride);
      assert.equal(process.env.QA_ROOT, custom);
      assert.equal(process.env.QA_WORKSPACE_DATA_ROOT, undefined);
    `;
    const checked = spawnSync(process.execPath, ['--input-type=module', '--eval', script, '--', bundled, docs, fallback, checkout, workspace, client], {
      cwd: ROOT, encoding: 'utf8',
      env: { ...process.env, LOCALAPPDATA: appData, XDG_DATA_HOME: appData, QA_ROOT: '', QA_WORKSPACE: '', QA_WORKSPACE_DATA_ROOT: '' },
    });
    assert.equal(checked.status, 0, checked.stderr || checked.error?.message);
    assert.equal(readFileSync(join(fallback, 'AGENTS.md'), 'utf8'), 'installed framework');
    assert.equal(readFileSync(join(fallback, '.qa-framework-build'), 'utf8').trim(), frameworkId(bundled));
    assert.equal(readFileSync(join(checkout, 'AGENTS.md'), 'utf8'), 'checkout framework');
    assert.equal(readFileSync(registry, 'utf8'), savedRegistry);
    assert.equal(existsSync(join(fallback, 'workspaces', 'workspaces.json')), false);
  } finally {
    rmSync(docs, { recursive: true, force: true });
  }
});

test('UI requests run only service methods and return their errors as messages', async () => {
  const listed = await callService(service, 'projects', []);
  assert.ok(listed.ok);
  assert.ok((listed.value as { id: string }[]).some((p) => p.id === 'acme'));
  for (const method of ['nope', 'constructor', '__proto__', 'toString', 42, null]) {
    assert.deepEqual(await callService(service, method, []), { ok: false, error: 'Unknown action.' }, String(method));
  }
  const failed = await callService(service, 'run', ['nope', RUN]);
  assert.ok(!failed.ok && failed.error && failed.error !== 'Unknown action.');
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

test('workspaces: each one has its own projects; requests name a workspace outside the default', async () => {
  const outside = mkdtempSync(join(tmpdir(), 'qa-vault-'));
  let pick: string | null = outside;
  const svc = createService(root, { launch: (tool, prompt): LaunchResult => { launched.push({ tool, prompt }); return { opened: true, message: '' }; }, openFolder: () => {}, openPath: () => {}, pickFolder: async () => pick });
  try {
    const start = svc.workspaces();
    assert.equal(start.active, 'default');
    assert.deepEqual(start.list.map((w) => [w.id, w.isDefault]), [['default', true]]);
    const defaultProjects = (await svc.projects()).map((p) => p.id);
    assert.ok(defaultProjects.includes('acme'));

    const client = svc.createWorkspace('Cliente X');
    assert.equal(client.path, join(root, 'workspaces', 'cliente-x'));
    assert.equal(svc.workspaces().active, client.id);
    assert.deepEqual(await svc.projects(), [], 'a new workspace starts empty');
    assert.throws(() => svc.createWorkspace('Cliente X'), /already/);
    const made = svc.createProject('Portal');
    assert.ok(existsSync(join(client.path, 'projects', 'portal', 'project.json')));
    assert.ok(!existsSync(join(root, 'workspace', 'projects', 'portal')));
    writeFileSync(join(client.path, 'projects', 'portal', 'inbox', 'us.md'), '# US');
    const r = svc.launch({ project: made.id, activity: 'review', tool: 'print', files: ['us.md'], language: 'English', note: '' });
    const label = client.path.split(sep).join('/');
    assert.ok(r.prompt.includes(`Workspace folder: ${label}.`));
    assert.ok(r.prompt.includes(`${label}/projects/portal/inbox/us.md`));
    assert.throws(() => svc.readFile('acme', 'context/index.md'), /Unknown project/, 'projects of other workspaces are not reachable');

    const opened = await svc.openWorkspaceFolder();
    assert.equal(opened?.path, outside);
    assert.ok(existsSync(join(outside, 'projects')));
    assert.equal((await svc.openWorkspaceFolder())?.id, opened?.id, 'the same folder is not listed twice');
    pick = root;
    await assert.rejects(svc.openWorkspaceFolder(), /Moki folder itself/);

    assert.equal(svc.renameWorkspace('default', 'Principal').name, 'Principal');
    assert.throws(() => svc.forgetWorkspace('default'), /cannot be removed/);
    svc.forgetWorkspace(opened!.id);
    assert.ok(existsSync(join(outside, 'projects')), 'removing from the list keeps the folder');
    svc.selectWorkspace('default');
    assert.ok((await svc.projects()).some((p) => p.id === 'acme'));
    assert.doesNotMatch(svc.launch({ project: 'acme', activity: 'open', tool: 'print', files: [], language: 'English', note: '' }).prompt, /Workspace folder/);
  } finally {
    svc.selectWorkspace('default');
    rmSync(join(root, 'workspaces'), { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test('search: projects by name, files by name and text, filters by tag', async () => {
  const inbox = join(root, 'workspace', 'projects', 'acme', 'inbox');
  writeFileSync(join(inbox, 'renewal.md'), '# Story\n\nThe user renews the Loan before the due date.');
  try {
    assert.deepEqual(await service.search('', []), { projects: [], files: [], truncated: false }, 'nothing asked, nothing listed');
    assert.deepEqual((await service.search('acm', [])).projects.map((p) => p.id), ['acme']);
    const hit = (await service.search('LOAN', [])).files.find((f) => f.path === 'inbox/renewal.md');
    assert.ok(hit, 'content matches ignore case');
    assert.equal(hit.line, 3);
    assert.match(hit.snippet, /renews the Loan before/);
    assert.ok((await service.search('renewal', [])).files.some((f) => f.path === 'inbox/renewal.md'), 'file names match too');

    const tag = service.saveTag({ name: 'Emprestimos' });
    assert.deepEqual((await service.search('', [tag.id])).files, [], 'no file has the tag yet');
    service.setFileTags('acme', 'inbox/renewal.md', [tag.id]);
    assert.deepEqual((await service.search('', [tag.id])).files.map((f) => f.path), ['inbox/renewal.md']);
    assert.deepEqual((await service.search('', [tag.id])).projects, [], 'the project itself has no tag');
    assert.deepEqual((await service.search('story', [tag.id])).files.map((f) => f.path), ['inbox/renewal.md'], 'text and tag together');
    service.setProjectTags('acme', [tag.id]);
    assert.deepEqual((await service.search('', [tag.id])).projects.map((p) => p.id), ['acme']);
  } finally {
    service.setProjectTags('acme', []);
    rmSync(join(inbox, 'renewal.md'), { force: true });
    rmSync(join(root, 'workspace', 'projects', 'acme', 'tags.json'), { force: true });
    rmSync(join(root, 'workspace', 'tags.json'), { force: true });
  }
});

// ---- ArtCraft apps download (scripts/lib/core.ts CRAFT_APPS, desktop/craft-download.ts) ----

test('expanded search: prefixes distinguish projects, file names and contents', async () => {
  const inbox = join(root, 'workspace', 'projects', 'acme', 'inbox');
  const textFile = join(inbox, 'search-proof.txt');
  const otherFile = join(inbox, 'search-proof.png');
  const wordFile = join(inbox, 'search-proof.docx');
  const pdfFile = join(inbox, 'search-proof.pdf');
  const xlsxFile = join(inbox, 'search-proof.xlsx');
  writeFileSync(textFile, 'A distinctive phrase: quasarneedle');
  writeFileSync(otherFile, 'not an image');
  writeFileSync(wordFile, makeDocx());
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText('pdfuniqueneedle');
  writeFileSync(pdfFile, await pdf.save());
  const layout = JSON.parse(readFileSync(join(ROOT, 'skills', 'test-design', 'assets', 'test-cases.layout.json'), 'utf8'));
  writeFileSync(xlsxFile, buildXlsx(layout, { testCases: [{ source: 'spreadsheetuniqueneedle' }] }));
  try {
    assert.ok((await service.searchExpanded('projeto: acm', [])).projects.some((p) => p.id === 'acme'));
    assert.equal((await service.searchExpanded('projeto: acm', [])).files.length, 0);
    assert.ok((await service.searchExpanded('arquivo: search-proof', [])).files.some((f) => f.path.endsWith('.png')));
    assert.ok((await service.searchExpanded('conteudo: quasarneedle', [])).files.some((f) => f.path.endsWith('.txt')));
    assert.ok((await service.searchExpanded('conteudo: na caixa', [])).files.some((f) => f.path.endsWith('.docx')));
    assert.ok((await service.searchExpanded('conteudo: pdfuniqueneedle', [])).files.some((f) => f.path.endsWith('.pdf')));
    assert.ok((await service.searchExpanded('conteudo: spreadsheetuniqueneedle', [])).files.some((f) => f.path.endsWith('.xlsx')));
    assert.equal((await service.searchExpanded('conteudo: search-proof', [])).files.length, 0);
  } finally {
    rmSync(textFile, { force: true });
    rmSync(otherFile, { force: true });
    rmSync(wordFile, { force: true });
    rmSync(pdfFile, { force: true });
    rmSync(xlsxFile, { force: true });
  }
});

test('craft apps: fixed list with unique ids and a storytold repo', () => {
  assert.equal(CRAFT_APPS.length, 16);
  assert.equal(CRAFT_APPS[0].id, 'artcraft-launcher');
  assert.equal(new Set(CRAFT_APPS.map((a) => a.id)).size, CRAFT_APPS.length);
  for (const a of CRAFT_APPS) assert.match(a.repo, /^storytold\/[a-z-]+$/);
});

test('craft apps: Linux package family from os-release', () => {
  const fam = linuxPackageFamily;
  assert.equal(fam('ID=fedora\nVERSION_ID=44'), 'rpm');
  assert.equal(fam('NAME="Rocky Linux"\nID="rocky"\nID_LIKE="rhel centos fedora"'), 'rpm');
  assert.equal(fam('ID=opensuse-tumbleweed\nID_LIKE="opensuse suse"'), 'rpm');
  assert.equal(fam('ID=ubuntu\nID_LIKE=debian'), 'deb');
  assert.equal(fam('ID=linuxmint\nID_LIKE="ubuntu debian"'), 'deb');
  assert.equal(fam('ID=arch'), '');
  assert.equal(fam(''), '');
  assert.equal(fam("ID='debian'"), 'deb');
});

test('craft apps: the files for each system, recommended first, and exact names only', () => {
  const ends = craftAssetEndings;
  assert.deepEqual(ends('win32', 'x64', ''), ['windows-x64.msi', 'windows-x64-portable.zip']);
  assert.deepEqual(ends('win32', 'arm64', ''), ['windows-arm64.msi', 'windows-arm64-portable.zip']);
  assert.deepEqual(ends('win32', 'ia32', ''), ['windows-x86.msi', 'windows-x86-portable.zip']);
  assert.deepEqual(ends('darwin', 'arm64', ''), ['macos-universal.dmg']);
  assert.deepEqual(ends('linux', 'x64', 'rpm'), ['linux-x86_64.rpm', 'linux-x86_64.AppImage', 'linux-x86_64.tar.gz']);
  assert.deepEqual(ends('linux', 'arm64', 'deb'), ['linux-aarch64.deb', 'linux-aarch64.AppImage', 'linux-aarch64.tar.gz']);
  assert.deepEqual(ends('linux', 'riscv64', ''), ['linux-riscv64.AppImage', 'linux-riscv64.tar.gz']);
  assert.deepEqual(ends('freebsd', 'x64', ''), []);
  assert.deepEqual(ends('linux', 'ppc64', 'rpm'), []);
  const app = CRAFT_APPS[1]; // wordcraft
  const assets = ['wordcraft-1.0.0-linux-x86_64.tar.gz', 'wordcraft-cli-1.0.0-linux-x86_64.AppImage', 'wordcraft-1.0.0-linux-x86_64.deb', 'wordcraft-1.0.0-linux-x86_64.rpm', 'wordcraft-1.0.0-windows-x86.msi'].map((name) => ({ name }));
  const names = (v: string, p: string, a: string, f: string) => pickCraftAssets(app, v, assets, p, a, f).map((x) => x.name);
  assert.deepEqual(names('1.0.0', 'linux', 'x64', 'rpm'), ['wordcraft-1.0.0-linux-x86_64.rpm', 'wordcraft-1.0.0-linux-x86_64.tar.gz']); // .deb never for rpm; cli does not match
  assert.deepEqual(names('1.0.0', 'linux', 'x64', ''), ['wordcraft-1.0.0-linux-x86_64.tar.gz']);
  assert.deepEqual(names('1.0.0', 'win32', 'x64', ''), []); // no x64 -> x86 fallback
  assert.deepEqual(names('2.0.0', 'linux', 'x64', 'rpm'), []);
  assert.deepEqual(names('1.0.0', 'darwin', 'arm64', ''), []);
});

{
  const BODY = Buffer.from('pretend installer');
  const SHA = createHash('sha256').update(BODY).digest('hex');
  const app = CRAFT_APPS.find((a) => a.id === 'wordcraft')!;
  const NAME = 'wordcraft-1.2.3-linux-x86_64.AppImage';
  const system = { platform: 'linux', arch: 'x64', family: '' };
  type Opts = { status?: number; digest?: string | null; sums?: string | null; body?: Buffer; tag?: string; assets?: string[]; throws?: Error };
  const release = (o: Opts) => ({
    tag_name: o.tag ?? 'v1.2.3',
    assets: [...(o.assets ?? [NAME]), ...(o.sums !== undefined && o.sums !== null ? ['SHA256SUMS.txt'] : [])]
      .map((name) => ({ name, size: BODY.length, ...(name === NAME && o.digest !== null ? { digest: `sha256:${o.digest ?? SHA}` } : {}) })),
  });
  const calls: string[] = [];
  const fakeFetch = (o: Opts = {}) => (async (url: string | URL | Request) => {
    const u = String(url);
    calls.push(u);
    if (o.throws) throw o.throws;
    if (o.status) return new Response('x', { status: o.status });
    if (u.endsWith('/releases/latest')) return Response.json(release(o));
    if (u.endsWith('/SHA256SUMS.txt')) return new Response(o.sums ?? '');
    return new Response(o.body ?? BODY);
  }) as typeof fetch;
  const dir = mkdtempSync(join(tmpdir(), 'qa-craft-'));
  after(() => rmSync(dir, { recursive: true, force: true }));
  const mk = (o: Opts = {}, save: string | null = join(dir, NAME)) => {
    const dialogs: string[] = [];
    const revealed: string[] = [];
    const svc = createService(root, {
      launch: () => ({ opened: true, message: 'fake' }), openFolder: () => {}, openPath: () => {}, fetch: fakeFetch(o), craftSystem: system,
      reveal: (p) => { revealed.push(p); }, saveFile: async (n, e, title) => { dialogs.push(`${n}|${e}|${title}`); return save; },
    });
    return { svc, dialogs, revealed };
  };

  test('craft download: lists the 16 apps and shows what would be downloaded', async () => {
    const { svc } = mk();
    assert.equal(svc.craftApps().length, 16);
    assert.deepEqual(svc.craftApps()[0], { id: 'artcraft-launcher', label: 'ArtCraft Launcher' });
    const info = await svc.craftDownloadInfo('wordcraft');
    assert.deepEqual(info, { id: 'wordcraft', label: 'WordCraft', tag: 'v1.2.3', page: 'https://github.com/storytold/wordcraft/releases/tag/v1.2.3',
      options: [{ file: NAME, size: BODY.length, url: `https://github.com/storytold/wordcraft/releases/download/v1.2.3/${NAME}` }] });
    await assert.rejects(svc.craftDownloadInfo('solidcraft'), /Unknown app/);
    await assert.rejects(svc.craftDownloadInfo('../x'), /Unknown app/);
  });

  test('craft download: GitHub digest verifies and the folder is revealed', async () => {
    const { svc, dialogs, revealed } = mk();
    const r = await svc.craftDownload('wordcraft', 'v1.2.3', NAME);
    assert.deepEqual(r, { path: join(dir, NAME), sha256: SHA });
    assert.deepEqual(readFileSync(join(dir, NAME)), BODY);
    assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith('.part')), []);
    assert.deepEqual(revealed, [join(dir, NAME)]);
    assert.deepEqual(dialogs, ['wordcraft-1.2.3-linux-x86_64|AppImage|Save WordCraft']);
    rmSync(join(dir, NAME));
  });

  test('craft download: SHA256SUMS.txt is used when there is no digest', async () => {
    const { svc } = mk({ digest: null, sums: `${'0'.repeat(64)}  other.deb\n${SHA} *${NAME}\n` });
    assert.equal((await svc.craftDownload('wordcraft', 'v1.2.3', NAME))?.sha256, SHA);
    rmSync(join(dir, NAME));
  });

  test('craft download: no digest and no listed checksum is refused before the dialog', async () => {
    for (const o of [{ digest: null }, { digest: null, sums: `${SHA}  other.deb\n` }] as Opts[]) {
      const { svc, dialogs } = mk(o);
      await assert.rejects(svc.craftDownload('wordcraft', 'v1.2.3', NAME), /publishes no SHA-256 for wordcraft-1\.2\.3-linux-x86_64\.AppImage/);
      assert.deepEqual(dialogs, []);
    }
  });

  test('craft download: a hash that does not match removes the file', async () => {
    const { svc } = mk({ body: Buffer.from('tampered') });
    await assert.rejects(svc.craftDownload('wordcraft', 'v1.2.3', NAME), /Integrity check failed for .* The file was removed/);
    assert.deepEqual(readdirSync(dir), []);
  });

  test('craft download: GitHub errors and no network say what to do', async () => {
    const msg = async (o: Opts) => (await mk(o).svc.craftDownloadInfo('wordcraft').then(() => '', (e: Error) => e.message));
    assert.equal(await msg({ status: 404 }), 'WordCraft has no published release yet. See https://github.com/storytold/wordcraft/releases.');
    assert.match(await msg({ status: 403 }), /limiting requests/);
    assert.match(await msg({ status: 429 }), /limiting requests/);
    assert.match(await msg({ status: 503 }), /unavailable right now \(503\)/);
    assert.match(await msg({ throws: new TypeError('fetch failed') }), /Could not reach GitHub \(api\.github\.com\)/);
    assert.match(await msg({ throws: Object.assign(new Error('t'), { name: 'TimeoutError' }) }), /did not answer in time/);
  });

  test('craft download: no file for this system, and unsafe names are ignored', async () => {
    await assert.rejects(mk({ assets: ['wordcraft-1.2.3-windows-x64.msi'] }).svc.craftDownloadInfo('wordcraft'), /WordCraft v1\.2\.3 has no file for linux x64\. See https:\/\/github\.com\/storytold\/wordcraft\/releases\/tag\/v1\.2\.3\./);
    await assert.rejects(mk({ assets: [`../${NAME}`, `x/${NAME}`, `..`] }).svc.craftDownloadInfo('wordcraft'), /no file for linux x64/);
    await assert.rejects(mk({ tag: '../v1' }).svc.craftDownloadInfo('wordcraft'), /no published release/);
  });

  test('craft download: Fedora is offered rpm first, AppImage second, never deb or unknown names', async () => {
    const RPM = 'wordcraft-1.2.3-linux-x86_64.rpm';
    const DEB = 'wordcraft-1.2.3-linux-x86_64.deb';
    const fedora = { ...system, family: 'rpm' };
    const all = { assets: [NAME, DEB, RPM] };
    const mkF = (o: Opts) => createService(root, {
      launch: () => ({ opened: true, message: 'fake' }), openFolder: () => {}, openPath: () => {}, fetch: fakeFetch(o), craftSystem: fedora,
      reveal: () => {}, saveFile: async () => join(dir, RPM),
    });
    const info = await mkF({ ...all, digest: null, sums: `${SHA}  ${RPM}\n` }).craftDownloadInfo('wordcraft');
    assert.deepEqual(info.options.map((o: { file: string }) => o.file), [RPM, NAME]);
    const svc = mkF({ ...all, digest: null, sums: `${SHA}  ${RPM}\n` });
    assert.equal((await svc.craftDownload('wordcraft', 'v1.2.3', RPM))?.path, join(dir, RPM));
    rmSync(join(dir, RPM));
    await assert.rejects(svc.craftDownload('wordcraft', 'v1.2.3', DEB), /wordcraft-1\.2\.3-linux-x86_64\.deb is not available for this system in v1\.2\.3\. Review the download again\./);
    await assert.rejects(svc.craftDownload('wordcraft', 'v1.2.3', 'evil.sh'), /evil\.sh is not available/);
    assert.deepEqual(readdirSync(dir), []);
  });

  test('craft download: a newer release after the review, and a cancelled dialog', async () => {
    const { svc, dialogs } = mk({ tag: 'v1.2.4', assets: ['wordcraft-1.2.4-linux-x86_64.AppImage'] });
    await assert.rejects(svc.craftDownload('wordcraft', 'v1.2.3', NAME), /A newer release of WordCraft came out \(v1\.2\.4\)\. Review the download again\./);
    assert.deepEqual(dialogs, []);
    calls.length = 0;
    assert.equal(await mk({}, null).svc.craftDownload('wordcraft', 'v1.2.3', NAME), null);
    assert.deepEqual(calls.filter((u) => u.includes('/releases/download/')), []); // nothing fetched after cancel
    assert.deepEqual(readdirSync(dir), []);
  });

  test('craft download: the URL is built by Moki, the extension is added, a failed write leaves nothing', async () => {
    calls.length = 0;
    const { svc } = mk({}, join(dir, 'chosen'));
    assert.equal((await svc.craftDownload('wordcraft', 'v1.2.3', NAME))?.path, join(dir, 'chosen.AppImage'));
    assert.ok(calls.includes(`https://github.com/${app.repo}/releases/download/v1.2.3/${NAME}`));
    rmSync(join(dir, 'chosen.AppImage'));
    await assert.rejects(mk({}, join(dir, 'missing', NAME)).svc.craftDownload('wordcraft', 'v1.2.3', NAME), /Could not save in .*missing: the folder does not exist/);
    assert.deepEqual(readdirSync(dir), []);
  });
}

// Settings › My AIs: where each AI is and its version, and the Moki extension of the app's version in the editors.
{
  const BODY = Buffer.from('pretend vsix');
  const SHA = createHash('sha256').update(BODY).digest('hex');
  const NAME = 'moki-9.9.9.vsix'; // the fixture's package.json is 9.9.9
  const found = { claude: true, codex: false, 'cursor-agent': false, gemini: false, antigravity: false, cursor: false, vscode: true, chat: true, print: true };
  const mk = (digest: string | null = SHA, takes = true) => { // takes: the editor really keeps what it installs
    const runs: string[][] = [];
    const urls: string[] = [];
    let extension = '';
    const svc = createService(root, {
      ...noLaunch,
      detectTools: () => found as Record<ToolKey, boolean>,
      which: (command) => `/bin/${command}`,
      fetch: (async (url: string | URL | Request) => {
        const u = String(url);
        urls.push(u);
        if (u.endsWith('/releases/tags/v9.9.9')) return Response.json({ tag_name: 'v9.9.9', assets: [{ name: NAME, size: BODY.length, ...(digest ? { digest: `sha256:${digest}` } : {}) }] });
        return new Response(BODY);
      }) as typeof fetch,
      runCommand: async (command, args) => {
        runs.push([command, ...args]);
        if (args[0] === '--version') return command === 'claude' ? '2.1.0 (Claude Code)\n' : '1.99.0\nabc123\n';
        if (args[0] === '--list-extensions') return `ms-python.python@2026.1.0\n${extension}`;
        if (args[0] === '--install-extension') {
          if (!readFileSync(args[1]).equals(BODY)) return null;
          if (takes) extension = 'orsi88.moki@9.9.9';
          return 'Extension installed.';
        }
        return '';
      },
    });
    return { svc, runs, urls };
  };

  test('my AIs: path and version of the installed tools, nothing run for the missing ones', async () => {
    const { svc, runs } = mk();
    const list = await svc.aiTools();
    assert.deepEqual(list.map((s) => s.id), ['claude', 'codex', 'cursor-agent', 'gemini', 'antigravity', 'cursor', 'vscode']);
    assert.deepEqual(list.find((s) => s.id === 'claude'), { id: 'claude', available: true, path: '/bin/claude', version: '2.1.0 (Claude Code)', extension: '' });
    assert.deepEqual(list.find((s) => s.id === 'codex'), { id: 'codex', available: false, path: '', version: '', extension: '' });
    assert.deepEqual(list.find((s) => s.id === 'vscode'), { id: 'vscode', available: true, path: '/bin/code', version: '1.99.0', extension: '' });
    assert.ok(runs.every(([command]) => command === 'claude' || command === 'code'));
    const info = (await svc.integrations()).find((t) => t.id === 'vscode');
    assert.equal(info?.download, 'https://code.visualstudio.com/Download');
    assert.equal(info?.mokiExtension, 'supported');
  });

  test('my AIs: the Moki extension of the app version is downloaded, verified, installed and the editor opens', async () => {
    const { svc, runs, urls } = mk();
    const r = await svc.installMokiExtension('vscode', 'acme');
    assert.deepEqual(r, { version: '9.9.9', folder: root, installed: true });
    assert.ok(urls[0].endsWith('/repos/Orsi88/moki/releases/tags/v9.9.9'));
    assert.ok(urls.includes(`https://github.com/Orsi88/moki/releases/download/v9.9.9/${NAME}`));
    const install = runs.find((a) => a[1] === '--install-extension');
    assert.deepEqual(install?.slice(0, 2), ['code', '--install-extension']);
    assert.equal(install?.[3], '--force');
    assert.equal(existsSync(install![2]), false); // the download is removed
    assert.ok(runs.some((a) => a[0] === 'code' && a[1] === root));
    // Then the extension's view in that window, with the project picked: its icon is there without searching.
    const opened = runs.findIndex((a) => a[0] === 'code' && a[1] === root);
    assert.deepEqual(runs[opened + 1], ['code', '--open-url', 'vscode://orsi88.moki/open?project=acme']);
    assert.equal((await svc.aiTools()).find((s) => s.id === 'vscode')?.extension, '9.9.9');
  });

  test('IDE shortcut installs once and reuses the matching companion on later opens', async () => {
    const { svc, runs, urls } = mk();
    await svc.openMokiInEditor('vscode', 'acme');
    const downloads = urls.length;
    await svc.openMokiInEditor('vscode', 'acme');
    assert.equal(urls.length, downloads);
    assert.equal(runs.filter((a) => a[1] === '--install-extension').length, 1);
    assert.equal(runs.filter((a) => a[0] === 'code' && a[1] === root).length, 2);
    await assert.rejects(svc.openMokiInEditor('../code', 'acme'), /does not take/);
  });

  test('IDE shortcut: an install the editor does not keep is reported, and the editor is not opened as if ready', async () => {
    const { svc, runs } = mk(SHA, false);
    await assert.rejects(svc.openMokiInEditor('vscode', 'acme'), /did not take the Moki extension 9\.9\.9 \(it lists none\)/);
    assert.equal(runs.filter((a) => a[1] === '--install-extension').length, 1);
    assert.ok(!runs.some((a) => a[0] === 'code' && a[1] === root));
  });

  test('my AIs: only installed editors that take the extension, and only a vsix GitHub vouches for', async () => {
    const { svc, runs } = mk();
    await assert.rejects(svc.installMokiExtension('claude'), /does not take the Moki extension/);
    await assert.rejects(svc.installMokiExtension('../x'), /does not take the Moki extension/);
    await assert.rejects(svc.installMokiExtension('cursor'), /not installed on this computer/);
    await assert.rejects(svc.installMokiExtension('vscode', 'nope'));
    const bad = mk(null);
    await assert.rejects(bad.svc.installMokiExtension('vscode'), /publishes no SHA-256 for moki-9\.9\.9\.vsix/);
    const wrong = mk('0'.repeat(64));
    await assert.rejects(wrong.svc.installMokiExtension('vscode'), /Integrity check failed/);
    assert.deepEqual([...runs, ...bad.runs, ...wrong.runs].filter((a) => a[1] === '--install-extension'), []);
  });

  test('my AIs: in a checkout, the vsix built in release/ is installed without downloading', async () => {
    mkdirSync(join(root, 'release'), { recursive: true });
    writeFileSync(join(root, 'release', NAME), BODY);
    try {
      const { svc, urls, runs } = mk();
      await svc.installMokiExtension('vscode');
      assert.deepEqual(urls, []);
      assert.ok(runs.some((a) => a[1] === '--install-extension' && a[2] === join(root, 'release', NAME)));
      assert.ok(existsSync(join(root, 'release', NAME))); // the built one stays
    } finally { rmSync(join(root, 'release'), { recursive: true, force: true }); }
  });
}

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

test('set up: a skill or an agent dragged from the panel is accepted only by a terminal of its own project, and only as { kind, name }', () => {
  const skill = { project: 'p1', kind: 'skill', name: 'qa-orchestrator' } as const;
  assert.deepEqual(parseItem(itemPayload(skill)), skill);
  assert.equal(parseItem('not json'), null);
  assert.equal(parseItem(JSON.stringify({ ...skill, kind: 'file' })), null, 'only skills and agents');
  assert.equal(parseItem(JSON.stringify({ ...skill, name: '' })), null);
  assert.equal(parseItem(JSON.stringify({ kind: 'agent', name: 'x' })), null, 'a project is required');
  assert.equal(parseItem('null'), null);
  assert.equal(acceptsItem([ITEM_DRAG], 'p1', skill), true);
  assert.equal(acceptsItem([ITEM_DRAG], 'p2', skill), false, 'another project');
  assert.equal(acceptsItem(['Files'], 'p1', skill), false, 'files from the computer are not ours');
  assert.equal(acceptsItem([ITEM_DRAG], 'p1', null), false, 'nothing is being dragged from the panel');
  // The drop sends only the target: any extra field of the data (a path, free text) is dropped here and refused by the service.
  assert.deepEqual(droppedItem(JSON.stringify({ ...skill, path: '/etc/passwd', text: 'run it' }), 'p1'), { kind: 'skill', name: 'qa-orchestrator' });
  assert.equal(droppedItem(itemPayload(skill), 'p2'), null);
  assert.equal(droppedItem('', 'p1'), null);
});

// Finding the AI tools: no detectTools fake, so the real PATH lookup runs, kept 30 s by the service.
test('my AIs: tools are found through PATH, kept while it is the same, and aiTools looks again', async () => {
  const bin = mkdtempSync(join(tmpdir(), 'qa-tools-'));
  const savedPath = process.env.PATH;
  const exe = join(bin, process.platform === 'win32' ? 'claude.cmd' : 'claude');
  writeFileSync(exe, '#!/bin/sh\nexit 0\n');
  chmodSync(exe, 0o755);
  process.env.PATH = bin;
  try {
    const svc = createService(root, { ...noLaunch, runCommand: async () => '1.0.0\n' });
    const claude = async () => (await svc.integrations()).find((t) => t.id === 'claude')?.available;
    assert.equal(await claude(), true);
    assert.equal((await svc.integrations()).find((t) => t.id === 'codex')?.available, false);
    rmSync(exe);
    assert.equal(await claude(), true, 'kept: the folder is not scanned again within 30 s');
    assert.equal((await svc.aiTools()).find((t) => t.id === 'claude')?.available, false, 'aiTools forgets and looks again');
    assert.equal(await claude(), false);
    writeFileSync(exe, '#!/bin/sh\nexit 0\n');
    chmodSync(exe, 0o755);
    assert.equal(await claude(), false, 'still kept');
    process.env.PATH = `${bin}${process.platform === 'win32' ? ';' : ':'}${tmpdir()}`; // a new PATH is a new lookup
    assert.equal(await claude(), true);
  } finally { process.env.PATH = savedPath; rmSync(bin, { recursive: true, force: true }); }
});

test('my AIs: the + menu asks for a fresh look, and integrations() without it keeps the cache', async () => {
  const bin = mkdtempSync(join(tmpdir(), 'qa-tools-'));
  const savedPath = process.env.PATH;
  const exe = join(bin, process.platform === 'win32' ? 'claude.cmd' : 'claude');
  process.env.PATH = bin;
  let reads = 0;
  try {
    // The PATH read installs the tool: it appears after the app started, outside Moki.
    const svc = createService(root, { ...noLaunch, fixPath: () => { reads++; writeFileSync(exe, '#!/bin/sh\nexit 0\n'); chmodSync(exe, 0o755); } });
    const claude = async (fresh?: boolean) => (await svc.integrations(fresh)).find((t) => t.id === 'claude')?.available;
    assert.equal(await claude(), false);
    assert.equal(await claude(false), false, 'not fresh: cached, the PATH is not read');
    assert.equal(reads, 0);
    assert.equal(await claude(true), true, 'fresh: the PATH is read again and the cache forgotten');
    assert.equal(reads, 1);
    assert.equal(await claude('yes' as unknown as boolean), true, 'only true asks for a fresh read');
    assert.equal(reads, 1);
  } finally { process.env.PATH = savedPath; rmSync(bin, { recursive: true, force: true }); }
});

test('my AIs: Copy diagnostic lists where each command was looked for, and copies it', async () => {
  const copied: string[] = [];
  let reads = 0;
  const svc = createService(root, { ...noLaunch, fixPath: () => { reads++; }, which: (c) => (c === 'claude' ? '/opt/bin/claude' : null), copy: (text) => { copied.push(text); } });
  const text = await svc.toolDiagnostic();
  assert.equal(reads, 1, 'the PATH is read again first');
  assert.match(text, /claude: \/opt\/bin\/claude/);
  assert.match(text, /codex: not found/);
  assert.match(text, /node: not found/);
  assert.match(text, /Folders searched/);
  assert.deepEqual(copied, [text]);
});

test('an activity effort level goes to the AI as its own flag; an AI without one starts with its default', () => {
  const sent: { tool: ToolKey; extra: string[] }[] = [];
  const svc = createService(root, { launch: (tool, _p, _r, _pl, extra = []) => { sent.push({ tool, extra }); return { opened: true, message: '' }; }, openFolder: () => {}, openPath: () => {} });
  assert.throws(() => svc.saveActivity({ label: 'Deep', description: '', category: '', kind: 'prompt', target: '', files: 'none', note: '', tags: [], template: 'Think.', effort: 'huge' }), /effort/);
  const own = svc.saveActivity({ label: 'Deep think', description: '', category: '', kind: 'prompt', target: '', files: 'none', note: '', tags: [], template: 'Think hard.', effort: 'max' });
  try {
    assert.equal(own.effort, 'max');
    const req = { project: 'acme', activity: own.id, files: [], language: 'English', note: '' };
    for (const tool of ['claude', 'codex', 'gemini']) svc.launch({ ...req, tool });
    const flags = (tool: string) => sent.find((s) => s.tool === tool)!.extra.slice(-2);
    assert.deepEqual(flags('claude'), ['--effort', 'max']);
    assert.deepEqual(flags('codex'), ['-c', 'model_reasoning_effort="high"'], 'Codex has no max');
    assert.ok(!sent.find((s) => s.tool === 'gemini')!.extra.some((a) => /effort/.test(a)));
    sent.length = 0;
    svc.launch({ ...req, activity: 'review', files: ['us-1.md'], tool: 'claude' });
    assert.ok(!sent[0].extra.includes('--effort'), 'no effort set: the AI default');
  } finally { svc.deleteActivity(own.id); }
});

test('files mentioned with @ go as context: the project files and the linked folder code, checked like the panel ▶', async () => {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'qa-mention-')));
  mkdirSync(join(repo, 'src'), { recursive: true });
  writeFileSync(join(repo, 'src', 'cart.ts'), 'export const total = 1;');
  writeFileSync(join(repo, 'src', 'keys.ts'), `const key = "${'AKIA'}${'ABCDEFGHIJKLMNOP'}";`); // split: the repository's own secret check
  writeFileSync(join(repo, 'src', 'logo.png'), 'png');
  const svc = createService(root, { launch: () => ({ opened: true, message: '' }), openFolder: () => {}, openPath: () => {}, pickFolder: async () => repo });
  try {
    await svc.pickFolder();
    const made = svc.createProject('Mention shop', 'minimal', repo, []);
    const req = { project: made.id, activity: 'open', tool: 'print', files: [], language: 'English', note: 'see @@folder/src/cart.ts' };
    const { prompt } = svc.launch({ ...req, context: ['@folder/src/cart.ts'] });
    assert.match(prompt, new RegExp(`Files I point you to as context for this request[^.]*: ${repo.split(sep).join('/')}/src/cart\\.ts\\.`));
    assert.doesNotMatch(svc.launch(req).prompt, /Files I point you to/);
    assert.throws(() => svc.launch({ ...req, context: ['@folder/src/keys.ts'] }), /credential/);
    assert.throws(() => svc.launch({ ...req, context: ['@folder/src/logo.png'] }), /cannot be used this way/);
    assert.throws(() => svc.launch({ ...req, context: ['@folder/../secret.txt'] }), ServiceError);
    assert.throws(() => svc.launch({ ...req, context: Array.from({ length: 21 }, (_, i) => `f${i}.md`) }), /at most 20/);
    rmSync(join(root, 'workspace', 'projects', made.id), { recursive: true, force: true });
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('operations run without the window: steps start out of sight, their terminal closes when done; roles name the steps; a stopped step is accepted, the operation ended with its final deliverable', () => {
  let n = 0;
  const alive = new Set<string>();
  const killed: string[] = [];
  const shown: string[] = [];
  const prompts: string[] = [];
  const svc = createService(root, {
    ...noLaunch,
    launch: (_tool, prompt) => { prompts.push(prompt); return { opened: true, message: '', terminal: { id: `t${++n}`, title: 'claude' } }; },
    detectTools: () => ({ claude: true }) as never,
    startTerminal: (id) => { alive.add(id); shown.push(id); return ''; },
    terminalAlive: (id) => alive.has(id),
    killTerminal: (id) => { alive.delete(id); killed.push(id); },
  });
  const op = svc.saveOperation({
    name: 'Papéis', description: '', lanes: [{ id: 'l1', name: 'Revisão', color: '#7fb2e5', width: 300 }],
    steps: [{ id: 's1', agent: 'library:requirements-analyst', x: 20, y: 60 }, { id: 's2', agent: 'library:test-designer', x: 320, y: 60, role: 'Desenhar os testes' }],
    links: [{ from: 's1', to: 's2', gate: 'auto', map: {} }],
  });
  assert.equal(svc.operations().find((o) => o.id === op.id)?.steps[1].role, 'Desenhar os testes', 'the role is saved');
  assert.throws(() => svc.saveOperation({ ...op, steps: op.steps.map((s) => ({ ...s, role: 'x'.repeat(60) })) }), /Keep step roles under 40 characters/);
  svc.setProjectOperations('acme', [op.id]);
  assert.deepEqual(svc.operationPlan('acme', op.id).steps.map((s) => s.role), ['Revisão', 'Desenhar os testes'], 'no role written: the lane under it');

  const run = svc.startOperation('acme', op.id, { tools: { s1: 'claude', s2: 'claude' }, answers: [{ step: 's1', input: 'User stories', text: 'US-1', files: [] }] });
  const dir = join(root, 'workspace', 'projects', 'acme', 'runs', run.id);
  assert.deepEqual(run.steps.map((s) => s.role), ['Revisão', 'Desenhar os testes']);
  assert.match(readFileSync(join(dir, 'inputs', 'request.md'), 'utf8'), /## For Revisão \(/);

  // The main process drives it: the first step starts in a terminal no tab shows.
  assert.deepEqual(svc.driveOperations('acme'), [{ run: run.id, step: 's1' }]);
  assert.deepEqual(shown, ['t1']);
  assert.equal(svc.operationRun('acme', run.id).visits[0].live, true);
  assert.ok(typeof svc.operationRun('acme', run.id).visits[0].activityAt === 'number');

  // Done: the next step starts on its own; the finished step's terminal closes a few seconds later, not at once.
  mkdirSync(join(dir, 'outputs', 's1'), { recursive: true });
  for (const f of ['review-matrix.json', 'Matriz.xlsx', 'Relatório.pdf']) writeFileSync(join(dir, 'outputs', 's1', f), 'x');
  writeFileSync(join(dir, 'handoff', 's1.md'), 'Revisei.');
  assert.deepEqual(svc.driveOperations('acme'), [{ run: run.id, step: 's2' }]);
  assert.equal(killed.length, 0, 'it may still be printing its last lines');
  const state = JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8'));
  state.visits[0].finishedAt = new Date(Date.now() - 60_000).toISOString();
  writeFileSync(join(dir, 'state.json'), JSON.stringify(state));
  svc.driveOperations('acme');
  assert.deepEqual(killed, ['t1']);
  const requestFile = /in the file (\S+) \(/.exec(prompts[1])?.[1] ?? '';
  assert.match(existsSync(join(root, requestFile)) ? readFileSync(join(root, requestFile), 'utf8') : prompts[1], /Your role in this operation: Desenhar os testes\. Do that part only\./);

  // The second step stops with part of its work: accepted as it is, the operation ends (no arrow after it).
  mkdirSync(join(dir, 'outputs', 's2'), { recursive: true });
  writeFileSync(join(dir, 'outputs', 's2', 'mapping.md'), 'x');
  const accepted = svc.acceptOperationStep('acme', run.id);
  assert.deepEqual(killed, ['t1', 't2'], 'its terminal closes');
  assert.equal(accepted.visits[1].status, 'done');
  assert.ok(accepted.artifacts.includes(`workspace/projects/acme/runs/${run.id}/outputs/s2/mapping.md`));
  assert.equal(accepted.status, 'completed');
  assert.throws(() => svc.finishOperation('acme', run.id, ''), /has ended/);

  // Ended by the user, naming its final deliverable among the files it delivered.
  const other = svc.startOperation('acme', op.id, { tools: { s1: 'claude', s2: 'claude' } });
  const otherDir = join(root, 'workspace', 'projects', 'acme', 'runs', other.id);
  svc.driveOperations('acme');
  mkdirSync(join(otherDir, 'outputs', 's1'), { recursive: true });
  writeFileSync(join(otherDir, 'outputs', 's1', 'Matriz.xlsx'), 'x');
  const files = svc.operationRun('acme', other.id).files ?? [];
  assert.deepEqual(files, [{ slot: 's1', path: `runs/${other.id}/outputs/s1/Matriz.xlsx` }]);
  assert.throws(() => svc.finishOperation('acme', other.id, `runs/${other.id}/inputs/request.md`));
  const finished = svc.finishOperation('acme', other.id, files[0].path);
  assert.equal(finished.ended, true);
  assert.ok(killed.includes('t3'), 'the step under way stops');
  assert.deepEqual(svc.driveOperations('acme'), []);
});

test('an operation keeps its conversation: what happened, the agent question once, your answer, approvals and the end; an older run shows its log', () => {
  let n = 0;
  const alive = new Set<string>();
  const typed: string[] = [];
  const svc = createService(root, {
    ...noLaunch,
    launch: () => ({ opened: true, message: '', terminal: { id: `c${++n}`, title: 'claude' } }),
    detectTools: () => ({ claude: true }) as never,
    startTerminal: (id) => { alive.add(id); return ''; },
    terminalAlive: (id) => alive.has(id),
    killTerminal: (id) => { alive.delete(id); },
    writeTerminal: (_id, data) => { typed.push(data); },
  });
  const op = svc.saveOperation({
    name: 'Conversa', description: '', lanes: [{ id: 'l1', name: 'Revisão', color: '#7fb2e5', width: 300 }],
    steps: [{ id: 's1', agent: 'library:requirements-analyst', x: 20, y: 60 }, { id: 's2', agent: 'library:test-designer', x: 320, y: 60 }],
    links: [{ from: 's1', to: 's2', gate: 'approval', map: {} }],
  });
  const run = svc.startOperation('acme', op.id, { tools: { s1: 'claude', s2: 'claude' } });
  const dir = join(root, 'workspace', 'projects', 'acme', 'runs', run.id);
  const kinds = () => (svc.operationRun('acme', run.id).chat ?? []).map((m) => m.kind);
  svc.driveOperations('acme');
  mkdirSync(join(dir, 'waiting'), { recursive: true });
  writeFileSync(join(dir, 'waiting', 's1.md'), 'Bloqueia depois de **3** tentativas?');
  svc.driveOperations('acme');
  svc.driveOperations('acme');
  assert.deepEqual(kinds(), ['started', 'question'], 'the question is said once');
  mkdirSync(join(root, 'workspace', 'projects', 'acme', 'temporary', 'attachments'), { recursive: true });
  writeFileSync(join(root, 'workspace', 'projects', 'acme', 'temporary', 'attachments', 'tela.png'), 'x');
  assert.throws(() => svc.answerOperationStep('acme', run.id, 'olha', ['../other/x.png']), /Attach files of this project/);
  assert.equal(svc.answerOperationStep('acme', run.id, 'Sim, bloqueia', ['temporary/attachments/tela.png']).sent, 'terminal');
  assert.deepEqual(typed, ['Sim, bloqueia (attached files: workspace/projects/acme/temporary/attachments/tela.png)\r'], 'the agent gets the paths');
  rmSync(join(dir, 'waiting', 's1.md'));
  mkdirSync(join(dir, 'outputs', 's1'), { recursive: true });
  for (const f of ['review-matrix.json', 'Matriz.xlsx', 'Relatório.pdf']) writeFileSync(join(dir, 'outputs', 's1', f), 'x');
  writeFileSync(join(dir, 'handoff', 's1.md'), 'Revisei.');
  svc.driveOperations('acme');
  svc.approveOperationStep('acme', run.id);
  svc.driveOperations('acme');
  const chat = svc.operationRun('acme', run.id).chat ?? [];
  assert.deepEqual(chat.map((m) => m.kind), ['started', 'question', 'answer', 'done', 'waiting', 'approved', 'started']);
  assert.equal(chat[1].text, 'Bloqueia depois de **3** tentativas?');
  assert.equal(chat[2].text, 'Sim, bloqueia');
  assert.deepEqual(chat[2].files, ['temporary/attachments/tela.png'], 'the conversation keeps the attachment');
  assert.ok(chat[3].files?.includes(`runs/${run.id}/outputs/s1/Matriz.xlsx`), 'the files it delivered, from the project');
  assert.equal(chat[4].slot, 's2');
  svc.finishOperation('acme', run.id, `runs/${run.id}/outputs/s1/Matriz.xlsx`);
  assert.deepEqual((svc.operationRun('acme', run.id).chat ?? []).at(-1), { ...(svc.operationRun('acme', run.id).chat ?? []).at(-1), kind: 'ended', files: [`runs/${run.id}/outputs/s1/Matriz.xlsx`] });

  // A run from before the conversation: its log lines.
  rmSync(join(dir, 'chat.jsonl'));
  const old = svc.operationRun('acme', run.id).chat ?? [];
  assert.ok(old.length > 0 && old.every((m) => m.kind === 'log' && m.text));
});
