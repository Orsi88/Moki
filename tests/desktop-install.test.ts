// The desktop service: the installer and the ArtCraft apps download. The fixture is tests/desktop-fixture.ts; this file has a folder of its own.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, cpSync, existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createService } from '../desktop/service.ts';
import { frameworkId, frameworkTarget, syncFramework } from '../desktop/framework.ts';
import { ROOT } from '../scripts/lib/repo.mjs';
import { CRAFT_APPS, craftAssetEndings, linuxPackageFamily, pickCraftAssets } from '../scripts/lib/core.ts';
import { desktopFixture } from './desktop-fixture.ts';

const fx = desktopFixture();
const { root } = fx;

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
