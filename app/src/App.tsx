import { useCallback, useEffect, useRef, useState } from 'react';
import { api, focusRoutine, hasBridge, pageParams, type FolderOffer, type ProjectSummary, type Starter, type TerminalRef, type ToolInfo, type WorkspaceInfo } from './api';
import { t, useLang } from './i18n';
import { WorkspaceSync } from './components/WorkspaceSync';
import { hiddenIds, setMenuWorkspace } from './side-menu';
import { Ribbon } from './components/Ribbon';
import { IdeDialog } from './components/IdeDialog';
import { UsageStatus } from './components/UsageStatus';
import { NoteDialog } from './components/NoteDialog';
import { Home } from './screens/Home';
import { refreshUserCss } from './user-css';
import { listenForNotices, type Notice } from './notices';
import { WorkspacePicker } from './screens/WorkspacePicker';
import type { SettingsTab } from './screens/Settings';

// Workspace (pdf.js, xterm...) is the heavy screen. The note and search windows have their own entries (main.tsx) and
// never load this file, so nothing static here reaches them.

// Home and Workspace are not React.lazy: with them lazy, opening a 20k-file project was 4x slower (measured, S6:
// ~970 ms vs ~230 ms; making only Home static fixed it, the exact cause was not isolated). The main window fetches
// Workspace at start and renders it once loaded.
let WorkspaceLoaded: typeof import('./screens/Workspace').Workspace | undefined;
const workspaceLoad = import('./screens/Workspace').then((m) => { WorkspaceLoaded = m.Workspace; });

const LAST_PROJECT = 'qa-last-project';
const recall = () => { try { return window.localStorage.getItem(LAST_PROJECT); } catch { return null; } };
const remember = (id: string | null) => {
  try { if (id) window.localStorage.setItem(LAST_PROJECT, id); else window.localStorage.removeItem(LAST_PROJECT); } catch { /* optional */ }
};

export function App() {
  useLang(); // the whole app re-renders in the new language
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [version, setVersion] = useState('');
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [tools, setTools] = useState<ToolInfo[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  // A project just made: the structured one opens with "Set up"; one opened from a folder says what linking it did.
  const [created, setCreated] = useState<{ id: string; setup: boolean; notice: string } | null>(null);
  const [settings, setSettings] = useState<SettingsTab | null>(null);
  const [offer, setOffer] = useState<FolderOffer | { error: string } | null>(null); // a folder the system asked to open, for the start screen
  useEffect(() => api.onOpenRoutine((target) => { focusRoutine(target); setSettings('routines'); }), []);
  const [launchOnOpen, setLaunchOnOpen] = useState(false);
  const [pendingTerm, setPendingTerm] = useState<TerminalRef | null>(null);
  const [pendingPath, setPendingPath] = useState<string | null>(null); // a file a note window asked to open
  const [pendingNotice, setPendingNotice] = useState<Notice | null>(null); // a clicked notice: its chat or run opens
  // The open workspace. null: the app starts on the workspace picker, like Obsidian's vault switcher.
  const [workspace, setWorkspace] = useState<WorkspaceInfo | null>(null);
  // Another workspace: its own theme and CSS snippets (.moki/themes, .moki/snippets).
  useEffect(() => { if (workspace) void refreshUserCss(); }, [workspace?.path]);
  const [search, setSearch] = useState(false); // the search panel replaces the left list
  const [quickNote, setQuickNote] = useState(false);
  const [ideCompanion, setIdeCompanion] = useState(false);
  const [homeNote, setHomeNote] = useState(0); // a new loose note asked on the start screen: it opens in its main area
  const noteOpener = useRef<HTMLElement | null>(null);
  const openQuickNote = useCallback(() => {
    noteOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuickNote(true);
  }, []);
  const [, setWorkspaceReady] = useState(false);
  useEffect(() => { void workspaceLoad.then(() => setWorkspaceReady(true)); }, []);
  const toggleSearch = useCallback(() => { void window.qa?.openSearchWindow?.(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (!document.querySelector('[aria-modal="true"]') && !(document.activeElement as HTMLElement | null)?.closest('.note-dialog') && (e.ctrlKey || e.metaKey) && (e.shiftKey || projectId) && e.key.toLowerCase() === 'f') { e.preventDefault(); toggleSearch(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleSearch, projectId]);

  // Note windows can show a terminal they started, or open a file they mention, here.
  useEffect(() => {
    const show = (project: string) => { setSettings(null); setProjectId(project); remember(project); };
    const offTerm = window.qa?.onShowTerminal?.((project, terminal) => { setPendingTerm(terminal); show(project); });
    const offPath = window.qa?.onOpenInMain?.((project, path) => { setPendingPath(path); show(project); });
    const offNotice = listenForNotices((n) => { setPendingNotice(n); show(n.project); });
    return () => { offTerm?.(); offPath?.(); offNotice(); };
  }, []);

  // Keeps the same list (and project objects) when nothing changed: a burst of file changes then re-renders nothing.
  const loadProjects = useCallback(() => api.projects().then((next) => setProjects((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))), []);
  const loadTools = useCallback((fresh?: boolean) => { api.integrations(fresh === true).then(setTools).catch(() => { /* keeps the list it has */ }); }, []);

  // "Open in Moki" on a folder, at start and while running: a folder with a project opens it; a new one opens the
  // start screen with the quick-project dialog filled in. Nothing changes when no folder was asked.
  const takeFolder = useCallback(() => {
    const toWorkspace = () => api.workspaces().then((spaces) => setWorkspace(spaces.list.find((w) => w.id === spaces.active) ?? null));
    api.openedFolder().then(async (r) => {
      if (!r) return;
      await toWorkspace();
      setSettings(null); setCreated(null);
      await loadProjects();
      if (r.project) { setProjectId(r.project.id); remember(r.project.id); } else { setProjectId(null); remember(null); setOffer(r); }
    }).catch((e: Error) => { void toWorkspace().catch(() => { /* the picker */ }); setProjectId(null); setOffer({ error: e.message }); });
  }, [loadProjects]);
  useEffect(() => api.onOpenFolder(takeFolder), [takeFolder]);

  useEffect(() => {
    if (!hasBridge()) { setError(t('Moki must be opened with the qa command.')); return; }
    loadTools(); // not awaited: finding the AI tools waits for the PATH read at start (desktop/tool-path.ts), the window must not
    Promise.all([api.session(), api.projects(), api.workspaces()])
      .then(([session, list, spaces]) => {
        setVersion(session.version);
        setProjects(list);
        setMenuWorkspace(spaces.active);
        takeFolder(); // a folder the system asked to open at start
        const params = pageParams();
        const requested = params.get('project');
        // A project asked for at start (checks, shortcuts) opens in the workspace opened last; otherwise the picker comes first.
        if (!requested) { setReady(true); return; }
        setWorkspace(spaces.list.find((w) => w.id === spaces.active) ?? null);
        if (params.get('view') === 'library') setSettings('agents');
        if (params.get('view') === 'launch') setLaunchOnOpen(true);
        const last = requested || recall();
        // A project hidden from the list is not reopened on its own. An explicit request still opens it.
        if (last && list.some((p) => p.id === last) && (requested || !hiddenIds().includes(last))) setProjectId(last);
        setReady(true);
      })
      .catch((e: Error) => setError(e.message));
  }, [loadTools, takeFolder]);

  const open = (id: string) => { setSettings(null); setProjectId(id); setCreated(null); remember(id); };
  const home = () => { setSettings(null); setProjectId(null); setCreated(null); remember(null); void loadProjects(); };
  // New project: Enter on the name (setup false) opens it as is; "Create and customize" opens it with "Set up".
  // With a folder (from "Open a project"), the project is linked to it and says what linking did.
  const create = async (name: string, starter: Starter, tags: string[] = [], setup = true, folder?: string, plugins: string[] = []) => {
    const project = await api.createProject(name, starter, folder, tags);
    // The project exists even when a plugin cannot be turned on: the reason goes in the notice.
    let note = '';
    if (plugins.length) { try { await api.setProjectPlugins(project.id, plugins); } catch (e) { note = e instanceof Error ? e.message : String(e); } }
    // Resolved before open(), so the new project never mounts without its setup/notice.
    const notice = [folder ? (await import('./screens/Workspace')).linkedNotice(project) : '', note].filter(Boolean).join(' ');
    await loadProjects();
    open(project.id);
    setCreated({ id: project.id, setup, notice });
  };
  const onProjectChanged = useCallback(() => { void loadProjects(); }, [loadProjects]);
  // A workspace was opened (picker or switcher): its projects, on the start screen. null goes back to the picker.
  const openWorkspace = (w: WorkspaceInfo | null) => {
    window.qa?.closeSearchWindow?.();
    setSettings(null); setProjectId(null); setCreated(null); remember(null);
    setWorkspace(w);
    if (!w) return;
    setMenuWorkspace(w.id);
    void loadProjects();
  };

  if (error) return <div className="notice"><img src="./favicon.svg" alt="" width={40} height={40} /><h1>{t('Something went wrong')}</h1><p>{error}</p></div>;
  if (!ready) return <div className="notice muted">{t('Loading…')}</div>;

  // A search result: its project, and the file in it.
  const openFound = (id: string, path?: string) => {
    setSearch(false); setSettings(null); setCreated(null);
    setProjectId(id); remember(id);
    if (path) setPendingPath(path);
  };

  const openTerminal = (terminal: TerminalRef, id: string) => {
    setPendingTerm(terminal);
    setSettings(null);
    setProjectId(id);
    remember(id);
  };

  if (!workspace) return <WorkspacePicker version={version} onOpen={openWorkspace} />;

  // The quick note overlays either screen; its project and all open views stay mounted underneath.
  const note = quickNote && <NoteDialog project={null} path={null}
    projects={projects.filter((p) => !hiddenIds().includes(p.id)).map(({ id, name }) => ({ id, name }))}
    onClose={() => { setQuickNote(false); noteOpener.current?.focus(); }} />;
  const sync = <WorkspaceSync path={workspace.path} onLeave={() => openWorkspace(null)} />;
  const project = projects.find((p) => p.id === projectId);
  if (!project) {
    return (
      <>
        <div className="shell">
          <Ribbon onIde={() => setIdeCompanion(true)} settingsOn={settings !== null} onHome={home} onSettings={() => setSettings(settings ? null : 'agents')} onOpenRoutine={(tab) => setSettings(tab ?? 'routines')} onNewNote={settings ? openQuickNote : () => setHomeNote((n) => n + 1)} searchOn={search} onSearch={toggleSearch} />
          <Home offer={offer} onOffer={() => setOffer(null)} newNote={homeNote} projects={projects} tools={tools} version={version} onOpen={open} onCreate={create} settings={settings} onSettings={setSettings} project={null} onTerminal={openTerminal} workspace={workspace} onWorkspace={openWorkspace} search={search} onSearch={toggleSearch} onFound={openFound} onDeleted={() => { void loadProjects(); }} onRenamed={() => { void loadProjects(); }} onToolsChanged={loadTools} />
          <footer className="statusbar"><span className="statusbar-spacer" /><UsageStatus names={Object.fromEntries(projects.map((p) => [p.id, p.name]))} /></footer>
        </div>
        {note}
        {sync}
        {ideCompanion && <IdeDialog project="" tools={tools} onClose={() => setIdeCompanion(false)} onMyAis={() => { setIdeCompanion(false); setSettings('ai'); }} />}
      </>
    );
  }
  return (
    <>
      {!WorkspaceLoaded ? null : <WorkspaceLoaded key={`${workspace.id}:${project.id}`} workspaceId={workspace.id} project={project} tools={tools} onOtherProjectTerminal={openTerminal} onHome={home} onNewLooseNote={openQuickNote} noteProjects={projects.filter((p) => !hiddenIds().includes(p.id)).map(({ id, name }) => ({ id, name }))} settings={settings} onSettings={setSettings} onProjectChanged={onProjectChanged} launchOnOpen={launchOnOpen} startSetup={created?.id === project.id && created.setup} startNotice={created?.id === project.id ? created.notice : ''} pendingTerminal={pendingTerm} onPendingTerminal={() => setPendingTerm(null)} pendingPath={pendingPath} onPendingPath={() => setPendingPath(null)} pendingNotice={pendingNotice} onPendingNotice={() => setPendingNotice(null)} search={search} onSearch={toggleSearch} onFound={openFound} onToolsChanged={loadTools} />}
      {note}
      {sync}
    </>
  );
}
