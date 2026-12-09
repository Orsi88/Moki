// The user's visual preferences: Moki's palette and mode, plus independent CLI and document modes; an accent colour of
// their own, a theme and CSS snippets from the workspace (.moki/themes, .moki/snippets: user-css.ts loads them), fonts,
// the text size of documents and the zoom of the whole interface. Kept on this computer.

import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';
export type ThemeMode = Theme | 'system';
export type MokiPalette = 'amber' | 'blue' | 'purple' | 'green' | 'red';

export interface ThemeSettings {
  mokiPalette: MokiPalette;
  mokiMode: ThemeMode;
  cli: Theme;
  documents: Theme;
  accent: string; // '#rrggbb' over the palette's, '' = the palette's
  theme: string; // a .css file of <workspace>/.moki/themes, '' = Moki's own
  snippets: string[]; // the .css files of <workspace>/.moki/snippets that are on
  fontUi: string; fontText: string; fontMono: string; // font names, '' = Moki's
  textSize: number; // documents' text, in px (Moki's: 15)
  uiZoom: number; // the whole window, 0.8 to 1.5
}

export const DEFAULT_THEME_SETTINGS: ThemeSettings = {
  mokiPalette: 'amber',
  mokiMode: 'system',
  cli: 'dark',
  documents: 'light',
  accent: '',
  theme: '',
  snippets: [],
  fontUi: '', fontText: '', fontMono: '',
  textSize: 15,
  uiZoom: 1,
};
export const TEXT_SIZE = { min: 11, max: 24 };
export const UI_ZOOM = { min: 0.8, max: 1.5 };

export const MOKI_PALETTES: { id: MokiPalette; dark: string; light: string }[] = [
  { id: 'amber', dark: '#f1d27c', light: '#c99a22' },
  { id: 'blue', dark: '#86b8ff', light: '#3f72c4' },
  { id: 'purple', dark: '#c8a5ff', light: '#7651b8' },
  { id: 'green', dark: '#9bd49b', light: '#4b8c58' },
  { id: 'red', dark: '#ff9b91', light: '#bd5149' },
];

const KEY = 'qa-theme-settings';
const LEGACY_KEY = 'qa-theme';
const isTheme = (value: unknown): value is Theme => value === 'light' || value === 'dark';
const isMode = (value: unknown): value is ThemeMode => value === 'system' || isTheme(value);
const isPalette = (value: unknown): value is MokiPalette => MOKI_PALETTES.some((item) => item.id === value);
const HEX = /^#[0-9a-f]{6}$/i;
const CSS_FILE = /^[\w .()-]{1,80}\.css$/i;
// A font name as CSS takes it (no quotes, semicolons or braces that could leave the declaration).
const fontName = (value: unknown): string => (typeof value === 'string' ? value.replace(/["'`;{}\\<>]/g, '').trim().slice(0, 80) : '');
const within = (value: unknown, min: number, max: number, fallback: number): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(Math.min(max, Math.max(min, n)) * 100) / 100 : fallback;
};

function stored(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function normalize(value: unknown): ThemeSettings {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const legacy = stored(LEGACY_KEY);
  return {
    mokiPalette: isPalette(source.mokiPalette) ? source.mokiPalette : DEFAULT_THEME_SETTINGS.mokiPalette,
    mokiMode: isMode(source.mokiMode) ? source.mokiMode : isTheme(legacy) ? legacy : DEFAULT_THEME_SETTINGS.mokiMode,
    cli: isTheme(source.cli) ? source.cli : DEFAULT_THEME_SETTINGS.cli,
    documents: isTheme(source.documents) ? source.documents : DEFAULT_THEME_SETTINGS.documents,
    accent: typeof source.accent === 'string' && HEX.test(source.accent) ? source.accent.toLowerCase() : '',
    theme: typeof source.theme === 'string' && CSS_FILE.test(source.theme) ? source.theme : '',
    snippets: Array.isArray(source.snippets) ? [...new Set(source.snippets.filter((x): x is string => typeof x === 'string' && CSS_FILE.test(x)))].slice(0, 100) : [],
    fontUi: fontName(source.fontUi), fontText: fontName(source.fontText), fontMono: fontName(source.fontMono),
    textSize: within(source.textSize, TEXT_SIZE.min, TEXT_SIZE.max, DEFAULT_THEME_SETTINGS.textSize),
    uiZoom: within(source.uiZoom, UI_ZOOM.min, UI_ZOOM.max, DEFAULT_THEME_SETTINGS.uiZoom),
  };
}

function read(): ThemeSettings {
  try {
    const value = stored(KEY);
    return value ? normalize(JSON.parse(value) as unknown) : normalize({});
  } catch {
    return normalize({});
  }
}

let settings = read();
const listeners = new Set<() => void>();
let installed = false;

export function systemTheme(): Theme {
  try { return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'; } catch { return 'dark'; }
}

export function resolvedTheme(mode: ThemeMode): Theme {
  return mode === 'system' ? systemTheme() : mode;
}

export function savedTheme(): Theme | null {
  return settings.mokiMode === 'system' ? null : settings.mokiMode;
}

export function currentTheme(): Theme {
  return resolvedTheme(settings.mokiMode);
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
}

// Text over a colour: dark on a light one, light on a dark one (relative luminance).
export function textOver(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#1a1a1a' : '#ffffff';
}

function applyAttributes(): void {
  const root = document.documentElement;
  root.dataset.theme = currentTheme();
  root.dataset.mokiPalette = settings.mokiPalette;
  root.dataset.cliTheme = settings.cli;
  root.dataset.docTheme = settings.documents;
  const set = (name: string, value: string) => { if (value) root.style.setProperty(name, value); else root.style.removeProperty(name); };
  const a = settings.accent;
  const rgb = a ? [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16)).join(' ') : '';
  set('--accent', a); set('--cli-accent', a); set('--qi-accent', a);
  set('--accent-soft', a ? `rgb(${rgb} / 0.15)` : '');
  set('--cli-selection', a ? `rgb(${rgb} / 0.26)` : '');
  set('--accent-text', a ? textOver(a) : '');
  set('--font-ui', settings.fontUi ? `"${settings.fontUi}", Inter, "Segoe UI", system-ui, sans-serif` : '');
  set('--font-text', settings.fontText ? `"${settings.fontText}", Inter, "Segoe UI", system-ui, sans-serif` : '');
  set('--font-mono', settings.fontMono ? `"${settings.fontMono}", "Cascadia Code", ui-monospace, monospace` : '');
  set('--text-size', settings.textSize !== DEFAULT_THEME_SETTINGS.textSize ? `${settings.textSize}px` : '');
  window.qa?.setZoom?.(settings.uiZoom);
}

function notify(): void {
  applyAttributes();
  listeners.forEach((listener) => listener());
}

export function themeSettings(): ThemeSettings {
  return settings;
}

export function persistThemeSettings(next: ThemeSettings): void {
  settings = normalize(next);
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* optional */ }
  notify();
}

export function persistTheme(theme: Theme): void {
  persistThemeSettings({ ...settings, mokiMode: theme });
}

export const onThemeSettings = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useThemeSettings = (): ThemeSettings => useSyncExternalStore(onThemeSettings, () => settings, () => DEFAULT_THEME_SETTINGS);

// Call once, before the first render, so the window does not flash the wrong palette.
export function installTheme(): void {
  applyAttributes();
  if (installed) return;
  installed = true;
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY && event.key !== LEGACY_KEY && event.key !== null) return;
    settings = read();
    notify();
  });
  // Ctrl + Shift + wheel: the zoom of the whole window, in steps of 5%.
  window.addEventListener('wheel', (e) => {
    if (!e.ctrlKey || !e.shiftKey) return;
    e.preventDefault();
    const delta = e.deltaY || e.deltaX; // Shift turns the wheel sideways in Chromium
    if (!delta) return;
    persistThemeSettings({ ...settings, uiZoom: Math.round((settings.uiZoom + (delta < 0 ? 0.05 : -0.05)) * 100) / 100 });
  }, { passive: false });
  try {
    window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
      if (settings.mokiMode === 'system') notify();
    });
  } catch { /* optional */ }
}
