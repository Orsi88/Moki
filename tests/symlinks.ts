// Whether this system lets a test create a symbolic link: Windows refuses it (EPERM) without Developer Mode or an
// administrator. A test that needs one is skipped with this reason instead of failing, and only that test.
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function probe(): boolean {
  const dir = mkdtempSync(join(tmpdir(), 'moki-link-'));
  try { writeFileSync(join(dir, 'a'), ''); symlinkSync(join(dir, 'a'), join(dir, 'b')); return true; }
  catch (e) { if ((e as NodeJS.ErrnoException).code === 'EPERM') return false; throw e; }
  finally { rmSync(dir, { recursive: true, force: true }); }
}

export const SYMLINKS = probe();
export const NO_SYMLINKS = SYMLINKS ? false : 'this system does not allow symbolic links (Windows without Developer Mode)';
