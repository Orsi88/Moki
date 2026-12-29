// Settings › General: the workspace's preferences (<workspace>/preferences.json, scripts/lib/preferences.ts) - where
// pasted pictures go, where exports are offered, how a Markdown file opens, the deliverable language of new projects,
// the notices of each kind and their sounds (app/src/notices.ts) -
// and Moki's version with a check for updates (the ribbon's update button installs it).
import { useEffect, useState } from 'react';
import { speak, systemVoices } from '../voice';
import { api, DELIVERABLE_LANGUAGES, NOTIFY_SOUNDS, type NotifySound, type Preferences, type UpdateInfo } from '../api';
import { playSound } from '../notices';
import { IconPlay } from './Icons';
import { lang, t } from '../i18n';
import { ListHead } from './ListPage';

const SOUND_NAMES: Record<NotifySound, string> = { off: 'Off', silent: 'On, no sound', chime: 'Chime', bell: 'Bell', pop: 'Pop', double: 'Double beep' };
const KINDS = [
  { key: 'notifyChat', label: 'An AI answered in a chat', hint: 'Or stopped with an error.' },
  { key: 'notifyActivities', label: 'An activity finished', hint: 'Or waits for your approval or answer, or is blocked.' },
  { key: 'notifyOperations', label: 'A step of an operation', hint: 'Delivered, waits for your approval, or failed.' },
] as const;

export function GeneralPage() {
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [images, setImages] = useState('');
  const [version, setVersion] = useState('');
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [voices, setVoices] = useState<{ name: string; lang: string }[]>([]);
  useEffect(() => { void systemVoices().then((list) => setVoices(list.map((v) => ({ name: v.name, lang: v.lang })))); }, []);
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
          <header><h2>{t('Notifications')}</h2><p className="muted small">{t('A notice when work ends in a chat, activity or operation you are not looking at, each kind with its sound. A project can turn them off in its settings.')}</p></header>
          <div className="routine-fields">
            {KINDS.map((k) => (
              <label key={k.key}>{t(k.label)}
                <span className="notice-sound">
                  <select value={prefs[k.key]} onChange={(e) => { const sound = e.target.value as NotifySound; set(k.key, sound); playSound(sound); }}>
                    {NOTIFY_SOUNDS.map((s) => <option key={s} value={s}>{t(SOUND_NAMES[s])}</option>)}
                  </select>
                  <button type="button" className="icon-btn" title={t('Play the sound')} aria-label={t('Play the sound of: {kind}', { kind: t(k.label) })}
                    disabled={prefs[k.key] === 'off' || prefs[k.key] === 'silent'} onClick={() => playSound(prefs[k.key])}><IconPlay size={14} /></button>
                </span>
                <span className="muted small">{t(k.hint)}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="routine-section">
          <header><h2>{t('Voice in the chat')}</h2><p className="muted small">{t('The microphone turns your speech into text on this computer; the speaker reads an answer aloud with the system voices. The audio never leaves your computer.')}</p></header>
          <div className="routine-fields">
            <label>{t('Speech recognition')}
              <select value={prefs.voiceModel} onChange={(e) => set('voiceModel', e.target.value as Preferences['voiceModel'])}>
                <option value="base">{t('Fast')}</option>
                <option value="small">{t('Accurate')}</option>
              </select>
              <span className="muted small">{t('Downloaded once, the first time you use the microphone, after you agree. Accurate gets names and technical terms wrong less often, and takes a little longer.')}</span>
            </label>
            <label>{t('Reading voice')}
              <span className="notice-sound">
                <select value={prefs.voiceName} onChange={(e) => set('voiceName', e.target.value)}>
                  <option value="">{t('The voice of the app language')}</option>
                  {voices.map((v) => <option key={v.name} value={v.name}>{`${v.name} (${v.lang})`}</option>)}
                </select>
                <button type="button" className="icon-btn" title={t('Listen to this voice')} aria-label={t('Listen to this voice')}
                  onClick={() => { void speak('settings', t('This is how Moki reads an answer.'), prefs.voiceName, prefs.voiceRate); }}><IconPlay size={14} /></button>
              </span>
            </label>
            <label>{t('Reading speed')}
              <select value={String(prefs.voiceRate)} onChange={(e) => set('voiceRate', Number(e.target.value))}>
                {[0.75, 1, 1.25, 1.5, 1.75].map((r) => <option key={r} value={String(r)}>{`${r.toLocaleString(lang)}×`}</option>)}
              </select>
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
