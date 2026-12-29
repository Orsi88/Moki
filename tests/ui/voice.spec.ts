// The chat's voice in the desktop app (app/src/voice.ts): the microphone asks before downloading its model and
// leaves the message alone when the person says no; the speaker reads an answer's text (not its code) and stops.
import { test, expect, type ElectronApplication } from '@playwright/test';
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from '../../scripts/lib/repo.mjs';
import { newChat, saveChat } from '../../desktop/chat-store.ts';
import { launchMoki } from './launch.ts';

test.describe('Moki voice in the chat', () => {
  test('the microphone asks before its download; the speaker reads the text of an answer and stops', async () => {
    const root = mkdtempSync(join(realpathSync(tmpdir()), 'moki-voice-ui-'));
    let app: ElectronApplication | undefined;
    try {
      writeFileSync(join(root, 'package.json'), JSON.stringify({ version: '0.0.0-test' }));
      for (const dir of ['skills', 'agents', 'activities', 'templates']) cpSync(join(ROOT, dir), join(root, dir), { recursive: true });
      const project = join(root, 'workspace', 'projects', 'acme');
      cpSync(join(ROOT, 'templates', 'project-context'), project, { recursive: true });
      const config = JSON.parse(readFileSync(join(project, 'project.json'), 'utf8'));
      writeFileSync(join(project, 'project.json'), JSON.stringify({ ...config, project: 'acme', name: 'Voice' }));
      const record = newChat('claude'); record.title = 'Review the login';
      record.messages = [{ role: 'user', at: record.created, text: 'Review the login' },
        { role: 'assistant', at: record.created, text: '## Result\n\nThe **login** rule is missing.\n\n```ts\nconst secret = 1;\n```' }];
      saveChat(project, record);
      app = await launchMoki({ QA_ROOT: root, QA_USER_DATA: join(root, 'profile'), QA_OPEN_PROJECT: 'acme', QA_FAKE_TOOLS: '1' });
      const page = await app.firstWindow();
      await page.evaluate(() => localStorage.setItem('qa-ui-language', 'en'));
      await page.reload();
      const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
      // Nothing is said out loud in a test: what would be read is kept.
      await page.evaluate(() => {
        const said: string[] = [];
        (window as unknown as { said: string[] }).said = said;
        speechSynthesis.speak = (u: SpeechSynthesisUtterance) => { said.push(u.text); };
        speechSynthesis.cancel = () => {};
      });
      await page.getByRole('button', { name: 'Chat (Ctrl+L)', exact: true }).click();
      const chat = page.locator('.chat-view:not([hidden])');
      const box = chat.getByRole('textbox', { name: 'Message' });
      await box.fill('Keep this');
      // The model is not on this computer: Ctrl+Space asks first, with its size; no, and nothing changed.
      await box.press('Control+Space');
      const ask = page.getByRole('alertdialog', { name: 'Download the speech model?' });
      await expect(ask).toContainText(/\d+ MB/);
      await ask.getByRole('button', { name: 'Cancel' }).click();
      await expect(chat.locator('.chat-mic.idle')).toBeVisible();
      await expect(box).toHaveValue('Keep this');
      // The history's conversation, read aloud: its text, without the code; the same button stops it.
      await page.getByRole('button', { name: 'Conversation history', exact: true }).click();
      await page.getByRole('dialog', { name: 'Conversation history' }).getByRole('button', { name: /Review the login/ }).click();
      await chat.getByRole('button', { name: 'Read aloud' }).click();
      await expect.poll(() => page.evaluate(() => (window as unknown as { said: string[] }).said)).toEqual(['Result', 'The login rule is missing.']);
      await chat.getByRole('button', { name: 'Stop reading' }).click();
      await expect(chat.getByRole('button', { name: 'Read aloud' })).toBeVisible();
      expect(errors).toEqual([]);
    } finally { await app?.close(); rmSync(root, { recursive: true, force: true }); }
  });
});
