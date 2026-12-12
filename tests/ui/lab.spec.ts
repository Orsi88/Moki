// Interactive Lab in the chat: the card under the answer that made it (graph and matrix of the same model), Ctrl +
// scroll zoom only with Ctrl, hiding a relation type that changes no result, the expanded editor where removing a
// relation recomputes the matrix (an alternative path keeps access), and Esc back to the chat.
import { test, expect, type ElectronApplication } from '@playwright/test';
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from '../../scripts/lib/repo.mjs';
import { newChat, saveChat } from '../../desktop/chat-store.ts';
import { createLab } from '../../scripts/lib/lab/store.ts';
import { TEMPLATES } from '../../scripts/lib/lab/templates.ts';
import { launchMoki } from './launch.ts';

const SHOTS = process.env.QA_LAB_SHOTS; // a folder for pictures of each step, when asked

test('a lab in the chat: graph, matrix, zoom, filters, expanded editing', async () => {
  test.setTimeout(300_000);
  const base = realpathSync(tmpdir());
  const root = mkdtempSync(join(base, 'moki-lab-ui-'));
  let app: ElectronApplication | undefined;
  try {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ version: '0.0.0-test' }));
    for (const dir of ['skills', 'agents', 'activities', 'templates']) cpSync(join(ROOT, dir), join(root, dir), { recursive: true });
    const project = join(root, 'workspace', 'projects', 'acme');
    cpSync(join(ROOT, 'templates', 'project-context'), project, { recursive: true });
    const config = JSON.parse(readFileSync(join(project, 'project.json'), 'utf8'));
    writeFileSync(join(project, 'project.json'), JSON.stringify({ ...config, project: 'acme', name: 'Labs' }));
    const record = newChat('claude'); record.title = 'Permission inheritance';
    const lab = createLab(project, TEMPLATES.fga.model(), record.id);
    record.messages = [{ role: 'user', at: record.created, text: 'Explain permission inheritance in FGA.' },
      { role: 'assistant', at: record.created, text: 'Here is a lab with the complex scenario.', labs: [lab.id] }];
    saveChat(project, record);
    app = await launchMoki({ QA_ROOT: root, QA_USER_DATA: join(root, 'profile'), QA_OPEN_PROJECT: 'acme', QA_FAKE_TOOLS: '1' });
    const page = await app.firstWindow();
    await page.evaluate(() => localStorage.setItem('qa-ui-language', 'en'));
    await page.reload();
    const errors: string[] = []; page.on('pageerror', (error) => errors.push(error.message));
    const shot = async (name: string) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) }); };
    await page.getByRole('button', { name: 'Chat (Ctrl+L)', exact: true }).click();
    await page.getByRole('button', { name: 'Conversation history', exact: true }).click();
    await page.getByRole('dialog', { name: 'Conversation history' }).getByRole('button', { name: /Permission inheritance/ }).click();

    const card = page.locator('.lab-card');
    await expect(card).toBeVisible();
    await expect(card.locator('.lab-node')).toHaveCount(15);
    await expect(card.locator('.react-flow__edge')).toHaveCount(16);
    await shot('1-graph');

    // Matrix: the result of the spec's table, computed by the engine.
    await card.getByRole('tab', { name: 'Matrix' }).click();
    const cell = (row: string, col: string) => card.getByRole('button', { name: `${row}, ${col}:`, exact: false });
    await expect(cell('Zoro', 'Documento A')).toHaveText('Editor');
    await expect(cell('Zoro', 'Documento C')).toHaveText('Leitor');
    await expect(cell('Sanji', 'Documento B')).toHaveText('Leitor');
    await expect(cell('Nami', 'Documento A')).toHaveText('—');
    await cell('Zoro', 'Documento A').click();
    await expect(card.locator('.lab-trail').first()).toHaveText(/Zoro.*membro.*Devs.*editor.*Projetos.*contém.*Documento A/);
    await expect(card.locator('th.lab-group')).toHaveText(['Projetos', 'Financeiro']);
    await shot('2-matrix');
    // Rows by group: what the members of each group get.
    await card.getByRole('combobox', { name: 'Rows' }).selectOption('group#member');
    await expect(cell('Auditores', 'Documento A')).toHaveText('Leitor');
    await expect(cell('Admins', 'Documento C')).toHaveText('Admin');
    await shot('2b-matrix-groups');
    await card.getByRole('combobox', { name: 'Rows' }).selectOption('user');
    await cell('Zoro', 'Documento A').click();

    // Ctrl + scroll zooms the matrix for real (font size); a plain scroll does not.
    const matrix = card.locator('.lab-matrix');
    const size = () => matrix.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    const before = await size();
    await matrix.scrollIntoViewIfNeeded();
    await matrix.hover();
    await page.keyboard.down('Control'); await page.mouse.wheel(0, -300); await page.keyboard.up('Control');
    await expect.poll(size).toBeGreaterThan(before);
    const zoomed = await size();
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(200);
    expect(await size()).toBe(zoomed);
    await expect(card.locator('.lab-zoom')).not.toContainText('100%');

    // The path in the graph; hiding a relation type changes the drawing, never the result (CA07).
    await card.getByRole('button', { name: 'See the path in the graph' }).click();
    await expect(card.locator('.lab-node.lit')).toHaveCount(5); // two paths: Zoro, Devs, Auditores, Projetos, Documento A
    await card.getByRole('button', { name: 'membro', exact: true }).click();
    await expect(card.locator('.react-flow__edge')).toHaveCount(11);
    await card.getByRole('tab', { name: 'Matrix' }).click();
    await expect(cell('Zoro', 'Documento A')).toHaveText('Editor');

    // A group shows the accesses that go through it: Auditores gives Zoro and Robin documents A, B and C.
    await card.getByRole('tab', { name: 'Graph' }).click();
    await card.locator('.lab-node', { hasText: 'Auditores' }).click();
    await expect(card.locator('.lab-through > li')).toHaveCount(3);
    await expect(card.locator('.lab-through > li').first()).toContainText(/Documento A.*Zoro.*Robin/);
    await expect(card.locator('.lab-node.lit', { hasText: 'Documento A' })).toHaveCount(1);
    await card.getByRole('button', { name: 'membro', exact: true }).click(); // show memberships again
    await expect(card.locator('.lab-chip-hint')).toHaveText('through a group');
    await shot('5-group');
    // Expanded: remove Zoro from Devs; Zoro keeps reading A through Auditores (CA02, CA14).
    await card.getByRole('button', { name: 'Expand' }).click();
    const editor = page.getByRole('dialog', { name: 'Herança de permissões (FGA)' });
    await expect(editor).toBeVisible();
    await editor.locator('.lab-explorer').getByRole('button', { name: 'Zoro', exact: true }).click();
    await shot('3-expanded');
    // The node's results against every document, then its direct relations.
    await expect(editor.locator('.lab-count.allowed')).toHaveText('3 Allowed');
    await editor.locator('.lab-links li', { hasText: /membro.*Devs/ }).getByRole('button', { name: 'Remove this relation' }).click();
    await expect(editor).toContainText('version 2');
    await editor.getByRole('tab', { name: 'Matrix' }).click();
    await expect(editor.getByRole('button', { name: 'Zoro, Documento A:', exact: false })).toHaveText('Leitor');
    await shot('4-after-change');
    // Undo goes back (a new version with the old model).
    await page.keyboard.press('Control+z');
    await expect(editor).toContainText('version 3');
    await expect(editor.getByRole('button', { name: 'Zoro, Documento A:', exact: false })).toHaveText('Editor');
    // The matrix has its own side panel, and a cell is changed through what it comes from, seeing the impact first.
    await expect(editor.locator('.lab-matrix-panel')).toContainText('Cell shows');
    await editor.getByRole('button', { name: 'Zoro, Documento A:', exact: false }).click();
    await editor.locator('.lab-trail').first().hover();
    await editor.getByRole('button', { name: 'Remove Zoro → membro → Devs' }).click();
    await expect(editor.locator('.lab-impact')).toContainText('2 results change');
    await shot('6-change-cell');
    await editor.locator('.lab-impact').getByRole('button', { name: 'Apply' }).click();
    await expect(editor).toContainText('version 4');
    await expect(editor.getByRole('button', { name: 'Zoro, Documento A:', exact: false })).toHaveText('Leitor');
    await page.keyboard.press('Control+z');
    await expect(editor).toContainText('version 5');
    await page.keyboard.press('Escape');
    await expect(editor).toHaveCount(0);
    await card.getByRole('tab', { name: 'Matrix' }).click();
    await expect(cell('Zoro', 'Documento A')).toHaveText('Editor');
    expect(errors).toEqual([]);
  } finally {
    await app?.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
