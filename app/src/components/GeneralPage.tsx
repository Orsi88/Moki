// Settings › General: the workspace's preferences (<workspace>/preferences.json, scripts/lib/preferences.ts) - where
// pasted pictures go, where exports are offered, how a Markdown file opens, the deliverable language of new projects -
// and Moki's version with a check for updates (the ribbon's update button installs it).
import { useEffect, useState } from 'react';
import { api, DELIVERABLE_LANGUAGES, type Preferences, type UpdateInfo } from '../api';
import { t } from '../i18n';
import { Row } from './ThemesPage';

export function GeneralPage() {
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [images, setImages] = useState('');
  const [version, setVersion] = useState('');
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    api.preferences().then((p) => { setPrefs(p); setImages(p.imagesFolder); }).catch((e: Error) => setError(e.message));
    api.session().then((s) => setVersion(s.version)).catch(() => {});
  }, []);
  const saved = (p: Preferences | null) => { if (p) { setPrefs(p); setImages(p.imagesFolder); setError(''); } };
  const set = <K extends keyof Preferences>(key: K, value: Preferences[K]) => { api.setPreference(key, value).then(saved).catch((e: Error) => setError(e.message)); };
  const commitImages = () => { if (prefs && images.trim() !== prefs.imagesFolder) set('imagesFolder', images.trim()); };
  const check = () => {
    setChecking(true);
    api.checkUpdate(true).then(setUpdate).catch((e: Error) => setError(e.message)).finally(() => setChecking(false));
  };
  if (!prefs) return <div className="settings-rows"><h1>{t('General')}</h1>{error && <p className="error small">{error}</p>}</div>;

  return (
    <div className="settings-rows">
      <h1>{t('General')}</h1>
      <p className="muted">{t('Preferences of this workspace, for every project in it.')}</p>
      {error && <p className="error small">{error}</p>}

      <section className="set-section">
        <h2>{t('Documents')}</h2>
        <Row name={t('Folder of pasted pictures')} hint={t('A picture pasted into a document is saved in this folder, beside the document.')}>
          <input type="text" className="set-row-input" value={images} aria-label={t('Folder of pasted pictures')} spellCheck={false}
            onChange={(e) => setImages(e.target.value)} onBlur={commitImages} onKeyDown={(e) => { if (e.key === 'Enter') commitImages(); }} />
        </Row>
        <Row name={t('A Markdown file opens')} hint={t('In the formatted editor, or for reading (Edit switches it).')}>
          <select value={prefs.markdownOpens} aria-label={t('A Markdown file opens')} onChange={(e) => set('markdownOpens', e.target.value as Preferences['markdownOpens'])}>
            <option value="edit">{t('To edit')}</option>
            <option value="preview">{t('To read')}</option>
          </select>
        </Row>
        <Row name={t('Export folder')} hint={prefs.exportFolder || t('The save dialog of exports and copies opens where the system last saved.')}>
          <button type="button" className="btn btn-sm" onClick={() => { api.choosePreferenceFolder().then(saved).catch((e: Error) => setError(e.message)); }}>{t('Choose…')}</button>
          {prefs.exportFolder && <button type="button" className="btn btn-ghost btn-sm" onClick={() => set('exportFolder', '')}>{t('Clear')}</button>}
        </Row>
      </section>

      <section className="set-section">
        <h2>{t('New projects')}</h2>
        <Row name={t('Deliverable language')} hint={t('The language of the documents of a project created from now on (each project can change it).')}>
          <select value={prefs.deliverableLanguage} aria-label={t('Deliverable language')} onChange={(e) => set('deliverableLanguage', e.target.value)}>
            <option value="">{t('English (Moki default)')}</option>
            {DELIVERABLE_LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </Row>
      </section>

      <section className="set-section">
        <h2>{t('About Moki')}</h2>
        <Row name={t('Version {version}', { version })} hint={!update ? t('Moki checks for a new version when it opens; the update button in the left bar installs it.')
          : update.newer ? t('Moki {version} is available: click the update button in the left bar.', { version: update.latest }) : t('Moki is up to date ({version}).', { version: update.current })}>
          <button type="button" className="btn btn-sm" disabled={checking} onClick={check}>{checking ? t('Checking for updates…') : t('Check now')}</button>
        </Row>
      </section>
    </div>
  );
}
