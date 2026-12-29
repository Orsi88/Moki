// The fixture of the desktop service tests (tests/desktop-*.test.ts): a framework root with a few skills, the project
// template and one project, in a folder of its own for each test file, so no file sees what another left behind.
import { after, before } from 'node:test';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createService } from '../desktop/service.ts';
import { type LaunchResult } from '../desktop/launcher.ts';
import { zip } from '../scripts/lib/zip.mjs';
import { ROOT } from '../scripts/lib/repo.mjs';
import { createProject, type ToolKey } from '../scripts/lib/core.ts';
import { writeStoryReviewer } from './story-reviewer.ts';

export const RUN = '20261020-0900-failure-analysis-x';
export type DesktopService = ReturnType<typeof createService>;

export function makeDocx(): Buffer {
  const p = (text: string, style = '') => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:t>${text}</w:t></w:r></w:p>`;
  const cell = (text: string) => `<w:tc>${p(text)}</w:tc>`;
  const xml = `<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${p('US-1 Renovação', 'Heading1')}${p('Item A', 'ListBullet')}`
    + `<w:tbl><w:tr>${cell('AC')}${cell('Rule')}</w:tr><w:tr>${cell('AC1')}${cell('a | b &amp; c')}</w:tr></w:tbl>${p('Fim')}`
    + '<w:p><w:r><w:t>A</w:t><w:tab/><w:t>B</w:t></w:r><w:r><w:drawing><w:txbxContent><w:p><w:r><w:t>na caixa</w:t></w:r></w:p></w:txbxContent></w:drawing></w:r>'
    + '<mc:Fallback><w:pict><w:txbxContent><w:p><w:r><w:t>na caixa</w:t></w:r></w:p></w:txbxContent></w:pict></mc:Fallback><w:r><w:t>depois</w:t></w:r></w:p></w:body></w:document>';
  return zip([['word/document.xml', xml]]);
}

// Call once at the top of a test file: its before() makes the folder and the service, its after() removes them.
export function desktopFixture() {
  const root = mkdtempSync(join(tmpdir(), 'qa-desktop-'));
  const launched: { tool: ToolKey; prompt: string; plugins?: string[] }[] = [];
  const folders: string[] = [];
  const opened: string[] = [];
  const ctx = { root, launched, folders, opened, service: undefined as unknown as DesktopService };
  before(() => {
    for (const s of ['failure-analysis', 'automation', 'project-context', 'requirements-review', 'dispatch']) {
      cpSync(join(ROOT, 'skills', s), join(root, 'skills', s), { recursive: true });
    }
    cpSync(join(ROOT, 'templates'), join(root, 'templates'), { recursive: true });
    cpSync(join(ROOT, 'agents'), join(root, 'agents'), { recursive: true });
    cpSync(join(ROOT, 'activities'), join(root, 'activities'), { recursive: true });
    writeFileSync(join(root, 'package.json'), JSON.stringify({ version: '9.9.9' }));
    writeStoryReviewer(root);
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
    ctx.service = createService(root, {
      launch: (tool, prompt, _root, plugins): LaunchResult => { launched.push({ tool, prompt, plugins }); return { opened: true, message: 'fake' }; },
      openFolder: (f) => { folders.push(f); },
      openPath: (f) => { opened.push(f); },
    });
  });
  after(() => rmSync(root, { recursive: true, force: true }));
  return ctx;
}
