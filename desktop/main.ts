// Electron main process of the Moki desktop app. Opens one window,
// exposes the service to the UI through a single validated IPC channel, runs
// the embedded terminals, and watches the open project folder so files written
// by the AI tools appear live.

import { downloadModel, isVoiceModel, modelReady, modelSize, serveVoice, VOICE_SCHEME } from './voice-models.ts';
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, protocol, screen, session, shell, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { existsSync, writeFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, workspaceDir } from '../scripts/lib/repo.mjs';
import { TOOLS, isProject, isTool, linkedFolders, projectRepository, projectSummary, projectsDir, which, type ToolKey } from '../scripts/lib/core.ts';
import { folderArg } from './shell-folder.ts';
import { callService, createService, servedFile, servedImages, type CallResult } from './service.ts';
import { FILE_SCHEME, createFileGrants } from './file-protocol.ts';
import { PREVIEW_SCHEME, createPreviewGrants } from './html-preview.ts';
import { watchProject } from './project-watch.ts';
import { launchInTerminal, launchTool, openFolder } from './launcher.ts';
import { notebookKey, noteQuery, parseNoteRequest, type NoteRequest } from './notes.ts';
import { setWorkspaceEnv } from './workspaces.ts';
import { appChooser } from './open-with.ts';
import { spawn } from 'node:child_process';
import { pdfcraftAvailable, runPdfcraft } from './pdfcraft.ts';
import { createTerminals, shellSpec } from './terminals.ts';
import { memoryUsage, planUsage, type AppProcessKind, type WindowKind } from './usage.ts';
import { fixToolPath, pathReady } from './tool-path.ts';
import { ASSIST_TOOLS, NOTE_HELPERS, assistPrompt, runAssist, type AssistTool, type NoteHelper } from './note-assist.ts';
import { organizePrompt, readPlan, type OrganizeCandidate, type OrganizeStep } from './hudson.ts';
import { configPrompt, readConfigPlan, type ConfigPlan } from './configurator.ts';
import { describeSwitches, resolveSwitches } from './chromium-switches.ts';
import { startRoutineHost } from './routine-host.ts';
import { createParseClient } from './parse-pool.ts';
import { createArtifactViewer } from './artifact-viewer-host.ts';

const DIST = dirname(fileURLToPath(import.meta.url)); // app/dist-electron
const UI = join(DIST, '..', 'dist'); // app/dist, inside the app (not the framework folder)
const voiceModels = () => join(app.getPath('userData'), 'voice-models'); // Whisper for the chat's microphone (desktop/voice-models.ts)
const ICON = join(UI, 'icon-512.png'); // 512 is enough for a window icon; the 1254 px icon.png stays for the installers
const CUP = join(UI, 'notify-cup.png');
let quitting = false;
// The tool runner must be a real file on disk: in the installer it is unpacked from app.asar.
process.env.QA_RUN_TOOL = join(DIST, 'run-tool.mjs').replace(`app.asar${sep}`, `app.asar.unpacked${sep}`);
// Moki's MCP server, which the AI tools started from the app get (bundled from ide/mcp/server.ts), unpacked the same way.
process.env.QA_MCP_SERVER = join(DIST, 'mcp.mjs').replace(`app.asar${sep}`, `app.asar.unpacked${sep}`);

// The workspace each running terminal started in: switching workspace leaves terminals running, and what they do
// when they end (an operation step, scratch cleanup) belongs to their workspace, not to the one on screen.
const termWorkspace = new Map<string, string>();
const sameDir = (a: string, b: string) => (process.platform === 'win32' ? resolve(a).toLowerCase() === resolve(b).toLowerCase() : resolve(a) === resolve(b));
// Terminals started out of sight (operation steps, routines): they do not come back as tabs when their project opens
// again; the step's card shows one on request.
const backstage = new Set<string>();
const inOpenWorkspace = (id: string) => sameDir(termWorkspace.get(id) ?? workspaceDir(ROOT), workspaceDir(ROOT));

// A terminal that ended may have run a step of an operation: the run learns it here, even when its project or its
// workspace is not on screen.
const terminals = createTerminals((channel, id, payload) => win?.webContents.send(channel, id, payload), (id, project) => {
  const workspace = termWorkspace.get(id) ?? workspaceDir(ROOT);
  termWorkspace.delete(id);
  backstage.delete(id);
  if (project) { try { service.operationStepExited(project, id, workspace); } catch { /* a run that is gone */ } }
  // Scratch files are not kept: the last terminal of a project takes its temporary/ (requests, pasted prints, renders)
  // and its --mcp-config files with it; with no terminal left at all, the workspace's scratch files go too. Only in the
  // open workspace: another workspace's files are cleaned the next time one of its terminals ends there.
  if (!sameDir(workspace, workspaceDir(ROOT))) return;
  const left = terminals.list().filter((t) => inOpenWorkspace(t.id));
  try {
    if (project && !left.some((t) => t.project === project)) { void service.cleanProject(project).catch(() => { /* next time */ }); service.cleanWorkspaceScratch(project); }
    if (!left.length) service.cleanWorkspaceScratch();
  } catch { /* a project that is gone */ }
});

// QA_FAKE_TOOLS (UI tests only): every AI tool looks installed; AI launches are faked.
const fakeTools = process.env.QA_FAKE_TOOLS === '1';
const artifacts = createArtifactViewer(() => win, (url) => { void shell.openExternal(url); }, fakeTools,
  (key) => win?.webContents.send('qa:chat-shortcut', key));
// A live chat changed: the window is told at most every CHAT_NOTIFY_MS per conversation, and reads it then.
const CHAT_NOTIFY_MS = 80;
const chatNotices = new Map<string, ReturnType<typeof setTimeout>>();
const chatChanged = (project: string, id: string) => {
  const key = `${project}\0${id}`;
  if (chatNotices.has(key)) return;
  chatNotices.set(key, setTimeout(() => { chatNotices.delete(key); win?.webContents.send('qa:chat-changed', project, id); }, CHAT_NOTIFY_MS));
};

// "Open in Moki" on a folder: kept until the UI takes it (service.openedFolder), so a start before the UI is ready is not lost.
let openedFolder: string | null = folderArg(process.argv, process.cwd(), Boolean(process.defaultApp), app.getAppPath());

const service = createService(ROOT, {
  openedFolder: () => { const folder = openedFolder; openedFolder = null; return folder; },
  artifactViewer: artifacts,
  // QA_HOME (UI tests only, with QA_FAKE_TOOLS): a user folder with made-up Claude accounts instead of the real one.
  ...(fakeTools && process.env.QA_HOME ? { home: process.env.QA_HOME } : {}),
  chatChanged,
  notice: (n) => win?.webContents.send('qa:notice', n),
  // Terminal tools open in a tab of the app; editors, or no node-pty, use the external launcher.
  launch: (tool, prompt, root, plugins = [], extra = []) => (fakeTools ? { opened: true, message: 'fake' }
    : terminals.available() && !TOOLS[tool].clipboard ? launchInTerminal(tool, prompt, root, terminals.prepare, plugins, extra) : launchTool(tool, prompt, root, plugins, extra)),
  ...(fakeTools ? {
    detectTools: () => Object.fromEntries(Object.keys(TOOLS).map((k) => [k, true])) as Record<ToolKey, boolean>,
    which: (command: string) => command,
    runCommand: async (_command: string, args: string[]) => (args[0] === '--version' ? '1.0.0 (fake)' : ''),
    chatCommand: (args) => ({ file: which('node') ?? process.execPath, args: ['-e', args.includes('exec')
      ? "const emit=x=>process.stdout.write(JSON.stringify(x)+'\\n');let text='';process.stdin.setEncoding('utf8');process.stdin.on('data',c=>text+=c);process.stdin.on('end',()=>{emit({type:'thread.started',thread_id:'fake-thread'});emit({type:'item.completed',item:{type:'agent_message',text:'Answer: '+text}});emit({type:'turn.completed'});});"
      : "const readline=require('node:readline'); const emit=x=>process.stdout.write(JSON.stringify(x)+'\\n'); emit({type:'system',subtype:'init',session_id:'fake-session'}); readline.createInterface({input:process.stdin}).on('line',l=>{const text=JSON.parse(l).message.content;emit({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text:'Answer: '+text}}});emit({type:'result',subtype:'success'});});"] }),
  } : { fixPath: () => fixToolPath() }),
  openFolder,
  openPath: (file) => { void shell.openPath(file); },
  reveal: (path) => shell.showItemInFolder(path),
  copy: (text) => clipboard.writeText(text),
  copyImage: (dataUrl) => {
    const image = nativeImage.createFromDataURL(dataUrl);
    if (image.isEmpty()) throw new Error('Could not copy the image.');
    clipboard.writeImage(image);
  },
  appChooser,
  // Word and spreadsheet previews parse on a worker thread; like run-tool.mjs it is a real file, unpacked from app.asar.
  parse: createParseClient({ workerPath: join(DIST, 'parse-worker.mjs').replace(`app.asar${sep}`, `app.asar.unpacked${sep}`) }),
  // PDF comments and page edits: PdfCraft when it is installed, otherwise Moki itself (desktop/pdf-local.ts).
  // A drawing ("Draw") is always written by Moki itself: its shapes are not PdfCraft steps.
  pdfcraft: { available: () => true, run: (steps, root) => (pdfcraftAvailable() && !steps.some((s) => s.tool === 'draw_add') ? runPdfcraft(steps, root) : import('./pdf-local.ts').then((m) => m.runPdfLocal(steps, root))) },
  trash: (path) => shell.trashItem(path),
  // A verified Moki installer (desktop/app-update.ts), run silently into the same folder; it opens Moki again when done.
  // Only the installed app updates itself: a checkout (npm run app) is updated with git.
  ...(app.isPackaged && process.platform === 'win32' ? {
    runInstaller: (file: string) => {
      spawn(file, ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      setTimeout(() => app.quit(), 300);
    },
  } : {}),
  pickFolder: async () => {
    if (!win) return null;
    const r = await dialog.showOpenDialog(win, { title: 'Choose a folder', properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0] ?? null;
  },
  saveFile: async (name, extension, title) => {
    const parent = BrowserWindow.getFocusedWindow() ?? win; // the note window or the main one
    if (!parent) return null;
    const r = await dialog.showSaveDialog(parent, extension
      ? { title: title ?? 'Export the note', defaultPath: `${name}.${extension}`, filters: [{ name: extension.toUpperCase(), extensions: [extension] }] }
      : { title: title ?? 'Export the note', defaultPath: name });
    return r.canceled ? null : r.filePath ?? null;
  },
  pickFile: async (filter) => {
    if (!win) return null;
    const r = await dialog.showOpenDialog(win, { title: filter ? `Choose a ${filter.name} file` : 'Choose a .zip or .md file', properties: ['openFile'], filters: [filter ?? { name: 'ZIP or Markdown', extensions: ['zip', 'md'] }] });
    return r.canceled ? null : r.filePaths[0] ?? null;
  },
  onWorkspace: (dir) => { searchWindow?.close(); setWorkspaceEnv(ROOT, dir); },
  killTerminal: (id) => terminals.kill(id),
  // A terminal started with no tab (a routine's step, an operation step out of sight): it belongs to the open workspace.
  startTerminal: (id, project) => { const error = terminals.start(id, 100, 30, project); if (!error && !termWorkspace.has(id)) termWorkspace.set(id, workspaceDir(ROOT)); terminals.detach(id); if (!error) backstage.add(id); return error; },
  terminalActivity: (id) => terminals.activity(id),
  runningTerminals: (project) => terminals.list().filter((term) => term.project === project && inOpenWorkspace(term.id)).length,
  terminalWorkspaces: () => [...new Set(terminals.list().map((term) => termWorkspace.get(term.id) ?? workspaceDir(ROOT)))],
  terminalAlive: (id) => terminals.alive(id),
  writeTerminal: (id, data) => terminals.write(id, data),
  pasteRequest: (project, id, prompt) => terminals.pasteRequest(project, id, prompt),
});

let win: BrowserWindow | null = null;
let searchWindow: BrowserWindow | null = null;
let watcher: (() => void) | null = null; // stops the watch of the open project
let linkedWatcher: (() => void) | null = null; // stops the watch of the open project's linked folder
const noteWindows = new Map<string, BrowserWindow>();

// Every custom scheme of the app goes in this one list: Electron takes the call once, before 'ready'.
protocol.registerSchemesAsPrivileged([
  { scheme: PREVIEW_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
  // moki-file://<token>/: a PDF or image of the open project, read by URL with Range (desktop/file-protocol.ts).
  { scheme: FILE_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
  // moki-voice://: the speech recognition runtime and the checked Whisper files (desktop/voice-models.ts).
  { scheme: VOICE_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

// The URLs a window may read are granted by qa:call (below) and die with the window or its project.
const files = createFileGrants({
  workspace: () => workspaceDir(ROOT),
  bases: (project) => (isProject(project, ROOT) ? [join(projectsDir(ROOT), project), projectRepository(project, ROOT)].filter(Boolean) : null),
});
const previews = createPreviewGrants({ workspace: () => workspaceDir(ROOT), bases: (project) => isProject(project, ROOT) ? [join(projectsDir(ROOT), project), projectRepository(project, ROOT)].filter(Boolean) : null });
const granting = new Set<number>(); // windows whose end is already watched

// A PDF or image the UI reads comes with the URL it loads it from, granted to the window that asked (nothing else sends bytes).
function withFileUrl(sender: WebContents, project: unknown, result: CallResult): CallResult {
  const file = result.ok ? servedFile(result.value) : undefined;
  if (!result.ok || !file) return result;
  const url = typeof project === 'string' ? (result.value as { kind?: string }).kind === 'html' ? previews.grant(sender.id, project, file) : files.grant(sender.id, project, file) : null;
  if (!url) return { ok: false, error: 'File not found.' };
  if (!granting.has(sender.id)) {
    granting.add(sender.id);
    sender.once('destroyed', () => { granting.delete(sender.id); files.revokeScope(sender.id); previews.revokeScope(sender.id); });
  }
  return { ok: true, value: { ...(result.value as object), url } };
}

// The pictures of a Markdown view (docImages): each ref the service resolved gets its URL, granted to the window that asked.
function withImageUrls(sender: WebContents, project: unknown, result: CallResult): CallResult {
  const found = result.ok ? servedImages(result.value) : undefined;
  if (!result.ok || !found || typeof project !== 'string') return result;
  const urls: Record<string, string> = {};
  for (const [ref, file] of found) { const url = files.grant(sender.id, project, file); if (url) urls[ref] = url; }
  if (!granting.has(sender.id)) {
    granting.add(sender.id);
    sender.once('destroyed', () => { granting.delete(sender.id); files.revokeScope(sender.id); previews.revokeScope(sender.id); });
  }
  return { ok: true, value: { urls } };
}

function isNoteWindow(contents: WebContents): boolean {
  for (const note of noteWindows.values()) if (!note.isDestroyed() && note.webContents === contents) return true;
  return false;
}

// Which window each renderer process draws, for the memory of Moki by window in the status bar.
function windowProcesses(): Map<number, WindowKind> {
  const kinds = new Map<number, WindowKind>();
  const add = (w: BrowserWindow | null | undefined, kind: WindowKind) => {
    if (w && !w.isDestroyed()) { const pid = w.webContents.getOSProcessId(); if (pid) kinds.set(pid, kind); }
  };
  add(win, 'window');
  for (const note of noteWindows.values()) add(note, 'notes');
  add(searchWindow, 'search');
  return kinds;
}

// Only our own UI (loaded from app/dist) may call the service.
function trusted(event: IpcMainInvokeEvent | IpcMainEvent): boolean {
  return Boolean(event.senderFrame?.url.startsWith('file://')) && (event.sender === win?.webContents || isNoteWindow(event.sender));
}

function fromSearch(event: IpcMainInvokeEvent | IpcMainEvent): boolean {
  return Boolean(event.senderFrame?.url.startsWith('file://')) && event.sender === searchWindow?.webContents;
}

function openSearchWindow(): void {
  if (searchWindow && !searchWindow.isDestroyed()) { if (searchWindow.isMinimized()) searchWindow.restore(); searchWindow.focus(); return; }
  const search = new BrowserWindow({ width: 800, height: 650, minWidth: 440, minHeight: 360, title: 'Moki', icon: existsSync(ICON) ? ICON : undefined, autoHideMenuBar: true, show: false,
    webPreferences: { preload: join(DIST, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true } });
  searchWindow = search;
  search.once('ready-to-show', () => { if (process.env.QA_UI_HEADLESS !== '1') search.show(); });
  search.on('closed', () => { if (searchWindow === search) searchWindow = null; });
  search.webContents.on('will-navigate', (e) => e.preventDefault());
  search.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  void search.loadFile(join(UI, 'index.html'), { query: { view: 'search', workspace: service.workspaces().active } });
}

// The notebook: its own window, so it can be dragged past the main window onto the desktop. One per group:
// the loose notes, or one project's notes. A note of a group whose notebook is open becomes a tab there.
function openNoteWindow(target: NoteRequest): void {
  const key = notebookKey(target);
  const existing = noteWindows.get(key);
  if (existing && !existing.isDestroyed()) {
    existing.webContents.send('qa:notebook-open', { project: target.project, path: target.path, loose: target.loose });
    if (existing.isMinimized()) existing.restore();
    existing.focus();
    return;
  }
  const width = 760;
  const height = 640;
  const anchor = win?.getBounds() ?? screen.getPrimaryDisplay().workArea;
  const area = screen.getDisplayMatching(anchor).workArea;
  const offset = noteWindows.size * 28;
  const x = Math.min(Math.max(Math.round(anchor.x + (anchor.width - width) / 2) + offset, area.x), area.x + area.width - width);
  const y = Math.min(Math.max(Math.round(anchor.y + 48) + offset, area.y), area.y + area.height - height);
  const note = new BrowserWindow({
    width, height, x, y, minWidth: 440, minHeight: 360,
    title: 'Moki',
    frame: false,
    thickFrame: true,
    backgroundColor: target.theme === 'light' ? '#fbf8f1' : '#1c1b19',
    icon: existsSync(ICON) ? ICON : undefined,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(DIST, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: true,
    },
  });
  noteWindows.set(key, note);
  note.once('ready-to-show', () => { if (process.env.QA_UI_HEADLESS !== '1') note.show(); });
  note.on('closed', () => { if (noteWindows.get(key) === note) noteWindows.delete(key); });
  void note.loadFile(join(UI, 'index.html'), { query: noteQuery(target) });
  note.webContents.on('will-navigate', (e) => e.preventDefault());
  note.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: 'Moki',
    icon: existsSync(ICON) ? ICON : undefined,
    backgroundColor: "#1c1b19",
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(DIST, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: true,
    },
  });
  win.once('ready-to-show', () => { if (process.env.QA_UI_HEADLESS !== '1') win?.show(); });
  win.webContents.on('did-start-loading', () => artifacts.hide());
  // QA_OPEN_PROJECT opens a project directly, QA_OPEN_VIEW=library|launch the agent library or the launch wizard (used by checks and shortcuts).
  const query: Record<string, string> = {};
  if (process.env.QA_OPEN_PROJECT) query.project = process.env.QA_OPEN_PROJECT;
  if (['library', 'launch'].includes(process.env.QA_OPEN_VIEW ?? '')) query.view = process.env.QA_OPEN_VIEW as string;
  void win.loadFile(join(UI, 'index.html'), { query });

  // Visual check for development: QA_SCREENSHOT=<file.png> saves the window and quits.
  const shot = process.env.QA_SCREENSHOT;
  if (shot) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        void win?.webContents.capturePage().then((image) => {
          writeFileSync(shot, image.toPNG());
          app.quit();
        });
      }, Number(process.env.QA_SCREENSHOT_DELAY ?? 1500));
    });
  }

  // The UI never navigates away or opens windows; web links go to the browser.
  // A preview may follow local links, but cannot navigate its frame to a remote page.
  win.webContents.on('will-frame-navigate', (event) => {
    if (!event.isMainFrame && !/^(moki-preview:|moki-file:|blob:|about:blank$)/.test(event.url)) event.preventDefault();
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.on('close', (event) => {
    if (quitting || process.env.QA_SCREENSHOT) return;
    try {
      if (service.routineSettings().background) { event.preventDefault(); win?.hide(); }
    } catch { /* close normally when settings cannot be read */ }
  });
  win.on('closed', () => {
    win = null;
    searchWindow?.close();
    for (const note of noteWindows.values()) if (!note.isDestroyed()) note.close();
    noteWindows.clear();
    watcher?.();
    watcher = null;
    linkedWatcher?.();
    linkedWatcher = null;
    terminals.killAll();
    service.closeChats();
    service.leaveWorkspace();
  });
}

// A UI test sets this so it does not share the profile, or the single-instance lock, with the app you have open.
if (process.env.QA_USER_DATA) app.setPath('userData', process.env.QA_USER_DATA);

// Chromium switches, before 'ready': the built-in defaults (none for now) plus QA_ELECTRON_ARGS="--disable-gpu" (see chromium-switches.ts).
const switches = resolveSwitches(process.env);
for (const { switch: name, value } of switches.applied) app.commandLine.appendSwitch(name, value);
if (switches.rejected.length) console.error(`QA_ELECTRON_ARGS: ignored (not allowed): ${switches.rejected.join(' ')}`);
if (process.env.QA_PERF === '1') console.error(describeSwitches(switches));

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setName('Moki');
  // Windows draws the taskbar icon from the shortcut that first claimed this id.
  // A run from the source is electron.exe; claiming the installed app's id leaves
  // the Electron atom on the taskbar after Moki is installed.
  app.setAppUserModelId(app.isPackaged ? 'io.github.orsi88.qualityagents' : 'io.github.orsi88.qualityagents.dev');
  app.on('second-instance', (_event, argv, workingDirectory) => {
    const folder = folderArg(argv, workingDirectory, Boolean(process.defaultApp), app.getAppPath());
    if (folder) { openedFolder = folder; win?.webContents.send('qa:open-folder'); }
    if (!win) return;
    if (win.isMinimized()) win.restore();
    if (!win.isVisible()) win.show();
    win.focus();
  });

  // Before ready, so Electron does not build its default menu only for it to be thrown away.
  Menu.setApplicationMenu(null);

  app.whenReady().then(() => {
    // Nothing is granted, except to the app's own page in the main window: full screen (a presentation's Present),
    // notifications (desktop/notify.ts) and the microphone alone (the chat's voice); HTML previews and served files
    // are other frames and still get nothing.
    session.defaultSession.setPermissionRequestHandler((wc, perm, done, details) => {
      const audioOnly = perm === 'media' && 'mediaTypes' in details && Array.isArray(details.mediaTypes) && details.mediaTypes.length > 0 && details.mediaTypes.every((t) => t === 'audio');
      done((perm === 'fullscreen' || perm === 'notifications' || audioOnly) && wc === win?.webContents && details.isMainFrame && String(details.requestingUrl ?? '').startsWith('file://'));
    });
    // No terminal runs yet: the workspace's scratch files left by an earlier session are no longer of use.
    try { service.cleanWorkspaceScratch(); } catch { /* next time */ }

    protocol.handle(PREVIEW_SCHEME, (request) => previews.serve(request.method, request.url));
    protocol.handle(VOICE_SCHEME, (request) => {
      const r = serveVoice(request.url, voiceModels(), join(UI, 'assets'));
      return new Response(r.body, { status: r.status, headers: { 'content-type': r.type } });
    });
    // The chat's voice models: ready or not, and the download the person agreed to (progress on qa:voice-progress).
    ipcMain.handle('qa:voice-model', async (event, action: unknown, model: unknown) => {
      if (!trusted(event) || event.sender !== win?.webContents || !isVoiceModel(model)) return { ok: false, error: 'Untrusted caller.' };
      if (action === 'status') return { ok: true, value: { ready: modelReady(voiceModels(), model), size: modelSize(model) } };
      if (action !== 'download') return { ok: false, error: 'Unknown action.' };
      const sender = event.sender;
      try {
        await downloadModel(voiceModels(), model, (p) => { if (!sender.isDestroyed()) sender.send('qa:voice-progress', p); });
        return { ok: true, value: { ready: true, size: modelSize(model) } };
      } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
    });
    protocol.handle(FILE_SCHEME, async (request) => {
      const r = await files.serve(request.method, request.url, request.headers.get('range'));
      return new Response(r.body instanceof Readable ? (Readable.toWeb(r.body) as ReadableStream) : r.body, { status: r.status, headers: r.headers });
    });

    ipcMain.handle('qa:call', async (event, method: unknown, args: unknown) => {
      if (!trusted(event) && !(fromSearch(event) && (method === 'searchExpanded' || method === 'tags' || method === 'projects'))) return { ok: false, error: 'Untrusted caller.' };
      const result = await callService(service, method, args);
      const project = Array.isArray(args) ? args[0] : undefined;
      return method === 'readFile' ? withFileUrl(event.sender, project, result) : method === 'docImages' ? withImageUrls(event.sender, project, result) : result;
    });

    ipcMain.handle('qa:search-window', (event) => { if (trusted(event) && event.sender === win?.webContents) { openSearchWindow(); return true; } return false; });
    ipcMain.on('qa:search-close', (event) => { if (trusted(event) && event.sender === win?.webContents) searchWindow?.close(); });
    ipcMain.on('qa:search-open', (event, project: unknown, path: unknown) => {
      if (!fromSearch(event) || typeof project !== 'string' || !isProject(project, ROOT)) return;
      if (typeof path !== 'string' || path.length > 400 || path.startsWith('/') || path.split(/[\\/]/).includes('..')) return;
      win?.webContents.send('qa:open-in-main', project, path);
      if (win?.isMinimized()) win.restore();
      win?.focus();
    });

    // Watch one project at a time; changes are debounced and sent to the UI.
    ipcMain.handle('qa:watch', (event, project: unknown) => {
      if (!trusted(event)) return false;
      if (typeof project === 'string') { files.revokeOutside(event.sender.id, project); previews.revokeOutside(event.sender.id, project); }
      watcher?.();
      watcher = null;
      linkedWatcher?.();
      linkedWatcher = null;
      if (typeof project !== 'string' || !isProject(project, ROOT)) return false;
      // A change may be a run that just finished: its helper files (work/) are deleted right away.
      const changed = () => { try { service.removeFinishedWork(project); } catch { /* next change */ } win?.webContents.send('qa:changed', project); };
      // Opening a project deletes what it no longer needs: its scratch files (unless one of its terminals still runs)
      // and the helper files of finished runs.
      service.cleanProject(project, { busy: terminals.list().some((t) => t.project === project) }).catch(() => { /* cleaning is a convenience */ });
      try {
        // A run's work/ is not watched: an activity writing thousands of helper files there is not news for the tree.
        const runWork = (dir: string) => basename(dir) === 'work' && basename(dirname(dirname(dir))) === 'runs';
        watcher = watchProject(join(projectsDir(ROOT), project), changed, { maxDirs: 2000, skipDir: runWork });
      } catch { return false; }
      // The linked folders show live in the tree too; changes in their build and dependency folders are not news.
      const stops: (() => void)[] = [];
      for (const f of linkedFolders(project, ROOT)) {
        if (!f.here) continue;
        try {
          stops.push(watchProject(f.path, changed, { ignore: ['dist', 'build', '__pycache__'], maxDepth: 6, maxDirs: 500 }));
        } catch { /* a folder that cannot be watched still lists; it just does not refresh by itself */ }
      }
      linkedWatcher = stops.length ? () => { for (const stop of stops) stop(); } : null;
      return true;
    });

    // Embedded terminals: the UI only refers to terminals prepared here, by id.
    const isSize = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0 && (n as number) <= 1000;
    // New terminal tab: the user's shell (tool '') or a terminal AI tool started without a request.
    // options.plain: the person asked for an AI without the project's defaults; options.language: the conversation's.
    ipcMain.handle('qa:term-new', (event, tool: unknown, project: unknown, options: unknown) => {
      if (!trusted(event)) return { error: 'Untrusted caller.' };
      if (!terminals.available()) return { error: 'Terminals inside the app are not available on this computer (node-pty is not installed).' };
      if (tool === '') return { terminal: { id: terminals.prepare({ ...shellSpec(ROOT), title: 'Terminal' }), title: 'Terminal' } };
      if (typeof tool !== 'string' || !isTool(tool) || !TOOLS[tool].command || TOOLS[tool].clipboard) return { error: 'Unknown tool.' };
      const opts = (options ?? {}) as { plain?: unknown; language?: unknown; invoke?: unknown };
      let start: { prompt: string; label: string; several: boolean } | null = null;
      if (isProject(project, ROOT) && opts.invoke !== undefined) {
        // A skill, an agent or files of the project to start with: the service checks the target and writes the request, never the window's text.
        try { start = { prompt: service.invokePrompt(project, opts.invoke, opts.language), label: '', several: false }; } catch (e) { return { error: e instanceof Error ? e.message : String(e) }; }
      } else if (isProject(project, ROOT) && opts.plain !== true) { try { start = service.startOf(project, tool, opts.language); } catch { start = null; } }
      const started = start?.prompt ? { start: { label: start.label, several: start.several } } : {};
      // UI tests get an echo input, never a real AI. Its submission marker proves Call did not press Enter; [start] shows what it was opened with.
      if (fakeTools) {
        const driver = "process.stdin.setRawMode?.(true); process.stdin.setEncoding('utf8'); let draft=''; if (process.env.QA_FAKE_START) process.stdout.write('[start] '+process.env.QA_FAKE_START+'\\r\\n'); process.stdout.write('[ready]\\r\\n'); process.stdin.on('data', data => { for (const c of data) { if (c === '\\r' || c === '\\n') { process.stdout.write('\\r\\n[submitted] '+draft+'\\r\\n'); draft=''; } else { draft += c; process.stdout.write(c); } } });";
        return { terminal: { id: terminals.prepare({ file: which('node') ?? process.execPath, args: ['-e', driver], cwd: ROOT, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', QA_FAKE_START: start?.prompt ?? '' }, title: TOOLS[tool].label, tool }), title: TOOLS[tool].label, tool }, ...started };
      }
      const plugins = isProject(project, ROOT) ? projectSummary(project, ROOT).plugins : [];
      const notice = isProject(project, ROOT) ? service.codegraphPrepare(project) : '';
      const r = launchInTerminal(tool, start?.prompt ?? '', ROOT, terminals.prepare, plugins);
      return r.terminal ? { terminal: r.terminal, ...started, ...(notice ? { notice } : {}) } : { error: r.message };
    });
    ipcMain.handle('qa:term-start', (event, id: unknown, cols: unknown, rows: unknown, project: unknown) => {
      if (!trusted(event) || typeof id !== 'string' || !isSize(cols) || !isSize(rows)) return 'Invalid terminal.';
      const error = terminals.start(id, cols, rows, isProject(project, ROOT) ? project : '');
      if (!error && !termWorkspace.has(id)) termWorkspace.set(id, workspaceDir(ROOT));
      return error;
    });
    ipcMain.on('qa:term-input', (event, id: unknown, data: unknown) => {
      if (trusted(event) && typeof id === 'string' && typeof data === 'string' && data.length <= 1_000_000) terminals.write(id, data);
    });
    ipcMain.on('qa:term-resize', (event, id: unknown, cols: unknown, rows: unknown) => {
      if (trusted(event) && typeof id === 'string' && isSize(cols) && isSize(rows)) terminals.resize(id, cols, rows);
    });
    ipcMain.on('qa:term-kill', (event, id: unknown) => { if (trusted(event) && typeof id === 'string') terminals.kill(id); });
    // A project opened again: the terminals still running for it, and what one printed while its tab was away.
    ipcMain.handle('qa:term-list', (event, project: unknown) => (trusted(event) && typeof project === 'string'
      ? terminals.list().filter((x) => x.project === project && inOpenWorkspace(x.id) && !backstage.has(x.id)).map((x) => ({ id: x.id, title: x.title, ...(x.tool ? { tool: x.tool } : {}) })) : []));
    ipcMain.handle('qa:term-attach', (event, id: unknown) => (trusted(event) && typeof id === 'string' ? terminals.attach(id) : null));
    // Flow control: the window confirms how much output it drew (finite, >= 0, capped), or that its tab left.
    ipcMain.on('qa:term-ack', (event, id: unknown, bytes: unknown) => {
      if (trusted(event) && typeof id === 'string' && typeof bytes === 'number' && Number.isFinite(bytes) && bytes >= 0) terminals.ack(id, Math.min(bytes, 1 << 30));
    });
    ipcMain.on('qa:term-detach', (event, id: unknown) => { if (trusted(event) && typeof id === 'string') terminals.detach(id); });

    // Status bar: plan usage of the AI tools, and memory of the computer, of Moki and, apart, of each project's terminals.
    ipcMain.handle('qa:usage', async (event, refresh: unknown) => {
      if (!trusted(event)) return null;
      // Each Electron process with its role; privateBytes is only reported on Windows (desktop/usage.ts uses it there).
      const windows = windowProcesses();
      const appProcesses = app.getAppMetrics().map((m) => ({
        pid: m.pid, kb: m.memory.workingSetSize, privateKb: m.memory.privateBytes,
        kind: (m.type === 'Browser' ? 'main' : m.type === 'GPU' ? 'gpu' : windows.get(m.pid) ?? 'other') as AppProcessKind,
      }));
      const [memory, plans] = await Promise.all([memoryUsage(terminals.list(), appProcesses), planUsage(refresh === true)]);
      return { memory, plans };
    });

    ipcMain.handle('qa:open-link', (event, url: unknown) => {
      if (trusted(event) && typeof url === 'string' && /^https?:\/\//.test(url)) void shell.openExternal(url);
    });

    // A quick assistant of a note (desktop/note-assist.ts): one run of Claude Code or Codex, no terminal. The answer
    // goes back to the note as a suggestion; `id` lets the note cancel it. The preferred tool is used when installed.
    const assists = new Map<string, () => void>();
    ipcMain.handle('qa:note-assist', async (event, raw: unknown): Promise<{ answer?: string; tool?: string; error?: string }> => {
      if (!trusted(event) || !raw || typeof raw !== 'object') return { error: 'invalid' };
      const { id, helper, text, prefer, language } = raw as Record<string, unknown>;
      if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id) || !NOTE_HELPERS.includes(helper as NoteHelper) || typeof text !== 'string' || text.length > 200_000) return { error: 'invalid' };
      const lang = typeof language === 'string' && /^[\w ()-]{1,40}$/.test(language) ? language : 'English';
      if (fakeTools) { // UI tests: a fixed answer, as the tool would give it
        await new Promise((r) => setTimeout(r, 200));
        const pt = /portuguese/i.test(lang);
        return { tool: 'claude', answer: helper === 'write' ? `${text.trim()}\n\n${pt ? 'Texto revisado pelo assistente.' : 'Text revised by the assistant.'}` : `## ${helper}\n\n- ${pt ? 'ponto do assistente' : 'a point from the assistant'}` };
      }
      await pathReady();
      const order = [prefer, ...ASSIST_TOOLS].filter((x, i, all): x is AssistTool => ASSIST_TOOLS.includes(x as AssistTool) && all.indexOf(x) === i);
      const found = order.map((tool) => ({ tool, file: which(TOOLS[tool].command ?? tool) })).find((x) => x.file);
      if (!found?.file) return { error: 'no-tool' };
      const run = runAssist(found.file, found.tool, helper as NoteHelper, assistPrompt(helper as NoteHelper, text, lang), process.env);
      assists.set(id, run.cancel);
      try { return { tool: found.tool, answer: await run.done }; }
      catch (e) { return { tool: found.tool, error: (e as Error).message }; }
      finally { assists.delete(id); }
    });
    // Hudson's plan for a project's run files (desktop/hudson.ts): the AI only proposes; organizeApply does what was approved.
    ipcMain.handle('qa:hudson-plan', async (event, raw: unknown): Promise<{ files?: OrganizeCandidate[]; plan?: OrganizeStep[]; tool?: string; error?: string }> => {
      if (!trusted(event) || !raw || typeof raw !== 'object') return { error: 'invalid' };
      const { id, project, prefer, language } = raw as Record<string, unknown>;
      if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id) || typeof project !== 'string' || !isProject(project, ROOT)) return { error: 'invalid' };
      const lang = typeof language === 'string' && /^[\w ()-]{1,40}$/.test(language) ? language : 'English';
      const files = service.organizeCandidates(project);
      if (!files.length) return { files, plan: [] };
      if (fakeTools) { // UI tests: a plan as the AI would give it, from the file names
        const pt = /portuguese/i.test(lang);
        const kind = (path: string) => (/apoio|rascunho|support|draft/.test(path) ? 'delete' : /definicoes|definitions/.test(path) ? 'context' : /saida|doc1/.test(path) ? 'rename' : 'keep');
        const why = { delete: pt ? 'Anotações de apoio que ninguém pediu.' : 'Support notes nobody asked for.', context: pt ? 'Definições confirmadas do sistema.' : 'Confirmed definitions of the system.', rename: pt ? 'O nome não diz o que é.' : 'The name does not say what it is.', keep: pt ? 'Entrega que foi pedida.' : 'A deliverable that was asked for.' };
        const fake = files.map((f) => ({ path: f.path, do: kind(f.path), name: pt ? 'Matriz de revisão US-12.md' : 'US-12 review matrix.md', why: why[kind(f.path)] }));
        return { tool: 'claude', files, plan: readPlan(JSON.stringify({ actions: fake }), files) };
      }
      await pathReady();
      const order = [prefer, ...ASSIST_TOOLS].filter((x, i, all): x is AssistTool => ASSIST_TOOLS.includes(x as AssistTool) && all.indexOf(x) === i);
      const found = order.map((tool) => ({ tool, file: which(TOOLS[tool].command ?? tool) })).find((x) => x.file);
      if (!found?.file) return { error: 'no-tool' };
      const run = runAssist(found.file, found.tool, 'summary', organizePrompt(files, lang), process.env);
      assists.set(id, run.cancel);
      try { return { tool: found.tool, files, plan: readPlan(await run.done, files) }; }
      catch (e) { return { tool: found.tool, error: (e as Error).message }; }
      finally { assists.delete(id); }
    });
    // The Configurador's plan (desktop/configurator.ts): the AI only proposes; configApply does what was approved.
    ipcMain.handle('qa:config-plan', async (event, raw: unknown): Promise<{ plan?: ConfigPlan; tool?: string; error?: string }> => {
      if (!trusted(event) || !raw || typeof raw !== 'object') return { error: 'invalid' };
      const { id, project, request, prefer, language } = raw as Record<string, unknown>;
      if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id) || typeof request !== 'string' || !request.trim() || request.length > 4000) return { error: 'invalid' };
      if (project !== null && project !== '' && (typeof project !== 'string' || !isProject(project, ROOT))) return { error: 'invalid' };
      const scope = typeof project === 'string' && project ? project : '';
      const lang = typeof language === 'string' && /^[\w ()-]{1,40}$/.test(language) ? language : 'English';
      if (fakeTools) { // UI tests: a plan as the AI would give it
        const fake = { steps: [{ kind: 'tag', title: /portuguese/i.test(lang) ? 'Criar a tag Cliente Y' : 'Create the tag Client Y', why: request.slice(0, 80), data: { name: 'Cliente Y' } }], questions: [], answer: '' };
        return { tool: 'claude', plan: readConfigPlan(JSON.stringify(fake), Boolean(scope)) };
      }
      await pathReady();
      const order = [prefer, ...ASSIST_TOOLS].filter((x, i, all): x is AssistTool => ASSIST_TOOLS.includes(x as AssistTool) && all.indexOf(x) === i);
      const found = order.map((tool) => ({ tool, file: which(TOOLS[tool].command ?? tool) })).find((x) => x.file);
      if (!found?.file) return { error: 'no-tool' };
      const run = runAssist(found.file, found.tool, 'summary', configPrompt(request, service.configSnapshot(scope), lang), process.env);
      assists.set(id, run.cancel);
      try { return { tool: found.tool, plan: readConfigPlan(await run.done, Boolean(scope)) }; }
      catch (e) { return { tool: found.tool, error: (e as Error).message }; }
      finally { assists.delete(id); }
    });
    ipcMain.handle('qa:note-assist-cancel', (event, id: unknown) => {
      if (trusted(event) && typeof id === 'string') assists.get(id)?.();
    });

    // The system's emoji picker (Windows + . / macOS Ctrl+Cmd+Space) for the field that has the focus: every emoji, with search.
    ipcMain.handle('qa:emoji-panel', (event) => {
      if (!trusted(event) || !app.isEmojiPanelSupported()) return false;
      app.showEmojiPanel();
      return true;
    });

    // From the main window, or from the loose notebook when a note is sent to a project.
    ipcMain.handle('qa:note-window', (event, raw: unknown) => {
      if (!trusted(event)) return false;
      const target = parseNoteRequest(raw, ROOT);
      if (!target) return false;
      openNoteWindow(target);
      return true;
    });
    ipcMain.on('qa:notes-changed', (event) => { if (trusted(event)) win?.webContents.send('qa:notes-changed'); });
    // A note window asks the main window to show a terminal it started, or a file it mentions.
    const fromNote = (event: IpcMainEvent, project: unknown): project is string =>
      trusted(event) && isNoteWindow(event.sender) && isProject(project, ROOT);
    const toFront = () => { if (!win) return; if (win.isMinimized()) win.restore(); win.focus(); };
    ipcMain.on('qa:show-terminal', (event, project: unknown, id: unknown, title: unknown) => {
      if (!fromNote(event, project) || typeof id !== 'string' || !/^[\w-]{1,80}$/.test(id) || typeof title !== 'string') return;
      const terminal = terminals.describe(id);
      win?.webContents.send('qa:show-terminal', project, { id, title: title.slice(0, 120), ...(terminal?.tool ? { tool: terminal.tool } : {}) });
      toFront();
    });
    ipcMain.on('qa:open-in-main', (event, project: unknown, path: unknown) => {
      if (!fromNote(event, project) || typeof path !== 'string' || path.length > 400 || path.startsWith('/') || path.split(/[\\/]/).includes('..')) return;
      win?.webContents.send('qa:open-in-main', project, path);
      toFront();
    });
    ipcMain.on('qa:note-max', (event) => {
      const note = BrowserWindow.fromWebContents(event.sender);
      if (!note || !isNoteWindow(event.sender)) return;
      if (note.isMaximized()) note.unmaximize(); else note.maximize();
    });

    createWindow();
    // Operations move on by themselves, whatever is on screen: every few seconds each project with a terminal running
    // (in the workspace it started in) is looked at, so a step that delivered closes and the next one starts.
    setInterval(() => {
      const seen = new Set<string>();
      for (const term of terminals.list()) {
        const workspace = termWorkspace.get(term.id) ?? workspaceDir(ROOT);
        if (!term.project || seen.has(`${workspace}\n${term.project}`)) continue;
        seen.add(`${workspace}\n${term.project}`);
        try { service.driveOperations(term.project, undefined, workspace); } catch { /* a project that is gone */ }
        try { for (const n of service.runNotices(term.project, workspace)) win?.webContents.send('qa:notice', n); } catch { /* a project that is gone */ }
      }
    }, 5000);
    const showMain = () => {
      if (!win || win.isDestroyed()) createWindow();
      if (!win) return;
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    };
    ipcMain.on('qa:show-main', (event) => { if (event.sender === win?.webContents) showMain(); }); // a notice was clicked
    const host = process.env.QA_UI_HEADLESS === '1' ? null : startRoutineHost({
      tick: () => service.tickRoutines(),
      notes: () => service.systemNotifications(),
      settings: () => service.routineSettings(),
      setPaused: (paused) => { const current = service.routineSettings(); service.saveRoutineSettings({ ...current, schedulerPaused: paused }); },
      getWindow: () => win,
      show: (note) => {
        showMain();
        if (note && win) {
          const target = { projectId: note.projectId, routineId: note.routineId, proposalId: note.proposalId };
          const send = () => win?.webContents.send('qa:open-routine', target);
          if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send); else send();
        }
      },
      quit: () => { quitting = true; app.quit(); },
      iconFile: ICON,
      cupFile: CUP,
    });
    app.on('will-quit', () => host?.stop());
  });

  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => {
    let stay = false;
    try { stay = !quitting && service.routineSettings().background; } catch { stay = false; }
    if (!stay) app.quit();
  });
  // Programs in the terminal tabs never outlive the app, also when it is stopped by a signal.
  app.on('will-quit', () => { terminals.killAll(); service.leaveWorkspace(); });
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, () => app.quit());
}
