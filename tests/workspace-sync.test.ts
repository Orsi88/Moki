// A workspace in a synced folder used on several computers: per-computer linked folders (scripts/lib/core.ts),
// the "open on another computer" mark and the sync app's conflict copies (desktop/workspace-sync.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { projectSummary, withLinkedFolder } from '../scripts/lib/core.ts';
import { PRESENCE_FILE, PRESENCE_FRESH_MS, clearPresence, findConflicts, markPresence, otherPresence } from '../desktop/workspace-sync.ts';

const as = <T>(machine: string, fn: () => T): T => {
  const before = process.env.QA_MACHINE;
  process.env.QA_MACHINE = machine;
  try { return fn(); } finally { if (before === undefined) delete process.env.QA_MACHINE; else process.env.QA_MACHINE = before; }
};

test('linked folder per computer: each one uses its own path, an old project keeps working, the other is named', () => {
  const root = mkdtempSync(join(tmpdir(), 'qa-sync-'));
  const home = join(root, 'home-convia');
  const work = join(root, 'work-convia');
  mkdirSync(home); mkdirSync(work);
  const project = join(root, 'workspace', 'projects', 'p');
  mkdirSync(project, { recursive: true });
  const file = join(project, 'project.json');
  const save = (repositories: unknown) => writeFileSync(file, JSON.stringify({ name: 'P', repositories }));
  const summary = (machine: string) => as(machine, () => projectSummary('p', root));
  const repos = () => JSON.parse(readFileSync(file, 'utf8')).repositories as Record<string, unknown>[];
  try {
    // Linked by a version without localPaths: works where the folder exists.
    save([{ name: 'CONVIA', localPath: home, linkedFolder: true }]);
    assert.equal(summary('HOME').repository, home);
    rmSync(home, { recursive: true });
    const away = summary('WORK');
    assert.equal(away.repository, '');
    assert.deepEqual(away.linkElsewhere, { path: home, machine: '' });
    // Chosen on the work computer: the same entry, the earlier path kept.
    save(as('WORK', () => withLinkedFolder(repos(), work)));
    assert.equal(repos().length, 1);
    assert.deepEqual(repos()[0].localPaths, { other: home, WORK: work });
    assert.equal(summary('WORK').repository, work);
    // Back home: the work folder is not on this disk, the earlier one is.
    rmSync(work, { recursive: true });
    mkdirSync(home);
    assert.equal(summary('HOME').repository, home, 'home finds its folder again');
    save(as('HOME', () => withLinkedFolder(repos(), home)));
    assert.deepEqual(repos()[0].localPaths, { other: home, WORK: work, HOME: home });
    assert.equal(summary('WORK').repository, work, 'linking at home never removes the work path');
    assert.equal(summary('WORK').repository, work, 'a computer uses its own path even before the folder syncs');
    assert.deepEqual(summary('LAPTOP').linkElsewhere, undefined, 'a third computer finds a recorded path that exists there');
    rmSync(home, { recursive: true });
    assert.deepEqual(summary('LAPTOP').linkElsewhere, { path: home, machine: 'HOME' });
    // Another folder linked where the current one is reachable: a new entry, as before.
    mkdirSync(home);
    const other = join(root, 'other');
    mkdirSync(other);
    save(as('HOME', () => withLinkedFolder(repos(), other)));
    assert.deepEqual(repos().map((r) => r.linkedFolder), [true, undefined]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('open mark: another computer seen recently is reported, a stale or own mark is not, closing removes only its own', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-sync-'));
  try {
    const now = Date.parse('2026-12-06T12:00:00Z');
    assert.equal(otherPresence(dir, 'WORK', now), null);
    markPresence(dir, 'HOME', now);
    assert.equal(otherPresence(dir, 'HOME', now), null, 'own mark');
    assert.deepEqual(otherPresence(dir, 'WORK', now + 60_000), { machine: 'HOME', at: '2026-12-06T12:00:00.000Z' });
    assert.equal(otherPresence(dir, 'WORK', now + PRESENCE_FRESH_MS + 1), null, 'stale: the computer went away');
    markPresence(dir, 'WORK', now + 60_000);
    assert.match(readFileSync(join(dir, PRESENCE_FILE), 'utf8'), /HOME/, 'a fresh mark of another computer is kept');
    clearPresence(dir, 'WORK');
    assert.match(readFileSync(join(dir, PRESENCE_FILE), 'utf8'), /HOME/, 'only its own mark is removed');
    clearPresence(dir, 'HOME');
    assert.equal(otherPresence(dir, 'WORK', now), null);
    writeFileSync(join(dir, PRESENCE_FILE), 'not json');
    assert.equal(otherPresence(dir, 'WORK', now), null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('conflict copies: only next to their original, outside inbox and tool folders', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-sync-'));
  try {
    const put = (rel: string, at = 0) => { const f = join(dir, rel); mkdirSync(join(f, '..'), { recursive: true }); writeFileSync(f, rel); if (at) utimesSync(f, at, at); };
    put('projects/p/runs/r/state.json', 1000); put('projects/p/runs/r/state (1).json', 2000);
    put('projects/p/context/rules.md'); put('projects/p/context/rules (conflict with WORK).md');
    put('projects/p/notes/alone (1).md');
    put('projects/p/inbox/photo.png'); put('projects/p/inbox/photo (1).png');
    put('projects/p/x/node_modules/a.js'); put('projects/p/x/node_modules/a (1).js');
    put('projects/p/.chats/c.json'); put('projects/p/.chats/c (2).json');
    const found = findConflicts(dir).map((c) => `${c.file} <- ${c.copy}`).sort();
    assert.deepEqual(found, [
      'projects/p/.chats/c.json <- projects/p/.chats/c (2).json',
      'projects/p/context/rules.md <- projects/p/context/rules (conflict with WORK).md',
      'projects/p/runs/r/state.json <- projects/p/runs/r/state (1).json',
    ]);
    const state = findConflicts(dir).find((c) => c.file.endsWith('state.json'));
    assert.ok(state && Date.parse(state.copyAt) > Date.parse(state.fileAt));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('Google Drive folder: mirrored in the user folder in any language, streamed on a drive letter, or none', async () => {
  const { driveFolders, driveLocation } = await import('../desktop/workspaces.ts');
  const home = join('C:', 'Users', 'ana');
  const letter = (l: string, name: string) => `${l}:${String.fromCharCode(92)}${name}`;
  const has = (...paths: string[]) => (p: string) => paths.includes(p);
  assert.deepEqual(driveFolders(home, 'win32', has(join(home, 'Meu Drive'))), [{ path: join(home, 'Meu Drive'), mode: 'mirror' }]);
  const streamed = driveFolders(home, 'win32', has(letter('G', 'My Drive')));
  assert.deepEqual(streamed, [{ path: letter('G', 'My Drive'), mode: 'stream' }]);
  assert.deepEqual(driveLocation(streamed), { parent: null, drive: { path: letter('G', 'My Drive'), mode: 'stream' } }, 'streamed: Moki asks to mirror first');
  const both = driveFolders(home, 'win32', has(letter('G', 'My Drive'), join(home, 'My Drive')));
  assert.equal(driveLocation(both).parent, join(home, 'My Drive', 'Moki'), 'the mirrored one wins');
  assert.deepEqual(driveLocation([]), { parent: null, drive: null });
  assert.deepEqual(driveFolders(home, 'linux', () => true), []);
});

test('linked folders on several computers: an extra one linked elsewhere shows where, and is chosen here keeping the other path', async () => {
  const { foldersOf, withExtraFolder } = await import('../scripts/lib/core.ts');
  const root = mkdtempSync(join(tmpdir(), 'qa-folders-'));
  const main = join(root, 'main'), lib = join(root, 'lib-here');
  mkdirSync(main); mkdirSync(lib);
  try {
    const repos: Record<string, unknown>[] = [
      { name: 'app', localPath: main, localPaths: { WORK: main }, linkedFolder: true },
      { name: 'lib', localPath: join(root, 'gone'), localPaths: { HOME: join(root, 'gone') }, alsoLinked: true },
    ];
    const seen = as('WORK', () => foldersOf({ repositories: repos }));
    assert.deepEqual(seen.map((f) => [f.key, f.main, f.here, f.machine]), [['@folder', true, true, undefined], ['@lib', false, false, 'HOME']]);
    const after = as('WORK', () => withExtraFolder(repos, lib, '@lib'));
    assert.equal(after.length, 2, 'the same entry, not a new one');
    assert.deepEqual(after[1].localPaths, { HOME: join(root, 'gone'), WORK: lib });
    assert.equal(as('WORK', () => foldersOf({ repositories: after }))[1].path, lib);
    assert.throws(() => as('WORK', () => withExtraFolder(after, main)), /already the main folder/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
