import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';
import { ROOT } from '../scripts/lib/repo.mjs';

const code = buildSync({
  entryPoints: [join(ROOT, 'app', 'src', 'theme.ts')],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  define: { 'process.env.NODE_ENV': '"production"' },
}).outputFiles[0].text;

type Settings = { mokiPalette: string; mokiMode: string; cli: string; documents: string } & Record<string, unknown>;
interface ThemeApi {
  DEFAULT_THEME_SETTINGS: Settings;
  currentTheme: () => string;
  installTheme: () => void;
  persistThemeSettings: (settings: Settings) => void;
  themeSettings: () => Settings;
  textOver: (hex: string) => string;
}
const OLD = ['mokiPalette', 'mokiMode', 'cli', 'documents'];
const pick = (o: Record<string, unknown>) => Object.fromEntries(OLD.map((k) => [k, o[k]]));

function load(saved: Record<string, string> = {}) {
  const storage = new Map(Object.entries(saved));
  const vars = new Map<string, string>();
  const root = { dataset: {} as Record<string, string>, style: { setProperty: (k: string, v: string) => { vars.set(k, v); }, removeProperty: (k: string) => { vars.delete(k); } } };
  const zooms: number[] = [];
  const handlers = new Map<string, (event: { key: string | null }) => void>();
  const module = { exports: {} as ThemeApi };
  runInNewContext(code, {
    module,
    exports: module.exports,
    process: { env: { NODE_ENV: 'production' } },
    document: { documentElement: root },
    window: {
      matchMedia: () => ({ matches: false, addEventListener: () => {} }),
      addEventListener: (name: string, handler: (event: { key: string | null }) => void) => { handlers.set(name, handler); },
      qa: { setZoom: (z: number) => { zooms.push(z); } },
    },
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); },
    },
  });
  return { api: module.exports, storage, root, handlers, vars, zooms };
}

test('theme settings keep the Moki palette and the CLI/document modes independent', () => {
  const { api, storage, root } = load();
  api.persistThemeSettings({ ...api.DEFAULT_THEME_SETTINGS, mokiPalette: 'blue', mokiMode: 'dark', cli: 'light', documents: 'dark' });
  assert.equal(api.currentTheme(), 'dark');
  assert.deepEqual(root.dataset, { theme: 'dark', mokiPalette: 'blue', cliTheme: 'light', docTheme: 'dark' });
  assert.deepEqual(pick(JSON.parse(storage.get('qa-theme-settings') ?? '{}')), { mokiPalette: 'blue', mokiMode: 'dark', cli: 'light', documents: 'dark' });
});

test('the old Moki theme preference is migrated and other settings use their safe defaults', () => {
  const { api } = load({ 'qa-theme': 'light' });
  assert.equal(api.currentTheme(), 'light');
  assert.equal(JSON.stringify(pick(api.DEFAULT_THEME_SETTINGS)), JSON.stringify({ mokiPalette: 'amber', mokiMode: 'system', cli: 'dark', documents: 'light' }));
});

test('already-open windows follow theme changes from another window, including reset', () => {
  const { api, storage, root, handlers } = load();
  api.installTheme();
  storage.set('qa-theme-settings', JSON.stringify({ mokiPalette: 'purple', mokiMode: 'light', cli: 'dark', documents: 'dark' }));
  handlers.get('storage')?.({ key: 'qa-theme-settings' });
  assert.deepEqual(root.dataset, { theme: 'light', mokiPalette: 'purple', cliTheme: 'dark', docTheme: 'dark' });
  storage.clear();
  handlers.get('storage')?.({ key: null });
  assert.deepEqual(root.dataset, { theme: 'dark', mokiPalette: 'amber', cliTheme: 'dark', docTheme: 'light' });
});

test('appearance like Obsidian: an accent colour of your own, fonts, text size, zoom, theme and snippets, all checked', () => {
  const { api, vars, zooms } = load();
  api.persistThemeSettings({ ...api.DEFAULT_THEME_SETTINGS, accent: '#3366FF', fontUi: 'Atkinson "x"; } body{', fontMono: 'Fira Code', textSize: 40, uiZoom: 0.2,
    theme: 'Minimal.css', snippets: ['wide.css', 'wide.css', '../evil.css', 'x.js'] });
  const s = api.themeSettings();
  assert.equal(s.accent, '#3366ff');
  assert.equal(s.fontUi, 'Atkinson x  body', 'quotes, semicolons and braces cannot leave the declaration');
  assert.equal(s.textSize, 24, 'within its range');
  assert.equal(s.uiZoom, 0.8);
  assert.equal(s.theme, 'Minimal.css');
  assert.deepEqual([...(s.snippets as string[])], ['wide.css'], 'once, and only .css names of the folder');
  assert.equal(vars.get('--accent'), '#3366ff');
  assert.equal(vars.get('--accent-soft'), 'rgb(51 102 255 / 0.15)');
  assert.equal(vars.get('--accent-text'), '#ffffff', 'light text on a dark colour');
  assert.match(vars.get('--font-mono') ?? '', /^"Fira Code", /);
  assert.equal(vars.get('--text-size'), '24px');
  assert.equal(zooms.at(-1), 0.8);
  assert.equal(api.textOver('#f1d27c'), '#1a1a1a', 'dark text on a light colour');
  // Back to Moki's: the variables go away (the palette's own colours apply again).
  api.persistThemeSettings(api.DEFAULT_THEME_SETTINGS);
  assert.equal(vars.size, 0);
  assert.equal(zooms.at(-1), 1);
});
