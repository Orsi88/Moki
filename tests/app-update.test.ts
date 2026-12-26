// Moki's own update (desktop/app-update.ts): which version is newer, what the button is told, and that the installer is
// written only when its SHA-256 matches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkUpdate, downloadInstaller, installerName, isNewer } from '../desktop/app-update.ts';

test('isNewer compares x.y.z versions and nothing else', () => {
  assert.equal(isNewer('0.10.0', '0.9.0'), true);
  assert.equal(isNewer('1.0.0', '0.99.99'), true);
  assert.equal(isNewer('0.9.0', '0.9.0'), false);
  assert.equal(isNewer('0.8.9', '0.9.0'), false);
  assert.equal(isNewer('0.10.0-beta', '0.9.0'), false);
  assert.equal(isNewer('garbage', '0.9.0'), false);
});

const installer = Buffer.from('MZ fake installer');
const sha = createHash('sha256').update(installer).digest('hex');
function fakeGitHub(release: { tag: string; assets: { name: string; digest?: string }[] }, sums = '') {
  const asked: string[] = [];
  const doFetch = (async (url: string | URL) => {
    const u = String(url); asked.push(u);
    if (u.includes('/releases/latest')) return new Response(JSON.stringify({ tag_name: release.tag, assets: release.assets.map((a) => ({ size: 1, ...a })) }));
    if (u.endsWith('SHA256SUMS.txt')) return new Response(sums);
    if (u.endsWith('.exe')) return new Response(installer);
    return new Response('', { status: 404 });
  }) as typeof fetch;
  return { doFetch, asked };
}

test('checkUpdate: newer and installable only on Windows with the installer published', async () => {
  const gh = fakeGitHub({ tag: 'v0.10.0', assets: [{ name: installerName('0.10.0') }] });
  const win = await checkUpdate('0.9.0', 'win32', gh.doFetch);
  assert.deepEqual({ ...win, release: undefined }, { current: '0.9.0', latest: '0.10.0', newer: true, installable: true, page: 'https://github.com/Orsi88/moki/releases/tag/v0.10.0', release: undefined });
  assert.equal((await checkUpdate('0.9.0', 'darwin', gh.doFetch)).installable, false);
  const same = await checkUpdate('0.10.0', 'win32', gh.doFetch);
  assert.equal(same.newer, false); assert.equal(same.installable, false);
  const noExe = await checkUpdate('0.9.0', 'win32', fakeGitHub({ tag: 'v0.10.0', assets: [{ name: 'Moki-0.10.0.dmg' }] }).doFetch);
  assert.equal(noExe.newer, true); assert.equal(noExe.installable, false);
});

test('downloadInstaller writes the installer only when a SHA-256 vouches for it and matches', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'moki-update-'));
  try {
    const name = installerName('0.10.0');
    const byDigest = fakeGitHub({ tag: 'v0.10.0', assets: [{ name, digest: `sha256:${sha}` }] });
    const file = await downloadInstaller((await checkUpdate('0.9.0', 'win32', byDigest.doFetch)).release, join(dir, 'a'), byDigest.doFetch);
    assert.deepEqual(readFileSync(file), installer);

    const bySums = fakeGitHub({ tag: 'v0.10.0', assets: [{ name }, { name: 'SHA256SUMS.txt' }] }, `${sha}  ${name}\n`);
    assert.ok(existsSync(await downloadInstaller((await checkUpdate('0.9.0', 'win32', bySums.doFetch)).release, join(dir, 'b'), bySums.doFetch)));

    const wrong = fakeGitHub({ tag: 'v0.10.0', assets: [{ name, digest: `sha256:${'0'.repeat(64)}` }] });
    await assert.rejects(downloadInstaller((await checkUpdate('0.9.0', 'win32', wrong.doFetch)).release, join(dir, 'c'), wrong.doFetch));
    assert.equal(existsSync(join(dir, 'c', name)), false);

    const none = fakeGitHub({ tag: 'v0.10.0', assets: [{ name }] });
    await assert.rejects(downloadInstaller((await checkUpdate('0.9.0', 'win32', none.doFetch)).release, join(dir, 'd'), none.doFetch), /SHA-256/);
    assert.equal(none.asked.some((u) => u.endsWith('.exe')), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
