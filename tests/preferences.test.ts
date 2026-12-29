// The workspace's preferences (scripts/lib/preferences.ts): defaults, validation and the file they are kept in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_PREFERENCES, PREFERENCES_FILE, readPreferences, setPreference } from '../scripts/lib/preferences.ts';

test('preferences: defaults, valid values kept, invalid ones refused, bad file ignored', () => {
  const ws = mkdtempSync(join(tmpdir(), 'moki-prefs-'));
  try {
    assert.deepEqual(readPreferences(ws), DEFAULT_PREFERENCES);
    setPreference(ws, 'imagesFolder', 'Evidências');
    setPreference(ws, 'markdownOpens', 'preview');
    setPreference(ws, 'deliverableLanguage', 'Portuguese (pt-BR)');
    setPreference(ws, 'exportFolder', ws);
    setPreference(ws, 'notifyChat', 'off');
    setPreference(ws, 'notifyOperations', 'pop');
    setPreference(ws, 'voiceModel', 'small');
    setPreference(ws, 'voiceRate', 1.25);
    assert.deepEqual(readPreferences(ws), { ...DEFAULT_PREFERENCES, imagesFolder: 'Evidências', markdownOpens: 'preview', deliverableLanguage: 'Portuguese (pt-BR)', exportFolder: ws, notifyChat: 'off', notifyOperations: 'pop', voiceModel: 'small', voiceRate: 1.25 });
    for (const [key, value] of [['imagesFolder', '../fora'], ['imagesFolder', 'a/b'], ['imagesFolder', '..'], ['imagesFolder', 'x.'], ['markdownOpens', 'source'],
      ['deliverableLanguage', 'Klingon'], ['exportFolder', 'relative/path'], ['notifyChat', 'loud'], ['notifyActivities', true], ['voiceModel', 'large'], ['voiceRate', 3], ['voiceRate', '1'], ['voiceName', 'a\nb'], ['nope', 'x']] as const) {
      assert.throws(() => setPreference(ws, key, value), Error, `${key}=${value}`);
    }
    assert.equal(readPreferences(ws).imagesFolder, 'Evidências');
    writeFileSync(join(ws, PREFERENCES_FILE), '{"imagesFolder":"../x","markdownOpens":"preview"');
    assert.deepEqual(readPreferences(ws), DEFAULT_PREFERENCES); // unreadable: the defaults
    writeFileSync(join(ws, PREFERENCES_FILE), '{"imagesFolder":"../x","markdownOpens":"preview"}');
    assert.deepEqual(readPreferences(ws), { ...DEFAULT_PREFERENCES, markdownOpens: 'preview' }); // an invalid value: its default
    setPreference(ws, 'imagesFolder', 'prints');
    assert.equal(JSON.parse(readFileSync(join(ws, PREFERENCES_FILE), 'utf8')).imagesFolder, 'prints');
  } finally { rmSync(ws, { recursive: true, force: true }); }
});
