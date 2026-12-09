// The person's own CSS (Settings › Themes): the chosen theme of <workspace>/.moki/themes and the snippets that are on
// in <workspace>/.moki/snippets, as <style> elements after Moki's own (so they win at the same specificity). Loaded
// again when the choice changes, when another workspace opens, and on "Reload". A file that is gone is left out.
import { api } from './api';
import { onThemeSettings, themeSettings } from './theme';

let turn = 0; // only the newest load is applied

function styleEl(id: string): HTMLStyleElement {
  let el = document.getElementById(id) as HTMLStyleElement | null;
  if (!el) { el = document.createElement('style'); el.id = id; document.head.append(el); }
  return el;
}

export async function refreshUserCss(): Promise<void> {
  const n = ++turn;
  const { theme, snippets } = themeSettings();
  const read = (kind: 'themes' | 'snippets', name: string) => api.appearanceCss(kind, name).catch(() => '');
  const [themeCss, ...snippetCss] = await Promise.all([theme ? read('themes', theme) : Promise.resolve(''), ...snippets.map((s) => read('snippets', s))]);
  if (n !== turn) return;
  styleEl('moki-user-theme').textContent = themeCss;
  styleEl('moki-user-snippets').textContent = snippetCss.map((css, i) => `/* ${snippets[i].replace(/\*\//g, '')} */\n${css}`).join('\n\n');
}

let installed = false;
let last = '';
export function installUserCss(): void {
  if (installed || !window.qa) return;
  installed = true;
  const key = () => { const s = themeSettings(); return `${s.theme}\n${s.snippets.join('\n')}`; };
  last = key();
  void refreshUserCss();
  onThemeSettings(() => { const k = key(); if (k !== last) { last = k; void refreshUserCss(); } });
}
