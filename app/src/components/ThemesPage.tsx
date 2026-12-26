// Settings › Themes, laid out like Obsidian's Appearance: one setting per line (name and what it does on the left, the
// control on the right), in sections - modes, accent colour (a palette or any colour), the workspace's themes and CSS
// snippets (<workspace>/.moki/themes, /snippets; user-css.ts loads them), fonts, documents' text size and the zoom of
// the whole interface. Everything is kept on this computer (theme.ts); the .css files travel with the workspace.

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { api } from '../api';
import { t } from '../i18n';
import { DEFAULT_THEME_SETTINGS, MOKI_PALETTES, persistThemeSettings, TEXT_SIZE, UI_ZOOM, useThemeSettings, type MokiPalette, type Theme, type ThemeMode } from '../theme';
import { refreshUserCss } from '../user-css';
import { IconFolder, IconRefresh } from './Icons';

const paletteName = (palette: MokiPalette): string => ({
  amber: t('🧈 Moki classic'),
  blue: t('🌊 Ocean blue'),
  purple: t('🔮 Cosmic purple'),
  green: t('👽 Green light'),
  red: t('👀 Red better'),
}[palette]);

// Fonts offered in the font fields: the computer's (when the browser may list them), else common ones.
const COMMON_FONTS = ['Inter', 'Segoe UI', 'Arial', 'Calibri', 'Verdana', 'Georgia', 'Times New Roman', 'Atkinson Hyperlegible', 'OpenDyslexic', 'Cascadia Code', 'Consolas', 'JetBrains Mono', 'Fira Code'];
type FontApi = { queryLocalFonts?: () => Promise<{ family: string }[]> };

export function Row({ name, hint, children }: { name: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="set-row">
      <div className="set-row-text"><span className="set-row-name">{name}</span>{hint && <span className="set-row-hint">{hint}</span>}</div>
      <div className="set-row-control">{children}</div>
    </div>
  );
}

// A font name, kept when the field is left or Enter is pressed (not on each key: a name has spaces in it).
function FontField({ value, label, onChange }: { value: string; label: string; onChange: (value: string) => void }) {
  const [draft, setDraft] = useState(value);
  const commit = () => { if (draft.trim() !== value) onChange(draft.trim()); };
  return <input type="text" list="theme-fonts" className="set-row-input" value={draft} placeholder={t('Moki default')} aria-label={label} spellCheck={false}
    onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} />;
}

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch${on ? ' on' : ''}`} onClick={() => onChange(!on)}><span /></button>;
}

export function ThemesPage() {
  const settings = useThemeSettings();
  const set = <K extends keyof typeof settings>(key: K, value: typeof settings[K]) => persistThemeSettings({ ...settings, [key]: value });
  const [files, setFiles] = useState<{ themes: string[]; snippets: string[] }>({ themes: [], snippets: [] });
  const [fonts, setFonts] = useState<string[]>(COMMON_FONTS);
  const [error, setError] = useState('');
  const load = () => { api.appearanceFiles().then(setFiles).catch((e: Error) => setError(e.message)); };
  useEffect(load, []);
  useEffect(() => {
    const query = (window as unknown as FontApi).queryLocalFonts;
    if (!query) return;
    query().then((list) => { const names = [...new Set(list.map((f) => f.family))].sort((a, b) => a.localeCompare(b)); if (names.length) setFonts(names); }).catch(() => { /* not allowed: the common ones */ });
  }, []);
  const reload = () => { load(); void refreshUserCss(); };
  const folder = (kind: 'themes' | 'snippets') => { api.openAppearanceFolder(kind).then(load).catch((e: Error) => setError(e.message)); };
  const folderButtons = (kind: 'themes' | 'snippets') => (
    <>
      <button type="button" className="icon-btn" title={t('Open the folder')} aria-label={t('Open the folder')} onClick={() => folder(kind)}><IconFolder size={15} /></button>
      <button type="button" className="icon-btn" title={t('Reload')} aria-label={t('Reload')} onClick={reload}><IconRefresh size={15} /></button>
    </>
  );
  const modes = (system: boolean): { id: Theme | ThemeMode; label: string }[] => [
    ...(system ? [{ id: 'system' as const, label: t('Follow system') }] : []),
    { id: 'light', label: t('Light') }, { id: 'dark', label: t('Dark') },
  ];
  const fontField = (key: 'fontUi' | 'fontText' | 'fontMono', label: string) => (
    <FontField key={`${key}:${settings[key]}`} value={settings[key]} label={label} onChange={(v) => set(key, v)} />
  );
  const missingTheme = settings.theme && !files.themes.includes(settings.theme);

  return (
    <div className="settings-themes settings-rows">
      <h1>{t('Themes')}</h1>
      <p className="muted">{t('How Moki looks on this computer. Themes and CSS snippets are files of the workspace, like an Obsidian vault.')}</p>
      {error && <p className="error small">{error}</p>}
      <datalist id="theme-fonts">{fonts.map((f) => <option key={f} value={f} />)}</datalist>

      <section className="set-section">
        <h2>{t('Appearance')}</h2>
        <Row name={t('Moki mode')} hint={t('Light, dark, or the same as the system.')}>
          <select value={settings.mokiMode} onChange={(e) => set('mokiMode', e.target.value as ThemeMode)} aria-label={t('Moki mode')}>
            {modes(true).map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </Row>
        <Row name={t('CLI theme')} hint={t('Choose whether the CLI uses a light or dark palette.')}>
          <select value={settings.cli} onChange={(e) => set('cli', e.target.value as Theme)} aria-label={t('CLI theme')}>
            {modes(false).map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </Row>
        <Row name={t('Document and file theme')} hint={t('Choose whether documents and files use a light or dark palette.')}>
          <select value={settings.documents} onChange={(e) => set('documents', e.target.value as Theme)} aria-label={t('Document and file theme')}>
            {modes(false).map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </Row>
      </section>

      <section className="set-section">
        <h2>{t('Accent color')}</h2>
        <Row name={t('Palette')} hint={t('The colours of the interface, ready-made.')}>
          <div className="theme-dots" role="radiogroup" aria-label={t('Moki palette')}>
            {MOKI_PALETTES.map((p) => (
              <button type="button" key={p.id} role="radio" aria-checked={settings.mokiPalette === p.id} title={paletteName(p.id)} aria-label={paletteName(p.id)}
                className={`theme-dot${settings.mokiPalette === p.id ? ' on' : ''}`} style={{ '--theme-dark': p.dark, '--theme-light': p.light } as CSSProperties}
                onClick={() => set('mokiPalette', p.id)} />
            ))}
          </div>
        </Row>
        <Row name={t('Accent color of your own')} hint={t('Any colour for buttons, links and highlights, over the palette. Moki picks the text colour on it.')}>
          <input type="color" value={settings.accent || MOKI_PALETTES.find((p) => p.id === settings.mokiPalette)?.dark || '#f1d27c'} aria-label={t('Accent color of your own')}
            onChange={(e) => set('accent', e.target.value)} />
          {settings.accent && <button type="button" className="icon-btn" title={t('Back to the palette colour')} aria-label={t('Back to the palette colour')} onClick={() => set('accent', '')}>↺</button>}
        </Row>
      </section>

      <section className="set-section">
        <h2>{t('Themes')}</h2>
        <Row name={t('Theme')} hint={missingTheme ? t('{file} is not in the themes folder any more.', { file: settings.theme }) : t('A .css file in .moki/themes of the workspace changes the whole look.')}>
          <select value={settings.theme} onChange={(e) => set('theme', e.target.value)} aria-label={t('Theme')}>
            <option value="">{t('Moki (default)')}</option>
            {missingTheme && <option value={settings.theme}>{settings.theme}</option>}
            {files.themes.map((f) => <option key={f} value={f}>{f.replace(/\.css$/i, '')}</option>)}
          </select>
          {folderButtons('themes')}
        </Row>
      </section>

      <section className="set-section">
        <h2>{t('CSS snippets')}</h2>
        <Row name={t('Snippets folder')} hint={t('Small .css files in .moki/snippets of the workspace, each turned on or off here.')}>{folderButtons('snippets')}</Row>
        {files.snippets.length === 0 && <p className="muted small set-empty">{t('No snippets yet: put .css files in the folder and reload.')}</p>}
        {files.snippets.map((f) => (
          <Row key={f} name={f.replace(/\.css$/i, '')}>
            <Switch on={settings.snippets.includes(f)} label={f} onChange={(on) => set('snippets', on ? [...settings.snippets, f] : settings.snippets.filter((x) => x !== f))} />
          </Row>
        ))}
      </section>

      <section className="set-section">
        <h2>{t('Fonts')}</h2>
        <Row name={t('Interface font')} hint={t('Menus, buttons and lists.')}>{fontField('fontUi', t('Interface font'))}</Row>
        <Row name={t('Text font')} hint={t('Documents and notes, reading and editing.')}>{fontField('fontText', t('Text font'))}</Row>
        <Row name={t('Code font')} hint={t('Code, Markdown source and terminals.')}>{fontField('fontMono', t('Code font'))}</Row>
        <Row name={t('Text size')} hint={t('The text of documents and notes.')}>
          <input type="range" min={TEXT_SIZE.min} max={TEXT_SIZE.max} step={1} value={settings.textSize} aria-label={t('Text size')} onChange={(e) => set('textSize', Number(e.target.value))} />
          <span className="set-row-value">{settings.textSize}px</span>
        </Row>
      </section>

      <section className="set-section">
        <h2>{t('Zoom')}</h2>
        <Row name={t('Interface zoom')} hint={t('Everything in Moki, larger or smaller. Ctrl + Shift + wheel does the same.')}>
          <input type="range" min={UI_ZOOM.min * 100} max={UI_ZOOM.max * 100} step={5} value={Math.round(settings.uiZoom * 100)} aria-label={t('Interface zoom')} onChange={(e) => set('uiZoom', Number(e.target.value) / 100)} />
          <span className="set-row-value">{Math.round(settings.uiZoom * 100)}%</span>
        </Row>
      </section>

      <div className="set-footer">
        <button type="button" className="btn btn-ghost" onClick={() => persistThemeSettings(DEFAULT_THEME_SETTINGS)}
          title={t('Palette, modes, colour, fonts, sizes and zoom back to Moki\'s; the theme and every snippet off.')}>{t('Restore default themes')}</button>
      </div>
    </div>
  );
}
