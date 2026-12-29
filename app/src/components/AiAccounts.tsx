// The accounts Moki uses for each AI (desktop/ai-accounts.ts): Claude Code and Codex profiles, each with its e-mail,
// the one in use marked. Everything Moki starts afterwards uses the chosen one; a tool already running keeps its own.
// Settings › My AIs shows one block per installed AI: each account with whether it is signed in (AccountAuth), "Add
// account" (a new profile and its sign-in; the account in use stays) and hiding an account from Moki (its folder
// stays); the status bar's Usage shows the quick switch for each AI with more than one account.

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, type AiAccounts as Group, type AuthStatus } from '../api';
import { t } from '../i18n';
import { IconEyeOff, IconPlus, IconRefresh } from './Icons';

const STATE_LABEL = { 'signed-in': 'Signed in', 'signed-out': 'Signed out', expired: 'Session expired', unavailable: 'Unavailable', checking: 'Checking' } as const;

// Whether one account is signed in (asked to the AI itself) and its sign-in: the AI's own login opens the browser,
// Moki asks again every 3 s until it is signed in; Cancel stops it, the page link and a code field cover a browser that
// did not open or a page that shows a code. Without id: the account in use of that AI (the status bar's Usage).
export function AccountAuth({ tool, id, onSignedIn }: { tool: string; id?: string; onSignedIn?: () => void }) {
  const [account, setAccount] = useState(id ?? '');
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (id) { setAccount(id); return; }
    api.aiAccounts().then((g) => setAccount(g.find((x) => x.tool === tool)?.accounts.find((a) => a.active)?.id ?? '')).catch(() => {});
  }, [tool, id]);
  const check = useCallback(async (refresh = false): Promise<AuthStatus | null> => {
    if (!account) return null;
    setChecking(true);
    try { const s = await api.aiAccountStatus(tool, account, refresh); setStatus(s); return s; }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); return null; }
    finally { setChecking(false); }
  }, [tool, account]);
  useEffect(() => { void check(); }, [check]);
  const waiting = Boolean(status?.login) && status?.state !== 'signed-in';
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => {
      void check(true).then((s) => {
        if (s?.state !== 'signed-in') return;
        if (s.login) void api.aiAccountLoginCancel(tool, account); // signed in: the AI's login has nothing left to do
        onSignedIn?.();
      });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [waiting, check, tool, account, onSignedIn]);

  const act = (call: () => Promise<unknown>) => { setError(''); call().then(() => check(true), (e: Error) => setError(e.message)); };
  const signIn = () => act(() => api.aiAccountLogin(tool, account));
  const sendCode = (e: FormEvent) => { e.preventDefault(); act(() => api.aiAccountLoginCode(tool, account, code).then(() => setCode(''))); };
  if (!account) return null;
  const state = checking && !status ? 'checking' : status?.state ?? 'checking';
  return (
    <div className="account-auth">
      <div className="account-auth-row">
        <span className={`account-auth-state ${state}`}><span className="account-auth-dot" aria-hidden="true" />{t(STATE_LABEL[state])}</span>
        {waiting ? <>
          <span className="muted small">{t('Waiting for the sign-in in the browser…')}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => act(() => api.aiAccountLoginCancel(tool, account))}>{t('Cancel')}</button>
        </> : <>
          {(state === 'signed-out' || state === 'expired') && <button type="button" className="btn btn-sm" onClick={signIn}>{state === 'expired' ? t('Sign in again') : t('Sign in')}</button>}
          <button type="button" className="icon-btn" disabled={checking} onClick={() => { void check(true); }} title={t('Check again')} aria-label={t('Check again')}><IconRefresh size={14} /></button>
        </>}
      </div>
      {waiting && (
        <form className="account-auth-code" onSubmit={sendCode}>
          {status?.login?.url && <button type="button" className="link small" onClick={() => { void api.openLink(status.login!.url); }}>{t('Open the sign-in page')}</button>}
          <input aria-label={t('Code from the sign-in page')} placeholder={t('Code, if the page shows one')} value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} />
          <button type="submit" className="btn btn-ghost btn-sm" disabled={!code.trim()}>{t('Send')}</button>
        </form>
      )}
      {error && <p className="error small" role="alert">{t(error)}</p>}
    </div>
  );
}

interface Props {
  installed?: string[]; // the AI tools found on this computer: only their accounts show (all when not given)
  compact?: boolean; // the status bar's quick switch: only the choice, for AIs with more than one account
  onChanged?: () => void; // an account changed (the usage is read again)
}

export function AiAccounts({ installed, compact, onChanged }: Props) {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [adding, setAdding] = useState('');
  const [name, setName] = useState('');
  const [showHidden, setShowHidden] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [switched, setSwitched] = useState(false);
  useEffect(() => { api.aiAccounts().then(setGroups).catch((e: Error) => setError(e.message)); }, []);

  const run = async (call: () => Promise<Group[]>, after?: () => void) => {
    setBusy(true); setError('');
    try { setGroups(await call()); onChanged?.(); after?.(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  const add = (tool: string) => (e: FormEvent) => {
    e.preventDefault();
    const before = new Set(groups?.find((g) => g.tool === tool)?.accounts.map((a) => a.id));
    // The new profile is the one that was not there; its sign-in starts at once (the account in use stays).
    void run(() => api.addAiAccount(tool, name).then(async (next) => {
      const made = next.find((g) => g.tool === tool)?.accounts.find((a) => !before.has(a.id));
      if (made) await api.aiAccountLogin(tool, made.id).catch(() => {});
      return next;
    }), () => { setAdding(''); setName(''); });
  };
  const cancel = () => { setAdding(''); setName(''); };
  const mine = (groups ?? []).filter((g) => !installed || installed.includes(g.tool));
  // A process already running keeps its account: the chat starts again in the new one by itself, a terminal does not.
  const failure = error ? <p className="error small" role="alert">{t(error)}</p>
    : switched ? <p className="muted small" role="status">{t('Open terminals stay in the previous account; open a new one to use this one. The chat switches by itself on its next message.')}</p> : null;

  if (compact) {
    const switchable = mine.map((g) => ({ ...g, accounts: g.accounts.filter((a) => !a.hidden) })).filter((g) => g.accounts.length > 1);
    if (!switchable.length) return null;
    return (
      <section className="usage-card">
        <div className="usage-card-title"><strong>{t('Accounts')}</strong></div>
        {switchable.map((g) => (
          <div key={g.tool} className="ai-accounts-quick">
            <span className="muted small">{g.label}</span>
            <div className="choice-grid ai-accounts compact" role="radiogroup" aria-label={t('{tool} account', { tool: g.label })}>
              {g.accounts.map((a) => (
                <label key={a.id} className={`choice${a.active ? ' on' : ''}`} title={a.id}>
                  <input type="radio" name={`account-quick-${g.tool}`} checked={a.active} disabled={busy} onChange={() => { void run(() => api.useAiAccount(g.tool, a.id), () => setSwitched(true)); }} />
                  <span className="choice-title">{a.name}</span>
                </label>
              ))}
            </div>
          </div>
        ))}
        {failure}
      </section>
    );
  }

  if (!mine.length) return failure;
  return (
    <section className="ai-accounts-section">
      <h3>{t('Accounts')}</h3>
      <p className="muted small">{t('Everything Moki opens from now on uses the account chosen for each AI. An AI already running keeps the account it started with.')}</p>
      {mine.map((g) => {
        const hidden = g.accounts.filter((a) => a.hidden);
        const shown = showHidden.has(g.tool) ? g.accounts : g.accounts.filter((a) => !a.hidden);
        return (
          <div key={g.tool} className="ai-accounts-block">
            <h4>{g.label}</h4>
            <div className="choice-grid ai-accounts" role="radiogroup" aria-label={t('{tool} account', { tool: g.label })}>
              {shown.map((a) => (
                <div key={a.id} className={`ai-account${a.hidden ? ' is-hidden' : ''}`}>
                  <label className={`choice${a.active ? ' on' : ''}`} title={a.id}>
                    <input type="radio" name={`account-${g.tool}`} checked={a.active} disabled={busy} onChange={() => { void run(() => api.useAiAccount(g.tool, a.id), () => setSwitched(true)); }} />
                    <span className="choice-title">{a.name}</span>
                    <span className="choice-hint">~/{a.id}</span>
                  </label>
                  <AccountAuth tool={g.tool} id={a.id} onSignedIn={() => { void api.aiAccounts().then(setGroups); onChanged?.(); }} />
                  {!a.active && (
                    <button type="button" className="icon-btn ai-account-hide" disabled={busy} onClick={() => { void run(() => api.hideAiAccount(g.tool, a.id, !a.hidden)); }}
                      title={a.hidden ? t('Show in Moki again') : t('Hide from Moki (the account stays on this computer)')}
                      aria-label={a.hidden ? t('Show {account} in Moki again', { account: a.name }) : t('Hide {account} from Moki', { account: a.name })}>
                      <IconEyeOff size={14} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <div className="ai-accounts-actions">
              {adding === g.tool
                ? <form className="ai-account-add" onSubmit={add(g.tool)}>
                  <input autoFocus aria-label={t('Account name')} placeholder={t('Account name, e.g. work')} value={name} maxLength={40} disabled={busy}
                    onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') cancel(); }} />
                  <button className="btn btn-sm" type="submit" disabled={busy || !name.trim()}>{t('Create and sign in')}</button>
                  <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={cancel}>{t('Cancel')}</button>
                </form>
                : <button className="btn btn-ghost btn-sm" type="button" onClick={() => { setAdding(g.tool); setName(''); }}>
                  <IconPlus size={14} />{t('Add {tool} account', { tool: g.label })}
                </button>}
              {hidden.length > 0 && adding !== g.tool && (
                <button type="button" className="link small" onClick={() => setShowHidden((s) => { const n = new Set(s); if (!n.delete(g.tool)) n.add(g.tool); return n; })}>
                  {showHidden.has(g.tool) ? t('Hide the hidden accounts') : t('Show hidden ({n})', { n: hidden.length })}
                </button>
              )}
            </div>
          </div>
        );
      })}
      {failure}
    </section>
  );
}
