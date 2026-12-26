// Settings › General: the workspace's preferences (<workspace>/preferences.json, scripts/lib/preferences.ts) - where
// pasted pictures go, where exports are offered, how a Markdown file opens, the deliverable language of new projects -
// and Moki's version with a check for updates (the ribbon's update button installs it).
import { useEffect, useState } from 'react';
import { api, DELIVERABLE_LANGUAGES, type Preferences, type UpdateInfo } from '../api';
import { t } from '../i18n';
import { ListHead } from './ListPage';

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
  if (!prefs) return <div className="list-page routines-page"><ListHead title={t('General')} intro={t('Preferences of this workspace, for every project in it.')} />{error && <p className="result warn" role="alert">{error}</p>}</div>;

  return (
    <div className="list-page routines-page">
      <ListHead title={t('General')} intro={t('Preferences of this workspace, for every project in it.')} />
      {error && <p className="result warn" role="alert">{error}</p>}
      <div>
        <section className="routine-section">
          <header><h2>{t('Documents and exports')}</h2><p className="muted small">{t('How documents open and where their pictures and exports go.')}</p></header>
          <div className="routine-fields">
            <label>{t('Folder of pasted pictures')}
              <input type="text" value={images} spellCheck={false} onChange={(e) => setImages(e.target.value)} onBlur={commitImages} onKeyDown={(e) => { if (e.key === 'Enter') commitImages(); }} />
              <span className="muted small">{t('A picture pasted into a document is saved in this folder, beside the document.')}</span>
            </label>
            <label>{t('A Markdown file opens')}
              <select value={prefs.markdownOpens} onChange={(e) => set('markdownOpens', e.target.value as Preferences['markdownOpens'])}>
                <option value="edit">{t('To edit')}</option>
                <option value="preview">{t('To read')}</option>
              </select>
              <span className="muted small">{t('In the formatted editor, or for reading (Edit switches it).')}</span>
            </label>
            <label className="routine-wide">{t('Export folder')}
              <input type="text" readOnly value={prefs.exportFolder} placeholder={t('The save dialog of exports and copies opens where the system last saved.')} />
              <span className="routine-actions">
                <button type="button" className="btn btn-sm" onClick={() => { api.choosePreferenceFolder().then(saved).catch((e: Error) => setError(e.message)); }}>{t('Choose…')}</button>
                {prefs.exportFolder && <button type="button" className="btn btn-ghost btn-sm" onClick={() => set('exportFolder', '')}>{t('Clear')}</button>}
              </span>
            </label>
          </div>
        </section>

        <section className="routine-section">
          <header><h2>{t('New projects')}</h2></header>
          <div className="routine-fields">
            <label>{t('Deliverable language')}
              <select value={prefs.deliverableLanguage} onChange={(e) => set('deliverableLanguage', e.target.value)}>
                <option value="">{t('English (Moki default)')}</option>
                {DELIVERABLE_LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
              <span className="muted small">{t('The language of the documents of a project created from now on (each project can change it).')}</span>
            </label>
          </div>
        </section>

        <section className="routine-section">
          <header><h2>{t('About Moki')}</h2><p className="muted small">{!update ? t('Moki checks for a new version when it opens; the update button in the left bar installs it.')
            : update.newer ? t('Moki {version} is available: click the update button in the left bar.', { version: update.latest }) : t('Moki is up to date ({version}).', { version: update.current })}</p></header>
          <div className="routine-actions">
            <strong>{t('Version {version}', { version })}</strong>
            <button type="button" className="btn btn-sm" disabled={checking} onClick={check}>{checking ? t('Checking for updates…') : t('Check now')}</button>
          </div>
        </section>
      </div>
    </div>
  );
}
