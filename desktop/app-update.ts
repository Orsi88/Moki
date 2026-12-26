// Updating Moki itself from its GitHub releases (Orsi88/moki): the ribbon's update button asks whether a newer version
// is published and, when the person confirms, the Windows installer of that version is downloaded, verified against the
// SHA-256 GitHub or the release's SHA256SUMS.txt vouches for (desktop/craft-download.ts), and run silently by the main
// process, which closes Moki; the installer opens it again. Elsewhere (macOS, Linux) the release page opens instead.
// The installer's name is built here from the version, never taken from the release, and nothing unverified runs.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { checksum, download, latestRelease, type CraftRelease } from './craft-download.ts';
import { MOKI_RELEASES } from './editor-extension.ts';

export interface UpdateInfo { current: string; latest: string; newer: boolean; page: string; installable: boolean }

const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;
// a > b for x.y.z versions (a pre-release tag never reaches /releases/latest); anything else is not newer.
export function isNewer(a: string, b: string): boolean {
  const x = VERSION.exec(a), y = VERSION.exec(b);
  if (!x || !y) return false;
  for (let i = 1; i <= 3; i++) if (Number(x[i]) !== Number(y[i])) return Number(x[i]) > Number(y[i]);
  return false;
}

export const installerName = (version: string) => `Moki.Setup.${version}.exe`;

// What the button shows: the version running, the latest published one, and whether this computer can install it here.
export async function checkUpdate(current: string, platform: string, doFetch: typeof fetch = fetch): Promise<UpdateInfo & { release: CraftRelease }> {
  const release = await latestRelease(MOKI_RELEASES, doFetch);
  const newer = isNewer(release.version, current);
  const installable = newer && platform === 'win32' && release.assets.some((a) => a.name === installerName(release.version));
  return { current, latest: release.version, newer, page: release.page, installable, release };
}

// The verified installer of `release`, in `folder` (made when missing). Throws when nothing vouches for it.
export async function downloadInstaller(release: CraftRelease, folder: string, doFetch: typeof fetch = fetch): Promise<string> {
  const asset = release.assets.find((a) => a.name === installerName(release.version));
  if (!asset) throw new Error(`Moki ${release.version} has no Windows installer. See ${release.page}.`);
  const choice = { release, asset, url: `https://github.com/${MOKI_RELEASES.repo}/releases/download/${release.tag}/${asset.name}` };
  const sha = await checksum(MOKI_RELEASES, choice, doFetch);
  if (!sha) throw new Error(`Nothing vouches for the installer of Moki ${release.version} (no SHA-256), so it was not downloaded. See ${release.page}.`);
  mkdirSync(folder, { recursive: true });
  const file = join(folder, asset.name);
  await download(choice, sha, file, doFetch);
  return file;
}
