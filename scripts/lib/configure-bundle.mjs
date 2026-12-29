// The Configurador from a terminal (scripts/configure.ts, over the desktop service) in one file, for the installed
// framework, which has no desktop/ (scripts/build-desktop.mjs ships it as scripts/lib/configure.bundle.mjs).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { ROOT } from './repo.mjs';

// pdf.js loads the native @napi-rs/canvas at import; Moki only reads annotations and text, so it runs without it.
export const noCanvas = { name: 'no-napi-canvas', setup: (b) => b.onLoad({ filter: /pdfjs-dist[\\/].*pdf\.mjs$/ }, (a) => ({ contents: readFileSync(a.path, 'utf8').replaceAll('require("@napi-rs/canvas")', 'require("moki-no-canvas")'), loader: 'js' })) };

// It opens no terminal and no window: node-pty and Electron stay out.
export const buildConfigure = (outfile) => build({
  entryPoints: [join(ROOT, 'scripts', 'configure.ts')], outfile, format: 'esm', bundle: true, platform: 'node', target: 'node20',
  plugins: [noCanvas], external: ['electron', 'node-pty'], logLevel: 'warning', legalComments: 'none',
});
