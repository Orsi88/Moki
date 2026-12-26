// The ribbon's update button: Moki asks GitHub for its latest release when it opens and every few hours (the service
// keeps the answer an hour); a newer version lights the button. A click checks now, or, with a newer version, asks
// to update: the edits on screen are saved, the verified installer runs and Moki opens again updated (Windows; on
// macOS and Linux the release page opens).
import { useCallback, useEffect, useState } from 'react';
import { api, type UpdateInfo } from '../api';
import { flushEdits } from '../debounce';
import { alertDialog, confirmDialog } from '../dialogs';
import { t } from '../i18n';
import { IconUpdate } from './Icons';

const EVERY_MS = 6 * 60 * 60_000;

export function UpdateButton() {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [busy, setBusy] = useState<'checking' | 'installing' | null>(null);
  const check = useCallback((now: boolean) => api.checkUpdate(now).then((next) => { setInfo(next); return next; }), []);
  useEffect(() => {
    const quiet = () => { check(false).catch(() => {}); }; // offline or limited: the button just stays as it is
    const first = window.setTimeout(quiet, 5000);
    const every = window.setInterval(quiet, EVERY_MS);
    return () => { window.clearTimeout(first); window.clearInterval(every); };
  }, [check]);

  const click = async () => {
    if (busy) return;
    let now = info;
    if (!now?.newer) {
      setBusy('checking');
      try { now = await check(true); } catch (e) { setBusy(null); await alertDialog(e instanceof Error ? e.message : String(e), { title: t('Could not check for updates') }); return; }
      setBusy(null);
      if (!now.newer) { await alertDialog(t('Moki is up to date ({version}).', { version: now.current }), { title: t('Updates') }); return; }
    }
    if (!now.installable) {
      if (await confirmDialog(t('Moki {latest} is available (you have {current}). Open its page to download it?', { latest: now.latest, current: now.current }), { title: t('Update Moki'), confirmLabel: t('Open the page') })) void api.openLink(now.page);
      return;
    }
    if (!await confirmDialog(t('Moki {latest} is available (you have {current}). Moki saves what is open, closes, installs it and opens again. Open terminals are closed.', { latest: now.latest, current: now.current }), { title: t('Update Moki'), confirmLabel: t('Update') })) return;
    flushEdits();
    setBusy('installing');
    try { await api.installUpdate(); } catch (e) { setBusy(null); await alertDialog(e instanceof Error ? e.message : String(e), { title: t('Moki was not updated') }); }
  };

  const label = busy === 'installing' ? t('Downloading the update…') : busy === 'checking' ? t('Checking for updates…')
    : info?.newer ? t('Moki {version} is available: click to update', { version: info.latest }) : t('Check for updates');
  return (
    <button type="button" className={`icon-btn update-btn${info?.newer ? ' accent has-update' : ''}${busy ? ' busy' : ''}`} onClick={() => { void click(); }}
      disabled={busy === 'installing'} title={label} aria-label={label}><IconUpdate size={19} /></button>
  );
}
