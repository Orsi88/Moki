import type { WordDocument, WordChange } from '../scripts/lib/office-word.ts';
import type { WorkbookInfo, SheetChange } from '../scripts/lib/office-sheet.ts';
// Everything the desktop UI can ask for. Runs in Electron's main process and
// validates every input: project ids must exist, paths stay inside the project
// folder, choices come from fixed lists. It reuses the shared core — no QA
// logic lives here; the AI tools do the QA work following the skills.

import { createHash, randomBytes } from 'node:crypto';
import { changeWord } from '../scripts/lib/office-word.ts';
import { changeSheet } from '../scripts/lib/office-sheet.ts';
import { changeSlides, deckNotes, isSlideChange, type DeckNotes, type SlideChange } from '../scripts/lib/office-slides.ts';
import { convertLegacy, type ConvertEngine } from './office-convert.ts';
import { appendFileSync, closeSync, copyFileSync, cpSync, type Dirent, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir, userInfo } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  CRAFT_APPS, LANGUAGES, TOOLS, START_INSTRUCTIONS_LIMIT, buildInvokePrompt, buildStartPrompt, type InvokeTarget, parseDefaults, type ProjectDefault, agentFiles, contextChoice, fileTags, listTags, moveFileTags, removeTag, saveTag, setFileTags, setProjectTags, agentMarkdown, buildPrompt, copyToInbox, createProject, detectTools, detectToolsAsync, installedAgents, installedSkills, isProject, isTool, isUsable, linkedFolder, listProjects, listProjectsAsync, mapLimit, projectSummaryAsync, IO_LIMIT,
  linkedFolders, listRuns, listSkills, listSuspended, machineName, openRuns, withExtraFolder, withLinkedFolder, withMainFolder, withoutFolder, mirrorProjectSkills, projectAgentsDir, projectRepository, projectSkillTargets, projectSkillsDir, projectSummary, projectsDir, skillFolders, suspendedDir, skillStatus, slugify, which, windowsSafePrompt, PROJECT_PLUGINS, STARTERS, type ProjectSummary, type Starter, type ToolKey,
} from '../scripts/lib/core.ts';
import { CATEGORIES, MAX_PAGE, installSkill, searchSkills } from './skill-registry.ts';
import { checksum, chooseAsset, chooseAssets, download, latestRelease, systemFamily } from './craft-download.ts';
import { pathReady, pathRead, pathReport } from './tool-path.ts';
import { safeName, type OrganizeCandidate } from './hudson.ts';
import { readConfigPlan, type ConfigSnapshot } from './configurator.ts';
import { parseOffice, type OfficeParsed } from './parse-office.ts';
import type { ParseClient } from './parse-pool.ts';
import { MOKI_RELEASES, extensionVersion, mokiExtensionUrl, installExtension, mokiVsix, runCommand, toolVersion, type RunCommand } from './editor-extension.ts';
import { LIMITS, readFolder, readMarkdown, readZip, scan, type Scan } from './claude-import.ts';
import { listUploads, recordUploads } from '../scripts/lib/uploads.ts';
import { parseFrontmatter } from '../scripts/lib/frontmatter.mjs';
import { setWorkspaceDir, walkFiles, workspaceDir, workspaceLabel } from '../scripts/lib/repo.mjs';
import { PRESENCE_EVERY_MS, clearPresence, findConflicts, markPresence, otherPresence } from './workspace-sync.ts';
import { searchWorkspace, searchWorkspaceExpanded } from './search.ts';
import { activeWorkspace, addWorkspaceFolder, createWorkspace, driveLocation, forgetWorkspace, listWorkspaces, renameWorkspace, setActiveWorkspace, workspacesHome, type WorkspaceInfo } from './workspaces.ts';
import { createAiAccounts } from './ai-accounts.ts';
import { CHAT_IMAGE, chatFileRefs, resolveChatFile, type ChatFile } from './chat-files.ts';
import { keepChatImage, newChatImages } from './chat-images.ts';
import { approveProposal, currentText, declineProposal, dismissLearning, itemHistory, learn, listLearnings, originalChanged, pendingProposals, revertTo, versionText } from '../scripts/lib/evolution.ts';
import { evolutionItem } from '../scripts/lib/evolution-check.ts';
import { lineDiff } from '../scripts/lib/text-diff.ts';
import { readableInputs } from '../scripts/lib/docx.ts';
import { MAX_PACK_BYTES, checkOperation, stepRole, cleanOperation, formatMessage, freeOperationId, libraryAgentsOf, listOperations, packOperation, removeOperation, seedExample, suggestOutput, unpackOperation, writeOperation, type OperationAgent, type PackedAgent } from '../scripts/lib/operations.ts';
import { mdReview, pdfReview, reviewRequest, type ReviewComment } from '../scripts/lib/review-comments.ts';
import { accept, advance, answered, approve, canRedo, cancel, createOperationRun, runChat, decide, deliveredFiles, finish, isOperationRun, markStarted, missingOutputs, readRun, reject, resume, retry, runEvents, startFailed, setPaused, stepExited, stepPrompt, type RunRequest } from '../scripts/lib/operation-runs.ts';
import { markdownToHtml } from '../scripts/lib/markdown.mjs';
import { allFavorites, isFavoriteKind, setFavoriteOf } from '../scripts/lib/favorites.ts';
import { FILES_RULES, ID as ACTIVITY_ID, TARGET_KINDS, isEffort, activityId, activityMarkdown, activitySkills, favorites, getActivity, isPickable, listActivities, parseActivity, removeLibraryActivity, saveLibraryActivity, setFavorite, type ActivityDef, type ActivityTarget, type FilesRule, type TargetKind } from '../scripts/lib/activities.ts';
import { listTemplates, removeTemplate, saveTemplate, saveTemplateModel, setProjectTemplate, templateFor, templateModelPath } from '../scripts/lib/doc-style.mjs';
import { agentTags, agentsOfProject, setAgentTags, setAgentsOfProject } from '../scripts/lib/agent-tags.ts';
import { artcraftSkills as artcraftSkillsOf, linkedGlobalSkills as linkedSkillsOf, projectItems as listProjectItems, type ProjectItem } from '../scripts/lib/project-items.ts';
import { PATTERNS as SECRET_PATTERNS } from '../scripts/lib/secret-patterns.mjs';
import { appliesTo as reaches, projectTag, reachOf, withProject } from '../scripts/lib/tags.mjs';
import { blankXlsx } from '../scripts/xlsx.mjs';
import { buildDocx } from '../scripts/docx.mjs';
import { cleanPrompt, pluginArgs, type LaunchResult } from './launcher.ts';
import { CHAT_ADAPTERS, createChatSession, isChatTool, npmShim, type ChatSessionOptions } from './chat.ts';
import { createConversations } from './chat-conversations.ts';
import { isArtifactUrl, viewerBounds } from './artifact-viewer.ts';
import type { ArtifactViewer } from './artifact-viewer-host.ts';
import { CHATS_DIR, chatTranscript, listChats, readChat, removeChat, type ChatRecord, type ChatSummary } from './chat-store.ts';
import { chatModel, chatModels } from './chat-models.ts';
import { HTML_LIMIT, IMAGE_LIMIT, IMAGE_TYPES, OFFICE_LIMIT, SLIDES_LIMIT, SLIDE_TYPES, VIDEO_LIMIT, VIDEO_TYPES, isEditable, isOpenable, openWithType, PathError, resolveInside } from './fs-guard.ts';
import type { AppChooser } from './open-with.ts';
import { isPageEdit, parsePdfChange, pdfScript, toComments, type PdfRunner } from './pdfcraft.ts';
import { htmlComments, addHtmlComment, changeHtmlComment, removeHtmlComment, moveHtmlComments, diagramComments, addDiagramComment, changeDiagramComment, removeDiagramComment, readDiagramView, saveDiagramView, codeComments, addCodeComment, changeCodeComment, removeCodeComment, codeNotes, addCodeNote, removeCodeNote, forgetCodeNote } from './html-comments.ts';
import { isCodeAnchor, isCodeCommentChange } from '../scripts/lib/code-comment-types.ts';
import { isHtmlAnchor, isHtmlColor, isHtmlCommentChange } from '../scripts/lib/html-comments.ts';
import { isDiagramAnchor, isDiagramCommentChange, isDiagramViewState, type DiagramKind } from '../scripts/lib/diagram-types.ts';
import { DIAGRAM_SOURCE_LIMIT, diagramHash, diagramKind, readDiagramSettings, renderDiagramSource, verifyPngExport, verifySvgExport, writeDiagramSettings } from './diagrams.ts';
import { forgetPdfNote, movePdfNotes, pdfNotes, remapPdfNotes, setPdfNotes, validPdfNote } from './pdf-notes.ts';
import { noteTitles, setNoteTitle } from './note-titles.ts';
import { linkedFiles, mergeProjects, planMerge, type MergePlan, type MergeSide } from './project-merge.ts';
import { runOrigin, type RunOrigin } from './run-origin.ts';
import { MCP_FILE, MOKI_SERVER, McpError, appliesTo, codexLaunchArgs, enabledServers, generatedEntries, importConfig, listServers, mokiServer, removeServer, saveServer, serversForAgent, shareServers, syncCursorFolder, toolConfig, writeMerged, type GeneratedEntry, type McpServer } from '../scripts/lib/mcp.ts';
import { probeServer, callTool, type ProbeResult } from './mcp-probe.ts';
import { archiveRoutine, decideProposal, deleteRoutine, dismissVisibleNotes, duplicateRoutine, notesOf, readNotes, runRoutine, runningRoutines, saveRoutine as saveRoutineOf, saveSettings as saveRoutineSettings, setEnabled, settingsOf, syncExecutions, systemNotesOf, tick, type RunHooks } from './routine-runner.ts';
import { listExecutions, listProposals, listRoutineFiles, readReport, readRoutine, type UpdateReport } from '../scripts/lib/routines.ts';
import { ensureMarkers, saveMarkers } from '../scripts/lib/markers.ts';
import { readPreferences, setPreference } from '../scripts/lib/preferences.ts';
import { noticeSound, runChanges, type Notice } from './notify.ts';
import { checkUpdate, downloadInstaller, type UpdateInfo } from './app-update.ts';
import { listLabs, listVersions, readLab, readLabState, restoreLab, saveLab, writeLabState } from '../scripts/lib/lab/store.ts';
import { validateLab } from '../scripts/lib/lab/engine.ts';
import { AGENT_AIS, GEMINI_AGENT_MARK, cleanContract, currentAgentName, duplicateAgent, geminiAgent, isUsableAgent, libraryAgentText, libraryDir, listAgents, listCategories, parseAgent, syncGeminiAgents, validateAgent, validateContract, withContract, withProfile, withSkills, type Agent, type AgentContract } from '../scripts/lib/agents.ts';

export class ServiceError extends Error {}
// Shown after a launch when a project has the codegraph plugin on and the command is not installed.
const CODEGRAPH_MISSING = 'codegraph is not installed, so this session runs without the code index. To install it yourself: npm i -g @colbymchenry/codegraph (https://github.com/colbymchenry/codegraph).';
// writeFile with a base the file no longer holds (the app offers to see the new version or keep its own).
export const CHANGED_OUTSIDE = 'This file changed outside Moki.';

export interface Deps {
  convertOffice?: ConvertEngine; // installed Office engine; tests provide a deterministic converter
  // plugins: the project's own (project.json); extra: more arguments for the tool (Claude Code's --mcp-config)
  launch: (tool: ToolKey, prompt: string, root: string, plugins?: string[], extra?: string[]) => LaunchResult;
  openFolder: (folder: string) => void;
  openPath: (file: string) => void;
  reveal?: (path: string) => void; // shows a file or folder selected in the system file manager
  copy?: (text: string) => void; // system clipboard (the window has no clipboard permission)
  copyImage?: (dataUrl: string) => void; // a verified PNG, or a PNG/JPEG of the project; never an external image URL
  appChooser?: AppChooser; // "Open with" for Excel, Word and PDF files (desktop/open-with.ts); tests pass a fake
  pdfcraft?: { available: () => boolean; run: PdfRunner }; // PDF comments (desktop/pdfcraft.ts); tests pass a fake
  pickFolder?: () => Promise<string | null>; // native folder dialog; the UI never sends paths
  openedFolder?: () => string | null; // the folder the system asked to open ("Open in Moki"), taken once; the UI never sends it
  saveFile?: (name: string, extension: string, title?: string) => Promise<string | null>; // native save dialog (exporting a note, downloading an app); the UI never sends paths
  craftSystem?: { platform: string; arch: string; family?: string }; // which release files fit this computer; family = 'rpm' | 'deb' | '' (tests fake it)
  pickFile?: (filter?: { name: string; extensions: string[] }) => Promise<string | null>; // native open dialog (an upload: .zip or .md unless a filter says); the UI never sends paths
  parse?: ParseClient; // Word and spreadsheet previews on a worker thread (desktop/parse-pool.ts); without it they parse inline
  home?: string; // user folder for skills and agents for all projects (tests point it elsewhere)
  fetch?: typeof fetch;
  trash?: (path: string) => Promise<void>; // removing skills/agents moves them to the trash (tests delete)
  onWorkspace?: (dir: string) => void; // the active workspace changed (the app passes it to the tools it starts)
  detectTools?: () => Record<ToolKey, boolean>; // AI tools installed (tests fake it)
  fixPath?: () => void | Promise<void>; // reads the PATH again, so a tool installed after the app started is found (desktop/tool-path.ts)
  runCommand?: RunCommand; // versions and the Moki extension of the AI tools (desktop/editor-extension.ts); tests fake it
  which?: (command: string) => string | null; // where a tool's command is (tests fake it)
  killTerminal?: (id: string) => void; // stops what runs in a terminal tab of the app (cancelling an operation)
  terminalActivity?: (id: string) => number; // when a running terminal last printed (an operation step shows its last activity)
  terminalAlive?: (id: string) => boolean; // whether a terminal tab exists in this session (a step's terminal is gone after a restart)
  writeTerminal?: (id: string, data: string) => void; // types into a terminal tab (an answer to the agent waiting there)
  pasteRequest?: (project: string, id: string, prompt: string) => boolean; // plain input in a running AI terminal of this project, without submitting
  probe?: (server: McpServer) => Promise<ProbeResult>; // MCP server test (tests pass a fake)
  callTool?: RunHooks['callTool']; // a routine's MCP read (tests pass a fake)
  startTerminal?: (id: string, project: string) => string; // routines start their prepared terminal even with no project view
  runningTerminals?: (project: string) => number;
  terminalWorkspaces?: () => string[]; // the workspaces with a terminal still running (any project) // terminal tabs still running for the project (a busy project is not suspended)
  chatCommand?: ChatSessionOptions['command']; // tests replace the AI with a local script
  artifactViewer?: ArtifactViewer; // Claude artifacts opened from a chat answer (desktop app only)
  chatChanged?: (project: string, id: string) => void; // a live conversation changed: the window reads it again
  notice?: (notice: Notice) => void; // an AI answered in a chat, with the person's notices on (desktop/notify.ts)
  runInstaller?: (file: string) => void; // runs a verified Moki installer and closes the app (installed app only; a checkout updates with git)
}

export interface TreeNode {
  name: string;
  path: string; // relative to the project folder, with "/" separators
  type: 'dir' | 'file';
  size?: number;
  mtime?: number; // files: last change (ms); with size, tells the app whether a PDF/image tab must be read again
  children?: TreeNode[];
  files?: number; // a large folder: how many files it has (not listed in the tree; the app opens it as a folder view)
  partial?: boolean; // the tree's size limit was reached before this folder's content
  linked?: string; // a linked folder's node (path "@folder" for the main one, "@<name>" for the others): its full path
  away?: string; // a linked folder not on this computer: the computer it was linked on ('' when unknown)
  mainFolder?: boolean; // the main linked folder (the AI starts there)
  run?: { status: string; skill: string; currentStep: string; title?: string } & RunOrigin; // a run folder: its title, the activity it came from and its scenario
  mcp?: string; // MCP server row: where it is configured
}

// A spreadsheet cell as shown: text, or a number already formatted as the spreadsheet programs show it.
export type SheetCell = string | { n: string };
// A spreadsheet tab as the app shows it. Rows and columns are zero-based; align is keyed "row:col".
export interface Sheet {
  name: string; hidden: boolean; drawing: boolean; rows: SheetCell[][]; truncated: boolean;
  merges: number[][]; // [firstRow, firstCol, lastRow, lastCol]
  widths: number[]; // pixels per column
  hiddenRows: number[]; hiddenCols: number[];
  align: Record<string, { h?: string; v?: string; wrap?: boolean }>;
}

export type FileContent =
  | { kind: 'markdown'; path: string; text: string; html: string; editable: boolean }
  | { kind: 'diagram'; path: string; text: string; diagram: DiagramKind; editable: false; version: string }
  | { kind: 'drawing'; path: string; text: string }
  | { kind: 'text'; path: string; text: string; editable: boolean }
  | { kind: 'code'; path: string; text: string; language: string } // read-only, with its colors
  | { kind: 'json'; path: string; text: string }
  | { kind: 'html'; path: string; text: string; url?: string } // shown rendered from `url`, read-only; text only when small (fallback)
  | { kind: 'docx'; path: string; html: string; version?: string; document?: WordDocument }
  | { kind: 'xlsx'; path: string; version?: string; workbook?: WorkbookInfo; sheets: Sheet[] }
  // PDF and image carry no bytes: the UI loads them from `url` (moki-file://<token>, added by desktop/main.ts to a UI call and
  // served by desktop/file-protocol.ts). size and mtime come from one stat, taken before; the app compares them with the tree's.
  | { kind: 'image'; path: string; size: number; mtime: number; url?: string }
  | { kind: 'video'; path: string; size: number; mtime: number; url?: string }
  | { kind: 'pdf'; path: string; size: number; mtime: number; url?: string }
  // A presentation, read and drawn slide by slide by the app (app/src/components/SlidesView.tsx) from `url`; never converted.
  | { kind: 'slides'; path: string; size: number; mtime: number; url?: string }
  | { kind: 'binary'; path: string; size: number; openable: boolean; reason?: string; legacy?: 'doc' | 'xls' };

export interface LaunchRequest {
  project: string; activity: string; tool: string; files: string[]; note: string; language: string; run?: string; agent?: string;
  skill?: string; // activity "skill": the skill the request names
  exclude?: string[]; // context files (this project's or shared through tags) to leave out
  trackingId?: string; // optional UI request identity, never a run status
  context?: string[]; // project or linked-folder files the person mentioned with @ in the notes (checked like the panel's ▶, code files included)
}

export interface AgentInfo extends Omit<Agent, 'body'> { usable: boolean }

// "Create agent" in Skills & agents: a Claude Code subagent closed to the skills chosen for it.
export interface ScopeAgentRequest { name: string; description: string; skills: string[]; scope: string; contract?: AgentContract }

// The AI's recommendation for a blank project, reviewed in "Set up project".
export interface Plan {
  approved: boolean; skills: string[]; agents: string[]; searchSkills: string[];
  contextFiles: { path: string; contains: string }[];
  folders: { path: string; contains: string }[];
}
const CONTEXT_FILE = /^context\/[a-z0-9]+(-[a-z0-9]+)*\.md$/;
const PLAN_FOLDER = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;

const TEXT_LIMIT = 2 * 1024 * 1024;
const EXPORT_IMAGES = 200 * 1024 * 1024; // the pictures a note's PDF may carry in all
const ATTACHMENT_LIMIT = 25 * 1024 * 1024; // one chat attachment
const AGENT_TEXT_LIMIT = 8000;
const MAX_TREE_ENTRIES = 5000;
// A folder with more files than this opens as a folder view (FolderView.tsx); the tree keeps its subfolders only.
export const LARGE_FOLDER_FILES = 20;
// The most a folder view lists of one folder.
const MAX_FOLDER_ENTRIES = 100_000;
const OFFICE_TYPES: Record<string, 'docx' | 'xlsx'> = { '.docx': 'docx', '.docm': 'docx', '.dotx': 'docx', '.dotm': 'docx', '.xlsx': 'xlsx', '.xlsm': 'xlsx', '.xltx': 'xlsx', '.xltm': 'xlsx' };
const TEXT_TYPES = new Set(['.txt', '.log', '.csv', '.xml', '.yaml', '.yml', '.html', '.htm', '.feature']);
// Source code: shown read-only with its colors (app/src/components/CodeView.tsx), opened in the IDE to change it.
// The value is the highlight.js language. Configuration formats (yaml, xml…) stay editable text.
export const CODE_LANGUAGES: Readonly<Record<string, string>> = {
  '.ts': 'typescript', '.tsx': 'typescript', '.mts': 'typescript', '.cts': 'typescript', '.js': 'javascript', '.jsx': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript',
  '.py': 'python', '.java': 'java', '.kt': 'kotlin', '.kts': 'kotlin', '.scala': 'scala', '.groovy': 'groovy', '.gradle': 'groovy',
  '.cs': 'csharp', '.vb': 'vbnet', '.fs': 'fsharp', '.go': 'go', '.rs': 'rust', '.rb': 'ruby', '.php': 'php', '.swift': 'swift', '.dart': 'dart',
  '.c': 'c', '.h': 'c', '.cpp': 'cpp', '.cc': 'cpp', '.hpp': 'cpp', '.m': 'objectivec', '.lua': 'lua', '.pl': 'perl', '.r': 'r',
  '.css': 'css', '.scss': 'scss', '.less': 'less', '.vue': 'xml', '.svelte': 'xml', '.sql': 'sql', '.graphql': 'graphql', '.gql': 'graphql',
  '.sh': 'bash', '.bash': 'bash', '.zsh': 'bash', '.ps1': 'powershell', '.psm1': 'powershell', '.bat': 'dos', '.cmd': 'dos',
  '.json': 'json', '.jsonc': 'json', '.toml': 'ini', '.ini': 'ini', '.properties': 'properties', '.dockerfile': 'dockerfile', '.tf': 'plaintext', '.proto': 'protobuf',
};
const codeLanguage = (name: string): string | undefined => CODE_LANGUAGES[extname(name).toLowerCase()] ?? (/^(dockerfile|containerfile)$/i.test(name) ? 'dockerfile' : /^makefile$/i.test(name) ? 'makefile' : undefined);
const PROPOSALS = 'skill-proposals'; // skills drafted by the AI tool from "Create skill", waiting for review
// Office files "New" can create, empty (the app shows them; they are edited in Excel, Word or a Craft app).
const BLANK_FILES: Record<string, () => Uint8Array> = { '.xlsx': () => blankXlsx(), '.docx': () => buildDocx({ blocks: [] }).buffer };
export const LINKED = '@folder'; // the main linked folder in the paths of a project (see projectPath); the others are "@<name>"
const linkedKey = (r: string): string | null => (r.startsWith('@') ? r.split('/')[0] : null);
// The resolved file behind a PDF/image content, for desktop/main.ts to grant its moki-file:// URL. It stays out of the
// content itself: the UI never sees a disk path.
const contentFiles = new WeakMap<object, string>();
const served = (content: FileContent, file: string): FileContent => { contentFiles.set(content, file); return content; };
export const servedFile = (content: unknown): string | undefined => (typeof content === 'object' && content ? contentFiles.get(content) : undefined);
// The files behind the pictures of a Markdown view (docImages), by ref, for desktop/main.ts to grant their URLs. Same rule.
const contentImages = new WeakMap<object, Map<string, string>>();
// What the UI is told of an update check: never the release's asset list.
const strip = ({ current, latest, newer, page, installable }: UpdateInfo): UpdateInfo => ({ current, latest, newer, page, installable });
export const servedImages = (value: unknown): Map<string, string> | undefined => (typeof value === 'object' && value ? contentImages.get(value) : undefined);
// A picture of a Markdown document names its project and its path in the project (imageLinker); the app sends it back.
const imageRef = (project: string, rel: string): string => Buffer.from(`${project}\n${rel}`, 'utf8').toString('hex');
const PASTED_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
// A name for a pasted picture that no file in `folder` has: print-<date and time>[-n].<ext>.
const printName = (folder: string, ext: string): string => {
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  let name = `print-${stamp}.${ext}`;
  for (let n = 2; existsSync(join(folder, name)); n++) name = `print-${stamp}-${n}.${ext}`;
  return name;
};
// A text file written whole through a temporary file beside it, so a crash or a full disk never leaves it half written.
// A file another program holds without sharing delete (Windows: EPERM, EBUSY) cannot be replaced: it is written in place.
const writeTextSafely = (file: string, text: string): void => {
  const next = join(dirname(file), `.${basename(file)}.${randomBytes(4).toString('hex')}.tmp`);
  try {
    writeFileSync(next, text, 'utf8');
    try { renameSync(next, file); } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES') throw e;
      writeFileSync(file, text, 'utf8');
    }
  } finally { rmSync(next, { force: true }); }
};
const SKIP_LINKED = new Set(['node_modules', '.git', '.moki-backup', 'dist', 'build', '__pycache__']); // not listed from a linked folder
const TOP_ORDER = ['context', 'inbox', 'runs', 'notes', PROPOSALS, 'proposed-updates.md', 'activity-log.md', 'project.json', 'README.md', 'temporary'];
const FIXED_FOLDERS = new Set(['context', 'inbox', 'runs', 'notes', 'temporary']);
const DONE_STATUSES = new Set(['completed', 'cancelled']);
// Root files Moki itself keeps up to date or reads by name: they keep their name.
const KEPT_NAMES = new Set(['project.json', 'tags.json', 'README.md', 'activity-log.md', 'proposed-updates.md']);
// A file or folder name a project may hold on any system (Windows is the strictest).
function validName(value: unknown): string {
  const entry = String(value ?? '').trim();
  if (!entry || entry.length > 120 || /[<>:"/\\|?*\u0000-\u001f]/.test(entry) || entry.startsWith('.') || /[. ]$/.test(entry)
    || /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(entry)) {
    throw new ServiceError('Use a name without / \\ : * ? " < > |, not starting or ending with a dot.');
  }
  return entry;
}

const posix = (p: string): string => p.split(sep).join('/');
const isWithin = (dir: string, p: string): boolean => { const r = relative(dir, p); return r === '' || (!r.startsWith('..') && !isAbsolute(r)); };
const stamp = (): string => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15); // YYYYMMDD-HHMMSS (UTC)

// An update report as Markdown for an AI: every changed item with each field before and after, quoted as read.
export function reportMarkdown(report: UpdateReport): string {
  const block = (text: string) => (text ? ['````text', text, '````'] : ['(empty)']);
  const change = { changed: 'changed', added: 'new in the source', removed: 'no longer in the source' } as const;
  const lines = [`# Update report: ${report.routineName}`, '', `Check of ${report.createdAt}. ${report.items.length} item(s) changed in the monitored source. Values are quoted as read.`, ''];
  for (const item of report.items) {
    lines.push(`## ${item.title} (${change[item.change]})`, '', `Source item: \`${item.resourceId}\``, '');
    if (item.binary) lines.push('Not a text file: its content cannot be compared here. Open the file to see it.', '');
    if (item.bookkeeping) lines.push('Only its revision, dates or comment count changed: no readable field is different.', '');
    for (const field of item.fields) lines.push(`### ${field.name}`, '', 'Before:', '', ...block(field.before), '', 'After:', '', ...block(field.after), '');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

// What a folder may hold as AI tool settings; the ones that exist are backed up when it is linked.
const AI_CONFIG = ['.claude', '.agents', '.codex', '.gemini', '.cursor', 'CLAUDE.md', 'AGENTS.md', 'GEMINI.md'];
// ponytail: skips only node_modules and .claude/worktrees (full repo copies); other bulky folders are copied too.
const backupFilter = (src: string): boolean => basename(src) !== 'node_modules' && !/[\\/]\.claude[\\/]worktrees$/.test(src);

const PROJECTS_TTL_MS = 1500;
const APPEARANCE_FILE = /^[\w .()-]{1,80}\.css$/i; // a theme or snippet file name (the same rule as theme.ts)

export function createService(root: string, deps: Deps) {
  // aiAccounts is made further down: the account is read only when a message is sent
  const conversations = createConversations((dir, id) => deps.chatChanged?.(basename(dir), id), (tool) => aiAccounts.active(tool), (dir, record, error) => {
    try {
      const project = basename(dir);
      const summary = projectSummary(project, root);
      const sound = noticeSound('chat', readPreferences(workspaceDir(root)), summary.notify);
      const text = (error || record.messages.at(-1)?.text || '').replace(/\s+/g, ' ').trim();
      if (sound) deps.notice?.({ kind: 'chat', sound, project, projectName: summary.name, here: true, state: error ? 'failed' : 'answered',
        label: record.title, detail: text.length > 140 ? `${text.slice(0, 139)}…` : text, chat: { id: record.id, tool: record.tool } });
    } catch { /* a notice never breaks the conversation */ }
  });
  // What each project's runs were when last looked at (runNotices), by workspace and project.
  const runsSeen = new Map<string, Map<string, string>>();
  let projectsScan: Promise<ProjectSummary[]> | null = null; // the `projects` scan in flight, or finished less than PROJECTS_TTL_MS ago
  let projectsDoneAt = 0; // when projectsScan finished (0: still running)
  // Every project path goes through the active workspace; it starts as the one opened last.
  // This computer says, every minute, that it has the workspace open (desktop/workspace-sync.ts): a workspace in a
  // synced folder warns the other computers. Leaving it takes the mark away.
  const presence = setInterval(() => markPresence(workspaceDir(root), machineName()), PRESENCE_EVERY_MS);
  presence.unref?.();
  const useWorkspace = (w: WorkspaceInfo): WorkspaceInfo => {
    conversations.closeIdle(); // an answer in progress goes on in its own workspace
    deps.artifactViewer?.close();
    projectsScan = null; // another workspace: a scan in flight is of the old one
    clearPresence(workspaceDir(root), machineName());
    setWorkspaceDir(root, w.path);
    markPresence(w.path, machineName());
    deps.onWorkspace?.(w.path);
    return w;
  };
  useWorkspace(activeWorkspace(root));
  let pickedWorkspace: string | null = null; // a folder chosen for a workspace in the native dialog
  let pendingImport: { operation: ReturnType<typeof cleanOperation>; agents: PackedAgent[] } | null = null; // an operation file read, waiting for the person's choice
  let diagramJobs = 0; // bound renderer work without making the UI or main process wait on a large queue
  const liveTerminal = (id?: string) => Boolean(id && deps.terminalAlive?.(id));
  // An operation step started in another workspace moves its own operation: that workspace is set only while fn runs
  // (synchronously), then the open one comes back. A workspace that is gone does nothing.
  const inWorkspace = <T,>(workspace: string | undefined, fn: () => T, none: T = [] as unknown as T): T => {
    const open = workspaceDir(root);
    const away = Boolean(workspace) && resolve(String(workspace)) !== resolve(open);
    if (away && !existsSync(String(workspace))) return none;
    if (away) setWorkspaceDir(root, String(workspace));
    try { return fn(); } finally { if (away) setWorkspaceDir(root, open); }
  };
  // The language the steps talk to the user in: the app's, as it last said (the main process drives steps without it).
  let driveLanguage = 'English';
  const STEP_CLOSE_MS = 5000; // a step's terminal closes this long after its summary: the agent's last words reach its tab
  // When a running step last showed life: its terminal printed, or it wrote a file (its outputs, its question).
  const stepActivity = (dir: string, slot: string, terminal?: string): number => {
    let at = terminal ? deps.terminalActivity?.(terminal) ?? 0 : 0;
    const look = (path: string) => { try { at = Math.max(at, statSync(path).mtimeMs); } catch { /* not there */ } };
    look(join(dir, 'waiting', `${slot}.md`));
    const out = join(dir, 'outputs', slot);
    if (existsSync(out)) for (const e of readdirSync(out, { recursive: true, withFileTypes: true })) if (e.isFile()) look(join(e.parentPath, e.name));
    return at;
  };
  // Files attached to a message to an operation's agent: paths in the project, that are there (at most 20).
  const attachedFiles = (project: string, raw: unknown): string[] => (Array.isArray(raw) ? raw : []).slice(0, 20).map((f) => {
    const path = String(f).replace(/\\/g, '/');
    if (!path || path.startsWith('/') || /^[a-z]:/i.test(path) || path.split('/').includes('..') || !existsSync(join(projectDir(project), path))) throw new ServiceError('Attach files of this project.');
    return path;
  });
  // The text the agent gets: the message and the paths of its attachments (from the framework root, as in its request).
  const withAttached = (project: string, text: string, files: string[]): string =>
    (files.length ? `${text}${text ? ' ' : ''}(attached files: ${files.map((f) => `${workspaceLabel(root)}/projects/${project}/${f}`).join(', ')})` : text);
  const failing = <T>(fn: () => T): T => { try { return fn(); } catch (e) { throw new ServiceError(e instanceof Error ? e.message : String(e)); } };
  const failingAsync = async <T>(fn: () => Promise<T>): Promise<T> => { try { return await fn(); } catch (e) { throw new ServiceError(e instanceof Error ? e.message : String(e)); } };

  // Which AI tools are installed: found in JS (no process per tool), kept 30 s for as long as the PATH is the same.
  // aiTools and an extension install forget it. Tests that fake detectTools skip the cache.
  let toolsSeen: { at: number; path: string; found: Record<ToolKey, boolean> } | null = null;
  const toolsCached = () => (toolsSeen && toolsSeen.path === (process.env.PATH ?? '') && Date.now() - toolsSeen.at < 30_000 ? toolsSeen.found : null);
  const toolsStore = (found: Record<ToolKey, boolean>) => { toolsSeen = { at: Date.now(), path: process.env.PATH ?? '', found }; return found; };
  const toolsNow = (): Record<ToolKey, boolean> => deps.detectTools?.() ?? toolsCached() ?? toolsStore(detectTools());
  const toolsFound = async (): Promise<Record<ToolKey, boolean>> => {
    if (deps.detectTools) return deps.detectTools();
    await pathReady(); // the PATH read that starts with the app (desktop/tool-path.ts)
    return toolsCached() ?? toolsStore(await detectToolsAsync());
  };

  // The two projects of a merge, as the merge module sees them.
  const mergeSides = (source: unknown, target: unknown): [MergeSide, MergeSide] => {
    const sides = [source, target].map((id): MergeSide => {
      const dir = projectDir(id);
      return { id: id as string, name: projectSummary(id as string, root).name, dir, linked: projectRepository(id as string, root) ?? '' };
    });
    if (sides[0].id === sides[1].id) throw new ServiceError('Choose another project to receive the files.');
    return [sides[0], sides[1]];
  };
  // A project note about to move to another project, checked.
  const noteMove = (project: string, path: unknown, target: unknown) => {
    const rel = String(path ?? '');
    if (!/^notes\/[^/\\]+\.md$/.test(rel)) throw new ServiceError('Only notes can be moved to another project.');
    const dir = projectDir(project), to = projectDir(target);
    if (target === project) throw new ServiceError('Choose another project.');
    const file = inside(dir, rel);
    if (!existsSync(file) || !statSync(file).isFile()) throw new ServiceError('This note no longer exists.');
    const links = new Set(linkedFiles(readFileSync(file, 'utf8'), rel).filter((p) => p !== rel && existsSync(join(dir, p)))).size;
    return { rel, dir, to, file, links, target: target as string };
  };
  const projectDir = (id: unknown): string => {
    if (!isProject(id, root)) throw new ServiceError('Unknown project.');
    return join(projectsDir(root), id);
  };

  const inside = (dir: string, rel: unknown): string => {
    try { return resolveInside(dir, String(rel ?? '')); } catch (e) {
      if (e instanceof PathError) throw new ServiceError(e.message);
      throw e;
    }
  };
  // Whether a destination picked in a save dialog is the source itself (same path, or a hard link to it).
  const sameFile = (source: string, destination: string): boolean => {
    const sourceStat = statSync(source), destinationStat = existsSync(destination) ? statSync(destination) : null;
    const canonicalDestination = destinationStat ? realpathSync(destination) : resolve(destination);
    const samePath = process.platform === 'win32' ? canonicalDestination.toLowerCase() === realpathSync(source).toLowerCase() : canonicalDestination === realpathSync(source);
    return samePath || !!destinationStat && destinationStat.dev === sourceStat.dev && destinationStat.ino === sourceStat.ino;
  };
  // Every path of a project the UI sends: "@folder/…" is inside the folder linked to it (shown live in the tree,
  // never copied), anything else inside the project folder. Both stay confined by resolveInside.
  const projectPath = (project: string, rel: unknown): string => {
    const r = String(rel ?? '');
    const key = linkedKey(r);
    const f = key ? linkedFolders(project, root).find((x) => x.key === key) : undefined;
    if (!f) {
      if (key === LINKED) throw new ServiceError('This project has no linked folder.');
      return inside(projectDir(project), r);
    }
    if (!f.here || !existsSync(f.path)) throw new ServiceError('This folder is not on this computer.');
    return inside(f.path, r.slice(f.key.length + 1));
  };
  const diagramTarget = (project: string, rel: unknown) => {
    const file = projectPath(project, rel), diagram = diagramKind(file);
    if (!diagram || !existsSync(file) || !statSync(file).isFile()) throw new ServiceError('Choose a diagram file.');
    if (statSync(file).size > DIAGRAM_SOURCE_LIMIT) throw new ServiceError('Diagram source is empty or too large.');
    return { file, diagram, path: posix(String(rel)) };
  };
  // A presentation Moki reads itself (zip based, not password protected), for its notes and comments.
  const slideFile = (project: string, rel: unknown) => {
    const file = projectPath(project, rel), stat = statSync(file, { throwIfNoEntry: false });
    if (!SLIDE_TYPES[extname(file).toLowerCase()] || !stat?.isFile() || stat.size > SLIDES_LIMIT) throw new ServiceError('Choose a PowerPoint presentation.');
    return file;
  };
  // Execution files belong to the app. The linked folder is the repository, shown live, not a drop target.
  const runsFolder = (rel: string) => rel === 'runs' || rel.startsWith('runs/');
  const sealedFolder = (rel: string) => rel.startsWith('@') || rel.startsWith('.');
  const activityLabels = (project: string) => new Map(listActivities(root, project).map((a) => [a.id, a.label]));
  const uniqueName = (folder: string, dest: string, fileName: string) => {
    const ext = extname(fileName);
    const stem = basename(fileName, ext);
    let name = fileName;
    for (let i = 1; existsSync(join(folder, name)); i++) name = `${stem}-${i}${ext}`;
    return dest ? `${dest}/${name}` : name;
  };
  // A file or folder moved to another folder of the project (dragged in the tree). What points at it here follows:
  // tags, PDF notes, comments (a folder's, for everything inside it). Moki's own folders stay where they are; a folder
  // never goes inside itself, and notes/ holds notes only.
  const moveOne = (project: string, from: unknown, toDir: unknown): string => {
    const source = String(from ?? '').replace(/\\/g, '/').replace(/\/+$/, '');
    const dest = String(toDir ?? '').replace(/\\/g, '/').replace(/\/+$/, '');
    if (!source || source === 'project.json' || source === 'tags.json') throw new ServiceError('This file stays where it is.');
    if (runsFolder(dest)) throw new ServiceError('Activities keep their own structure. Create it in another folder.');
    if (runsFolder(source)) return moveDelivered(project, source, dest);
    if (sealedFolder(source) || sealedFolder(dest)) throw new ServiceError('This file stays where it is.');
    const fromPath = projectPath(project, source);
    if (!existsSync(fromPath)) throw new ServiceError('File not found.');
    if (statSync(fromPath).isDirectory()) {
      if (FIXED_FOLDERS.has(source)) throw new ServiceError('The project’s fixed folders stay where they are.');
      if (dest === source || dest.startsWith(`${source}/`)) throw new ServiceError('A folder cannot go inside itself.');
      if (dest === 'notes' || dest.startsWith('notes/')) throw new ServiceError('Notes holds notes only.');
    }
    const parent = source.includes('/') ? source.slice(0, source.lastIndexOf('/')) : '';
    if (parent === dest) return source;
    const folder = projectPath(project, dest);
    if (!existsSync(folder) || !statSync(folder).isDirectory()) throw new ServiceError('Folder not found.');
    const destRel = uniqueName(folder, dest, basename(source));
    renameSync(fromPath, projectPath(project, destRel));
    moveFileTags(project, source, destRel, root);
    failing(() => movePdfNotes(projectDir(project), source, destRel));
    failing(() => moveHtmlComments(projectDir(project), source, destRel));
    return destRel;
  };
  // A run's state.json, read and written whole (the same shape npm run new-run writes).
  const runState = (project: string, runId: string) => join(projectDir(project), 'runs', runId, 'state.json');
  const writeRunState = (file: string, state: Record<string, unknown>) => {
    const next = `${file}.${randomBytes(3).toString('hex')}.tmp`;
    writeFileSync(next, `${JSON.stringify(state, null, 2)}\n`);
    renameSync(next, file);
  };
  // A file of Deliveries taken to another folder of the project: the run's state.json follows (its artifacts list
  // names the new place), so the run still finds what it delivered. Only a deliverable of a run that is over (an
  // AI may still be writing the state of one under way) and never the run's own files.
  const moveDelivered = (project: string, source: string, dest: string): string => {
    const runId = /^runs\/([^/]+)\/.+/.exec(source)?.[1];
    const run = runId ? listRuns(project, root).find((r) => r.id === runId) : undefined;
    const listed = run ? deliveredPaths(project, run.artifacts) : [];
    if (!run || !listed.includes(source)) throw new ServiceError('Activities keep their own structure. Create it in another folder.');
    if (run.status !== 'completed' && run.status !== 'cancelled') throw new ServiceError('Wait for the activity to finish before moving what it delivered.');
    if (sealedFolder(dest)) throw new ServiceError('This file stays where it is.');
    const fromPath = projectPath(project, source);
    if (!existsSync(fromPath) || !statSync(fromPath).isFile()) throw new ServiceError('File not found.');
    const folder = projectPath(project, dest);
    if (!existsSync(folder) || !statSync(folder).isDirectory()) throw new ServiceError('Folder not found.');
    const destRel = uniqueName(folder, dest, basename(source));
    const file = runState(project, run.id);
    const state = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    renameSync(fromPath, projectPath(project, destRel));
    const prefix = `workspace/projects/${project}/`;
    state.artifacts = (Array.isArray(state.artifacts) ? state.artifacts : []).map((a) => (deliveredPaths(project, [a])[0] === source ? `${prefix}${destRel}` : a));
    state.updatedAt = new Date().toISOString();
    writeRunState(file, state);
    moveFileTags(project, source, destRel, root);
    failing(() => movePdfNotes(projectDir(project), source, destRel));
    failing(() => moveHtmlComments(projectDir(project), source, destRel));
    return destRel;
  };
  // The run that holds what one conversation saved to Deliveries: named after the conversation (its date and id),
  // so every picture of that conversation goes to the same one. Created on the first save, already completed.
  const chatRun = (project: string, record: ChatRecord): { id: string; file: string; state: Record<string, unknown> } => {
    const created = new Date(record.created);
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = Number.isNaN(created.getTime()) ? '19700101-0000'
      : `${created.getFullYear()}${pad(created.getMonth() + 1)}${pad(created.getDate())}-${pad(created.getHours())}${pad(created.getMinutes())}`;
    const tail = createHash('sha256').update(record.id).digest('hex').slice(0, 6);
    const id = `${stamp}-chat-${tail}`;
    const file = runState(project, id);
    if (existsSync(file)) return { id, file, state: JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown> };
    const now = new Date().toISOString();
    mkdirSync(join(projectDir(project), 'runs', id, 'outputs'), { recursive: true });
    const title = `Chat: ${record.title || record.id}`.replace(/\s+/g, ' ').trim().slice(0, 120);
    const state = { schemaVersion: '1', id, project, title, tool: record.tool, createdAt: now, updatedAt: now, status: 'completed', currentStep: '',
      completedSteps: [], pending: [], approvals: [], inputs: [], results: [], artifacts: [] as string[] };
    writeRunState(file, state);
    failing(() => appendFileSync(join(projectDir(project), 'activity-log.md'), `| ${now.slice(0, 10)} | chat | ${id} | completed |\n`));
    return { id, file, state };
  };
  const copyInto = (project: string, source: string, dest: string) => {
    const rel = uniqueName(projectPath(project, dest), dest, basename(source));
    copyFileSync(source, projectPath(project, rel));
    return rel;
  };

  // An Excel, Word or PDF file of the project, and the system's "Open with".
  const openWithTarget = (project: string, rel: unknown): [AppChooser, string] => {
    const file = projectPath(project, rel);
    if (!existsSync(file) || !statSync(file).isFile()) throw new ServiceError('File not found.');
    if (!openWithType(file)) throw new ServiceError('"Open with" is only for Excel, Word and PDF files.');
    if (!deps.appChooser) throw new ServiceError('"Open with" is not available here.');
    return [deps.appChooser, file];
  };

  // A .pdf of the project, as a path relative to its folder (the root PdfCraft is confined to).
  const pdfTarget = (project: string, rel: unknown) => {
    const dir = realpathSync(projectDir(project));
    const file = inside(dir, rel);
    if (extname(file).toLowerCase() !== '.pdf' || !existsSync(file) || !statSync(file).isFile()) throw new ServiceError('PDF not found.');
    if (!deps.pdfcraft) throw new ServiceError('PDF comments and editing are not available here.');
    return { pdf: deps.pdfcraft, dir, path: posix(relative(dir, file)) };
  };
  // A change goes to "<name>-edited.pdf" beside the file when the file is one the user brought
  // (inbox/) or the change edits the document itself (pages, title, author: no undo after a save).
  // Later changes save that copy in place.
  const editedCopy = (dir: string, path: string, pageEdit: boolean): string | undefined => {
    if (/-edited(-\d+)?\.pdf$/i.test(path) || (!path.startsWith('inbox/') && !pageEdit)) return undefined;
    const base = path.slice(0, -4);
    let next = `${base}-edited.pdf`;
    for (let n = 2; existsSync(join(dir, next)); n++) next = `${base}-edited-${n}.pdf`;
    return next;
  };

  const findAgent = (name: unknown): Agent => {
    const agent = listAgents(root).find((a) => a.name === currentAgentName(String(name)));
    if (!agent) throw new ServiceError('Unknown agent.');
    return agent;
  };

  // The user's agent file, always resolved inside the library folder.
  const customFile = (agent: Agent): string => inside(libraryDir(root), `${agent.category}/${agent.name}.md`);

  // Agents a project may use: the usable agents whose tags reach it (scripts/lib/agent-tags.ts; no tag = every project).
  // Mycroft, who evolves Moki with the person, is in every project (agents/learning/mycroft.md).
  const ALWAYS_AGENTS = ['mycroft'];
  const enabledAgents = (project: string): string[] => { projectDir(project); const own = agentsOfProject(project, root); return [...own, ...ALWAYS_AGENTS.filter((n) => !own.includes(n) && listAgents(root).some((a) => a.name === n))]; };

  // Copies the folder's AI settings to <into>/<kind>-<date>/; undefined when it has none.
  function backupAiConfig(into: string, folder: string, kind: string, names = AI_CONFIG): string | undefined {
    const found = names.filter((n) => existsSync(join(folder, n)));
    if (!found.length) return undefined;
    const base = join(into, `${kind}-${stamp()}`);
    let dir = base;
    for (let n = 2; existsSync(dir); n++) dir = `${base}-${n}`;
    mkdirSync(dir, { recursive: true });
    for (const n of found) cpSync(join(folder, n), join(dir, n), { recursive: true, filter: backupFilter });
    return dir;
  }
  const backupsDir = (project: string): string => join(projectDir(project), 'backups');

  // A folder that may be linked to a project: it exists, is outside Moki and is not the whole user folder.
  const checkFolder = (picked: string): string => {
    if (!existsSync(picked) || !statSync(picked).isDirectory()) throw new ServiceError('Folder not found.');
    const folder = realpathSync(picked);
    if (folder === realpathSync(homedir())) throw new ServiceError('Choose a project folder, not your whole user folder.');
    if (isWithin(realpathSync(root), folder) || isWithin(folder, realpathSync(root))) throw new ServiceError('Choose a folder outside Moki.');
    return folder;
  };
  // Only a folder the user chose in the native dialog can be linked when creating a project.
  let picked: string | null = null;
  type FolderOffer = { folder: string; name: string; project?: ProjectSummary };
  // A folder the user chose (dialog or the system's "Open in Moki"): a folder linked to a project of the active workspace
  // returns it (it just opens); otherwise the folder and a suggested name, and only that folder may be linked by createProject.
  const offerFolder = (chosen: string): FolderOffer => {
    const folder = checkFolder(chosen);
    const known = listProjects(root).map((id) => projectSummary(id, root)).find((p) => p.repository && resolve(p.repository) === folder);
    if (known) return { folder, name: known.name, project: known };
    picked = folder;
    return { folder, name: basename(folder) };
  };

  // Hides a path from Git in .git/info/exclude (local only, no versioned file changes).
  // ponytail: only a .git folder; a worktree or submodule (.git file) is left alone, resolve its gitdir if that matters.
  function ignoreInGit(folder: string, line: string): void {
    const git = join(folder, '.git');
    if (!existsSync(git) || !statSync(git).isDirectory()) return;
    const exclude = join(git, 'info', 'exclude');
    const text = existsSync(exclude) ? readFileSync(exclude, 'utf8') : '';
    if (text.split(/\r?\n/).includes(line)) return;
    mkdirSync(join(git, 'info'), { recursive: true });
    writeFileSync(exclude, `${text}${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`);
  }

  // project.json's linked folders changed by one of core.ts's pure changes (another folder, none, a new main one).
  function changeFolders(project: string, change: (repos: Record<string, unknown>[]) => Record<string, unknown>[]) {
    projectsScan = null;
    const file = join(projectDir(project), 'project.json');
    const data = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    const repos = failing(() => change((Array.isArray(data.repositories) ? data.repositories : []) as Record<string, unknown>[]));
    writeFileSync(file, `${JSON.stringify({ ...data, repositories: repos }, null, 2)}\n`);
    return { ...projectSummary(project, root), backup: undefined as string | undefined };
  }

  // Records the folder in project.json and backs up its AI settings inside it (.moki-backup/link-<date>/).
  function linkFolder(project: string, folder: string) {
    projectsScan = null;
    const file = join(projectDir(project), 'project.json');
    const data = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    const repos = withLinkedFolder((Array.isArray(data.repositories) ? data.repositories : []) as Record<string, unknown>[], folder);
    const backup = backupAiConfig(join(folder, '.moki-backup'), folder, 'link');
    if (backup) ignoreInGit(folder, '.moki-backup/');
    writeFileSync(file, `${JSON.stringify({ ...data, repositories: repos }, null, 2)}\n`);
    return { ...projectSummary(project, root), backup };
  }

  // Skills and agents for all projects live in the user folder: Claude Code's, and .agents for Codex/Gemini/Cursor.
  const home = deps.home ?? homedir();
  // Accounts of the AI tools (desktop/ai-accounts.ts): the active one of each is set in this process's environment, so
  // everything started afterwards uses it. claude-profile.json is the first version's file (Claude only).
  const aiAccounts = createAiAccounts(home, join(workspacesHome(root), 'ai-accounts.json'), process.env, join(workspacesHome(root), 'claude-profile.json'));
  const globalSkillDirs = [join(home, '.claude', 'skills'), join(home, '.agents', 'skills')];
  const globalAgentsDir = join(home, '.claude', 'agents');

  // Moki's own ArtCraft skills (the ones the built-in artcraft agents use) can be linked to a project like global skills.
  const artcraftSkills = () => artcraftSkillsOf(root);
  const linkableSkills = () => new Set([...globalSkillDirs.flatMap(skillFolders), ...artcraftSkills()]);

  // A project's defaults: activities it sees (not the app's own actions), usable agents and skills, operations that exist.
  const checkDefaults = (project: string, value: unknown): ProjectDefault[] => {
    const list = parseDefaults(value);
    if (!Array.isArray(value) || list.length !== value.length) throw new ServiceError('Invalid project defaults.');
    const known: Record<ProjectDefault['kind'], Set<string>> = {
      activity: new Set(listActivities(root, project).filter((a) => a.source !== 'moki').map((a) => a.id)),
      agent: new Set(listAgents(root).filter(isUsableAgent).map((a) => a.name)),
      skill: new Set([...listSkills(root).filter((sk) => isUsable(sk.name, root)).map((sk) => sk.name), ...linkableSkills()]),
      operation: new Set(listOperations(root).map((o) => o.id)),
    };
    const unknown = list.filter((d) => !known[d.kind].has(d.id));
    if (unknown.length) throw new ServiceError(`Not available as a default here: ${unknown.map((d) => d.id).join(', ')}`);
    return list;
  };

  // Agent names accepted for a project: usable agents of the library only.
  const checkAgents = (names: unknown): string[] => {
    const usable = new Set(listAgents(root).filter(isUsableAgent).map((a) => a.name));
    const list = Array.isArray(names) ? [...new Set(names.map(String))] : [];
    const unknown = list.filter((n) => !usable.has(n));
    if (unknown.length) throw new ServiceError(`Unknown or unavailable agents: ${unknown.join(', ')}`);
    return list;
  };

  // plan.json: what the AI recommends for a blank project ("plan" activity). The AI writes it, so only
  // global skills and usable agents that exist, and context/<name>.md paths, are kept.
  const readPlan = (project: string): Plan | null => {
    let data: unknown;
    try { data = JSON.parse(readFileSync(join(projectDir(project), 'plan.json'), 'utf8')); } catch { return null; }
    if (!data || typeof data !== 'object') return null;
    const d = data as Record<string, unknown>;
    const strings = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string').map((s) => s.trim()).filter(Boolean))] : []);
    const global = linkableSkills();
    const usable = new Set(listAgents(root).filter(isUsableAgent).map((a) => a.name));
    const files = (Array.isArray(d.contextFiles) ? d.contextFiles : []) as { path?: unknown; contains?: unknown }[];
    const folders = (Array.isArray(d.folders) ? d.folders : []) as { path?: unknown; contains?: unknown }[];
    return {
      approved: d.approved === true,
      skills: strings(d.skills).filter((n) => global.has(n)),
      agents: strings(d.agents).filter((n) => usable.has(n)),
      searchSkills: strings(d.searchSkills).map((s) => s.slice(0, 80)).slice(0, 10),
      contextFiles: files.filter((f) => typeof f?.path === 'string' && CONTEXT_FILE.test(f.path))
        .map((f) => ({ path: String(f.path), contains: String(f.contains ?? '').slice(0, 300) })),
      folders: folders.filter((f) => typeof f?.path === 'string' && f.path.length <= 180 && PLAN_FOLDER.test(f.path))
        .slice(0, 50).map((f) => ({ path: String(f.path), contains: String(f.contains ?? '').slice(0, 300) })),
    };
  };
  const trash = deps.trash ?? (async (p: string) => rmSync(p, { recursive: true, force: true }));
  const doFetch = deps.fetch ?? fetch;
  // The name an export's save dialog proposes: inside the export folder of Settings › General while it exists.
  const exportName = (name: string): string => {
    const folder = readPreferences(workspaceDir(root)).exportFolder;
    try { return folder && statSync(folder).isDirectory() ? join(folder, name) : name; } catch { return name; }
  };
  let lastCheck: { at: number; info: UpdateInfo & { release: Parameters<typeof downloadInstaller>[0] } } | null = null;
  const UPDATE_TTL_MS = 60 * 60_000; // GitHub allows 60 requests an hour without signing in
  const runCmd = deps.runCommand ?? runCommand;
  const appVersion = () => (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }).version;
  const craftSystem = () => {
    const { platform, arch, family } = deps.craftSystem ?? { platform: process.platform, arch: process.arch };
    return { platform, arch, family: family ?? systemFamily(platform) };
  };
  const craftApp = (id: unknown) => {
    const app = CRAFT_APPS.find((a) => a.id === id);
    if (!app) throw new ServiceError('Unknown app.');
    return app;
  };
  // Moki's own skills that can run (draft or stable), for project and repository agents.
  const frameworkSkills = () => listSkills(root).filter((s) => isUsable(s.name, root)).map(({ name, description }) => ({ name, description }));

  const describe = (file: string): string => {
    try { return String((parseFrontmatter(readFileSync(file, 'utf8')).data as { description?: unknown } | null)?.description ?? ''); } catch { return ''; }
  };
  // Names are only accepted from these listings.
  const globalSkill = (name: unknown) => {
    const folders = globalSkillDirs.filter((d) => skillFolders(d).includes(String(name))).map((d) => join(d, String(name)));
    if (!folders.length) throw new ServiceError('This skill is not installed for all projects.');
    return folders;
  };
  const globalAgent = (name: unknown): string => {
    if (!agentFiles(globalAgentsDir).includes(String(name))) throw new ServiceError('This agent is not installed for all projects.');
    return join(globalAgentsDir, `${String(name)}.md`);
  };

  // Global and ArtCraft skills the project links by name, as the requests name them (scripts/lib/project-items.ts).
  const linkedGlobalSkills = (project: string) => linkedSkillsOf(project, root, home);

  // Skill and agent folders of each install scope. `label` is how agents name the skills folder:
  // relative to the framework root for a project (where AI tools start), absolute for global.
  // A project with a linked folder keeps them in that folder's .claude (only that repository uses them).
  const scopeFolders = (project: string, scope: unknown) => {
    if (scope === 'project') {
      projectDir(project);
      const skills = projectSkillsDir(project, root);
      const agents = projectAgentsDir(project, root);
      return { skills: projectSkillTargets(project, root), agents: agents.dir, label: skills.label, agentsLabel: agents.label };
    }
    if (scope === 'global') return { skills: globalSkillDirs, agents: globalAgentsDir, label: globalSkillDirs[0], agentsLabel: globalAgentsDir };
    throw new ServiceError('Choose where: this project or all projects.');
  };

  // Linking authorizes nothing: every write to a linked folder's .claude needs the user's confirmation for that action (allow),
  // and writeAllowed: false always refuses. Returns the linked folder ('' when the scope is not a linked project).
  const linkedWrite = (project: string, scope: unknown, allow: unknown, what: 'install' | 'agent' | 'remove'): string => {
    const linked = scope === 'project' ? linkedFolder(project, root) : null;
    const repo = linked?.path ?? '';
    if (linked?.writeBlocked) throw new ServiceError(`project.json does not allow writing to the linked folder ${repo} (writeAllowed: false).`);
    const verb = { install: 'Installing', agent: 'Creating the agent', remove: 'Removing' }[what];
    if (linked && allow !== true) throw new ServiceError(`${verb} changes ${repo}/.claude. A skill is also written to ${repo}/.agents, and an agent to ${repo}/.gemini, so Codex and Gemini can read them. Confirm the ${what === 'remove' ? 'removal' : what} to allow it.`);
    if (repo && !existsSync(repo)) throw new ServiceError(`The linked folder was not found: ${repo}. Link it again.`);
    return repo;
  };

  // A run's deliverables (state.json artifacts) as paths relative to the project.
  const deliveredPaths = (project: string, artifacts: unknown): string[] => (Array.isArray(artifacts) ? artifacts : [])
    .map((a) => String(a).replace(/\\/g, '/').replace(`workspace/projects/${project}/`, ''));
  // A deliverable is in context/ when a file there has its name and, while the deliverable is still in the run, its bytes.
  const inContext = (file: string, context: string[]) => context.some((c) => basename(c) === basename(file)
    && (!existsSync(file) || (statSync(c).size === statSync(file).size && readFileSync(c).equals(readFileSync(file)))));

  // The files under a run's outputs/ (paths relative to the project) that its state.json does not list as deliverables.
  const leftoversOf = (project: string, runId: unknown): string[] => {
    const run = listRuns(project, root).find((r) => r.id === runId);
    if (!run) throw new ServiceError('Unknown run.');
    const listed = deliveredPaths(project, run.artifacts);
    if (!listed.length) return [];
    const base = `runs/${run.id}/outputs`;
    const out: string[] = [];
    const walk = (abs: string, rel: string) => {
      for (const e of readdirSync(abs, { withFileTypes: true })) {
        const r = `${rel}/${e.name}`;
        if (e.isDirectory()) walk(join(abs, e.name), r);
        else if (e.isFile() && !listed.includes(r)) out.push(r);
      }
    };
    const abs = join(projectDir(project), 'runs', run.id, 'outputs');
    if (existsSync(abs)) walk(abs, base);
    return out.sort();
  };

  // An upload read from the user's computer, waiting for the user to choose items and confirm (see claudeUploadPick).
  let upload: Scan | null = null;
  // A folder, a .zip or one .md, read and scanned; nothing is written.
  const readUpload = (chosen: string, project: unknown, scope: unknown) => {
    if (!existsSync(chosen)) throw new ServiceError('Not found.');
    const st = statSync(chosen);
    const ext = extname(chosen).toLowerCase();
    if (st.isFile() && (!['.zip', '.md'].includes(ext) || st.size > LIMITS.maxTotalBytes)) throw new ServiceError(`Choose a folder, or a .zip or .md file of up to ${LIMITS.maxTotalBytes / 1048576} MB.`);
    if (!st.isFile() && !st.isDirectory()) throw new ServiceError('Choose a folder, or a .zip or .md file.');
    upload = failing(() => scan(st.isDirectory() ? readFolder(chosen) : ext === '.zip' ? readZip(readFileSync(chosen)) : readMarkdown(basename(chosen), readFileSync(chosen)), reservedNames()));
    return uploadPreview(project, scope);
  };
  // Moki's own skills and agents: an upload may not take their names.
  const reservedNames = () => ({
    skills: new Set(listSkills(root).map((x) => x.name)),
    agents: new Set(listAgents(root).filter((a) => a.source === 'builtin').map((a) => a.name)),
    activities: new Set(listActivities(root).filter((a) => a.source !== 'library').map((a) => a.id)),
  });
  // "bring" (a project's settings, "All projects"): everything goes where the workspace keeps it, for every project -
  // skills in the user folders, the person's agents and activities without a tag - and is linked to the project it
  // came from (its linked skills, library/uploads.json), so the project and the workspace settings both show it.
  const uploadFolders = (id: string, scope: unknown) => {
    if (scope !== 'bring') return scopeFolders(id, scope);
    projectDir(id);
    return { skills: globalSkillDirs, agents: libraryDir(root), label: globalSkillDirs[0], agentsLabel: libraryDir(root) };
  };
  const uploadTaken = (e: Scan['entries'][number], f: { skills: string[]; agents: string }, scope: unknown): boolean => {
    if (e.kind === 'activity') return Boolean(getActivity(e.name, root));
    if (e.kind === 'skill') return f.skills.some((d) => existsSync(join(d, e.name)));
    return scope === 'bring' ? listAgents(root).some((a) => a.name === e.name) : existsSync(join(f.agents, `${e.name}.md`));
  };
  const uploadPreview = (project: unknown, scope: unknown) => {
    if (!upload) throw new ServiceError('Choose what to upload first.');
    const id = typeof project === 'string' ? project : '';
    const f = uploadFolders(id, scope);
    const repo = scope === 'project' ? projectRepository(id, root) : '';
    const items = upload.entries.map((e) => {
      const taken = !e.blocked && uploadTaken(e, f, scope);
      return {
        kind: e.kind, name: e.name, from: e.from, description: e.description.slice(0, 300), files: e.files.length, bytes: e.files.reduce((n, x) => n + x.data.length, 0),
        discarded: e.discarded, blocked: e.blocked ?? (taken ? { reason: 'installed' as const } : undefined),
      };
    });
    return { items, ignored: upload.ignored, skillsFolders: f.skills, agentsFolder: f.agents, linked: repo };
  };

  function inboxFiles(dir: string) {
    const inbox = join(dir, 'inbox');
    if (!existsSync(inbox)) return [];
    return readdirSync(inbox)
      .filter((name) => !name.startsWith('.'))
      .map((name) => ({ name, st: statSync(join(inbox, name)) }))
      .filter(({ st }) => st.isFile())
      .map(({ name, st }) => ({ name, size: st.size, modified: st.mtime.toISOString() }))
      .sort((a, b) => b.modified.localeCompare(a.modified));
  }


  // The work/ folder (helper files) of each completed or cancelled run, deleted for good. Returns what went.
  // A source file of the project (the code viewer's kinds), for its line comments.
  function codeTarget(project: string, rel: string): string {
    const file = projectPath(project, String(rel ?? ''));
    if (!codeLanguage(basename(file)) || !existsSync(file) || !statSync(file).isFile()) throw new ServiceError('Choose a source file.');
    return file;
  }

  function removeFinishedWork(project: string): string[] {
    const dir = projectDir(project);
    const removed: string[] = [];
    for (const run of listRuns(project, root)) {
      const work = join(dir, 'runs', run.id, 'work');
      if (!DONE_STATUSES.has(String(run.status)) || !existsSync(work)) continue;
      try { rmSync(work, { recursive: true, force: true }); removed.push(`runs/${run.id}/work`); } catch { /* in use: next time */ }
    }
    return removed;
  }

  function tree(project: string): TreeNode[] {
    const base = projectDir(project);
    for (const name of FIXED_FOLDERS) mkdirSync(join(base, name), { recursive: true });
    const runs = new Map(listRuns(project, root).map((r) => [r.id, r]));
    const deliveries = (): TreeNode[] => [...runs.values()].sort((a, b) => b.id.localeCompare(a.id)).flatMap((run) => {
      const seen = new Set<string>();
      return deliveredPaths(project, run.artifacts).flatMap((rel): TreeNode[] => {
        const parts = rel.split('/');
        if (parts[0] !== 'runs' || parts[1] !== run.id || parts.some((p) => !p || p === '..' || p.startsWith('.')) || seen.has(rel)) return [];
        seen.add(rel);
        const full = join(base, ...parts);
        try {
          const st = statSync(full);
          if (!st.isFile() || ++count > MAX_TREE_ENTRIES) return [];
          return [{ name: parts[parts.length - 1], path: rel, type: 'file', size: st.size, mtime: st.mtimeMs }];
        } catch { return []; } // listed but gone
      });
    });
    let count = 0;
    // Level by level (breadth first), so a huge folder deep down never takes the place of what is near the top: the
    // MAX_TREE_ENTRIES budget goes to the shallow levels first, and a folder it does not reach is marked partial. A
    // folder with more than LARGE_FOLDER_FILES files keeps only its subfolders here, with the number of its files:
    // the app opens it as a folder view (folderEntries) instead of pouring the files into the tree.
    const walk = (start: string, from = base, prefix = ''): TreeNode[] => {
      const top: TreeNode[] = [];
      const queue: { dir: string; depth: number; into: TreeNode[]; node?: TreeNode }[] = [{ dir: start, depth: 0, into: top }];
      while (queue.length) {
        const { dir, depth, into, node } = queue.shift()!;
        if (count >= MAX_TREE_ENTRIES) { if (node) node.partial = true; continue; }
        let entries: Dirent[];
        try { entries = readdirSync(dir, { withFileTypes: true }); } catch { continue; } // gone or not readable
        entries = entries.filter((e) => !e.name.startsWith('.') && !(prefix && SKIP_LINKED.has(e.name)))
          .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
        const files = entries.filter((e) => e.isFile()).length;
        const large = Boolean(node) && files > LARGE_FOLDER_FILES && !(!prefix && /^(runs|notes)(\/|$)/.test(node?.path ?? ''));
        if (large && node) node.files = files;
        for (const e of entries) {
          if (large && !e.isDirectory()) continue;
          if (++count > MAX_TREE_ENTRIES) { if (node) node.partial = true; break; }
          const full = join(dir, e.name);
          const path = prefix + posix(relative(from, full));
          if (e.isDirectory()) {
            // runs/ shows as Deliveries: only the files the runs delivered (state.json artifacts), straight under it, newest
            // run first. The runs' folders are not walked (their run view and the Activities card show them).
            if (!prefix && depth === 0 && e.name === 'runs') { into.push({ name: e.name, path, type: 'dir', children: deliveries() }); continue; }
            const child: TreeNode = { name: e.name, path, type: 'dir', children: [] };
            into.push(child);
            if (depth < 8) queue.push({ dir: full, depth: depth + 1, into: child.children!, node: child });
          } else if (e.isFile()) {
            try { const st = statSync(full); into.push({ name: e.name, path, type: 'file', size: st.size, mtime: st.mtimeMs }); } catch { /* gone meanwhile */ }
          }
        }
      }
      return top;
    };
    const top = walk(base);
    if (!top.some((n) => n.name === 'notes')) top.push({ name: 'notes', path: 'notes', type: 'dir', children: [] }); // created with the first note
    const rank = (n: TreeNode): number => { const i = TOP_ORDER.indexOf(n.name); return i === -1 ? TOP_ORDER.length : i; };
    top.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
    const managed = enabledServers(project, root)
      .map((s): TreeNode => ({ name: s.name, path: `.mcps/Moki/${s.id}`, type: 'file', mcp: s.projects.length ? 'Moki (this project)' : 'Moki (global)' }));
    // The linked folders, first and live (not copied): the main one, then the others, their own files without .git,
    // node_modules and the like. One linked on another computer only shows, empty, to be chosen here.
    const linked: TreeNode[] = linkedFolders(project, root).map((f): TreeNode => (f.here && existsSync(f.path)
      ? { name: basename(f.path) || f.name, path: f.key, type: 'dir', linked: f.path, ...(f.main ? { mainFolder: true } : {}), children: walk(f.path, f.path, `${f.key}/`) }
      : { name: f.name, path: f.key, type: 'dir', linked: f.path, away: f.machine ?? '', ...(f.main ? { mainFolder: true } : {}), children: [] }));
    return [...linked, ...top, { name: 'MCPs', path: '.mcps', type: 'dir', children: [...managed, ...mcpServers(project)] }]; // last; ".mcps" never clashes with a real folder
  }

  // MCP servers the AI tools see in the project's repository (the linked folder, or the framework root where they start).
  // Inputs, outputs, MCP servers and AI tool written in an agent file; undefined when it has none (or cannot be read).
  function contractOf(file: string): AgentContract | undefined {
    let agent: Agent | null = null;
    try { agent = parseAgent(readFileSync(file, 'utf8'), 'custom', file).agent; } catch { /* unreadable */ }
    if (!agent || !(agent.inputs.length || agent.outputs.length || agent.outcomes.length || agent.mcps.length || agent.ai)) return undefined;
    return { inputs: agent.inputs, outputs: agent.outputs, ...(agent.outcomes.length ? { outcomes: agent.outcomes } : {}), mcps: agent.mcps, ai: agent.ai };
  }
  const withContractOf = (file: string): { contract?: AgentContract } => { const contract = contractOf(file); return contract ? { contract } : {}; };

  // The operations of a project: the ones set as its defaults (Project settings) first, then its older "operations" list.
  const linkedOperations = (project: string): string[] => {
    const data = JSON.parse(readFileSync(join(projectDir(project), 'project.json'), 'utf8')) as { operations?: unknown; defaults?: unknown };
    const defaults = parseDefaults(data.defaults).filter((d) => d.kind === 'operation').map((d) => d.id);
    return [...new Set([...defaults, ...(Array.isArray(data.operations) ? data.operations.map(String) : [])])];
  };
  // An activity as the app shows it: what it points to, whether it can run, whether it is a favorite.
  const frameworkSkill = (name: string) => existsSync(join(root, 'skills', name, 'SKILL.md'));
  const activityInfo = (a: ActivityDef, project: string | undefined, stars: string[]) => {
    const target = a.target;
    const skills = activitySkills(a);
    const skill = skills[0] ?? '';
    const agent = target.kind === 'agent' ? listAgents(root).find((x) => x.name === target.name) : undefined;
    const unavailableSkill = skills.find((s) => frameworkSkill(s) && !isUsable(s, root));
    const available = a.id === 'resume' ? true
      : a.target.kind === 'agent' ? Boolean(agent && isUsableAgent(agent))
      : target.kind === 'operation' ? listOperations(root).some((o) => o.id === target.name)
      : skills.every((s) => !frameworkSkill(s) || isUsable(s, root)); // installed skills outside the framework remain usable
    return {
      id: a.id, label: a.label, hint: a.description, category: a.category, source: a.source, target: a.target, files: a.files,
      needsFiles: a.files === 'required', note: a.note, tags: a.tags, effort: a.effort, skill, skills, favorite: stars.includes(a.id),
      available, status: unavailableSkill ? skillStatus(unavailableSkill, root) : skill && frameworkSkill(skill) ? skillStatus(skill, root) : available ? 'ready' : 'unavailable',
    };
  };
  // What the person typed for an activity of their own: checked like a file of activities/, and its target must exist.
  const activityText = (raw: unknown): { label: string; text: string } => {
    const r = (raw ?? {}) as Record<string, unknown>;
    const kind = String(r.kind ?? '') as TargetKind;
    const name = String(r.target ?? '').trim();
    if (!TARGET_KINDS.includes(kind)) throw new ServiceError('Choose text only, skills, an agent, a workflow or an operation.');
    let target: ActivityTarget;
    if (kind === 'prompt') target = { kind: 'prompt' };
    else if (kind === 'skills') {
      const names = Array.isArray(r.skills) ? r.skills.filter((s): s is string => typeof s === 'string').map((s) => s.trim()) : [];
      if (!names.length || names.length !== (Array.isArray(r.skills) ? r.skills.length : 0) || new Set(names).size !== names.length) throw new ServiceError('Choose one or more different skills.');
      const offered = new Set(listSkills(root).filter((s) => isUsable(s.name, root)).map((s) => s.name));
      if (names.some((s) => !offered.has(s))) throw new ServiceError('Choose skills that are available in the list.');
      target = names.length === 1 ? { kind: 'skill', name: names[0] } : { kind: 'skills', names };
    } else {
      if (!/^[a-z0-9][a-z0-9:-]{0,99}$/.test(name)) throw new ServiceError('Choose the skill, agent, workflow or operation it uses.');
      target = { kind, name };
    }
    if (kind === 'agent' && !listAgents(root).some((a) => a.name === name)) throw new ServiceError(`There is no agent "${name}".`);
    if (kind === 'workflow' && !existsSync(join(root, 'skills', 'qa-orchestrator', 'references', 'workflows', `${name}.md`))) throw new ServiceError(`There is no workflow "${name}".`);
    if (kind === 'operation' && !listOperations(root).some((o) => o.id === name)) throw new ServiceError(`There is no operation "${name}".`);
    const files = (FILES_RULES.includes(String(r.files) as FilesRule) ? String(r.files) : 'optional') as FilesRule;
    const label = cleanPrompt(String(r.label ?? '')).slice(0, 80);
    if (!label) throw new ServiceError('Give the activity a name.');
    const tags = Array.isArray(r.tags) ? r.tags.map(String) : [];
    const template = String(r.template ?? '').replace(/\r\n/g, '\n').slice(0, 4000);
    if (target.kind === 'prompt' && !template.trim()) throw new ServiceError('Write the request for this text-only activity.');
    if (/^---/m.test(template)) throw new ServiceError('The text of the request cannot have a line with ---.');
    if (r.effort && !isEffort(r.effort)) throw new ServiceError('Choose the effort from the list.');
    const effort = isEffort(r.effort) ? r.effort : '';
    return { label, text: activityMarkdown({ label, description: cleanPrompt(String(r.description ?? '')).slice(0, 300), category: cleanPrompt(String(r.category ?? '')).slice(0, 40) || 'Other', target, files, note: cleanPrompt(String(r.note ?? '')).slice(0, 200), tags, template, effort }) };
  };
  const knownOperation = (id: unknown) => {
    const op = listOperations(root).find((o) => o.id === id);
    if (!op) throw new ServiceError('Unknown operation.');
    return op;
  };
  const runDir = (project: string, runId: unknown): string => {
    const id = String(runId ?? '');
    if (!listRuns(project, root).some((r) => r.id === id && isOperationRun(r))) throw new ServiceError('Unknown operation run.');
    return join(projectDir(project), 'runs', id);
  };
  // The file an agent's step reads: a library agent by its path in the framework, an agent for every project by its full path.
  const agentFile = (a: OperationAgent): string => (a.source === 'library'
    ? listAgents(root).find((x) => x.name === a.name)?.path ?? ''
    : posix(join(globalAgentsDir, `${a.name}.md`)));
  // MCP servers each AI tool sees for this project (null: Moki cannot tell for that tool).
  const mcpsByTool = (project: string): Record<string, string[] | null> => {
    const by: Record<string, string[] | null> = Object.fromEntries(AGENT_AIS.map((t) => [t, [] as string[]]));
    const owner: Record<string, string> = {
      '.mcp.json': 'claude', 'Claude Code (local)': 'claude', 'Claude Code (user)': 'claude',
      '.codex/config.toml': 'codex', '.cursor/mcp.json': 'cursor-agent', '.gemini/settings.json': 'gemini',
    };
    for (const n of mcpServers(project)) { const tool = owner[n.mcp ?? '']; if (tool && by[tool]) by[tool]?.push(n.name); }
    // The servers on in Moki: Claude Code, Cursor and Antigravity get them when Moki starts them.
    const managed = enabledServers(project, root).map((s) => s.id);
    for (const tool of ['claude', 'cursor-agent', 'antigravity']) if (by[tool]) by[tool] = [...new Set([...(by[tool] ?? []), ...managed])];
    return by;
  };

  function operationAgents(): OperationAgent[] {
    const library = listAgents(root).filter(isUsableAgent).map((a): OperationAgent => ({
      key: `library:${a.name}`, name: a.name, source: 'library', description: a.description, access: a.access, inputs: a.inputs, outputs: a.outputs, outcomes: a.outcomes, mcps: a.mcps, ai: a.ai,
    }));
    const global = agentFiles(globalAgentsDir).map((name): OperationAgent => {
      const file = join(globalAgentsDir, `${name}.md`);
      const c = { outcomes: [] as string[], ...(contractOf(file) ?? { inputs: [], outputs: [], mcps: [], ai: '' }) };
      return { key: `global:${name}`, name, source: 'global', description: describe(file), access: '', ...c };
    });
    return [...library, ...global];
  }

  function mcpServers(project: string | null): TreeNode[] {
    const repo = (project && projectRepository(project, root)) || root;
    const json = (file: string): Record<string, unknown> => { try { return JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>; } catch { return {}; } };
    const claude = json(join(home, '.claude.json')) as { mcpServers?: unknown; projects?: Record<string, { mcpServers?: unknown }> };
    const sources: [string, unknown][] = [
      ['.mcp.json', json(join(repo, '.mcp.json')).mcpServers],
      ['Claude Code (local)', (claude.projects?.[repo] ?? claude.projects?.[posix(repo)])?.mcpServers],
      ['Claude Code (user)', claude.mcpServers],
      ['.cursor/mcp.json', json(join(repo, '.cursor', 'mcp.json')).mcpServers],
      ['.vscode/mcp.json', json(join(repo, '.vscode', 'mcp.json')).servers],
      ['.gemini/settings.json', json(join(repo, '.gemini', 'settings.json')).mcpServers],
    ];
    // ponytail: TOML read by regex (only [mcp_servers.<name>] headers); use a TOML parser if more fields are needed.
    let codex = '';
    try { codex = readFileSync(join(repo, '.codex', 'config.toml'), 'utf8'); } catch { /* no Codex config */ }
    sources.push(['.codex/config.toml', Object.fromEntries([...codex.matchAll(/^\[mcp_servers\.("?)([^\]"]+)\1\]/gm)].map((m) => [m[2], 1]))]);
    return sources.flatMap(([source, servers]) => Object.keys(servers && typeof servers === 'object' ? servers : {})
      .map((name): TreeNode => ({ name, path: `.mcps/${source}/${name}`, type: 'file', mcp: source })));
  }

  // ---------------------------------------------------------- MCP Manager (scripts/lib/mcp.ts)

  const statusFile = (): string => join(workspaceDir(root), 'mcp-status.json');
  const mcpStatus = (): Record<string, ProbeResult> => { try { return JSON.parse(readFileSync(statusFile(), 'utf8')) as Record<string, ProbeResult>; } catch { return {}; } };
  const saveStatus = (status: Record<string, ProbeResult>): void => { mkdirSync(workspaceDir(root), { recursive: true }); writeFileSync(statusFile(), `${JSON.stringify(status, null, 2)}\n`); };
  // What the MCP Manager did, without values: <workspace>/logs/mcp.log.
  const mcpLog = (line: Record<string, unknown>): void => {
    try {
      mkdirSync(join(workspaceDir(root), 'logs'), { recursive: true });
      appendFileSync(join(workspaceDir(root), 'logs', 'mcp.log'), `${JSON.stringify({ at: new Date().toISOString(), ...line })}\n`);
    } catch { /* the log never stops the action */ }
  };
  // The code index of the "codegraph" plugin: built by Moki in the linked folder, once, in the background (never blocks a launch).
  // Without the command or without a writable linked folder it does nothing; a folder being indexed is not started twice.
  const indexing = new Set<string>();
  const ensureCodegraphIndex = (project: string): void => {
    const linked = linkedFolder(project, root);
    if (!linked || linked.writeBlocked || !(deps.which ?? which)('codegraph') || !existsSync(linked.path) || existsSync(join(linked.path, '.codegraph')) || indexing.has(linked.path)) return;
    indexing.add(linked.path);
    // 10 minutes: a big repository; telemetry off in the environment as well as in the server's arguments.
    Promise.resolve(runCmd('codegraph', ['init', '--local-only', '--yes', linked.path], 600_000, { CODEGRAPH_TELEMETRY: '0', DO_NOT_TRACK: '1' }))
      .then((out) => mcpLog({ action: 'codegraph-init', project, ok: out !== null }), () => mcpLog({ action: 'codegraph-init', project, ok: false }))
      .finally(() => indexing.delete(linked.path));
  };
  // Before an AI session of a project: with codegraph on, the linked folder is indexed when the command is there (returns ''),
  // and when it is not the session still opens and the returned notice says how to install it (Moki never installs it).
  const codegraphPrepare = (project: string): string => {
    if (!projectSummary(project, root).plugins.includes('codegraph')) return '';
    if (!(deps.which ?? which)('codegraph')) return CODEGRAPH_MISSING;
    ensureCodegraphIndex(project);
    return '';
  };
  // Starts the AI with the project's own app plugins and the codegraph preparation above.
  const launchWithPlugins = (tool: ToolKey, prompt: string, project: string, extra?: string[]): LaunchResult => {
    const notice = codegraphPrepare(project);
    const result = deps.launch(tool, prompt, root, projectSummary(project, root).plugins, extra);
    return notice && result.opened ? { ...result, message: `${result.message} ${notice}` } : result;
  };
  // The projects a server is given to, for the list and the delete confirmation.
  const usersOf = (s: McpServer): string[] => (s.enabled ? listProjects(root).filter((p) => appliesTo(s, p)) : []);

  // Moki's own read-only server (ide/mcp/server.ts), bound to the project; the installed app runs its bundle (QA_MCP_SERVER).
  // chat: the Moki conversation the server works for (its labs show there).
  const generated = (project: string, servers: McpServer[], chat?: string): GeneratedEntry[] => {
    const moki = mokiServer(project, root, process.env.QA_MCP_SERVER || join(root, 'ide', 'mcp', 'server.ts'), which('node'));
    if (chat) moki.args.push('--chat', chat);
    return generatedEntries(moki, servers);
  };

  // One agent file, in Gemini's shape, next to the Claude one. A file the person wrote under the same name stays.
  const writeGeminiCopy = (dir: string, source: string): void => {
    const agent = geminiAgent(readFileSync(source, 'utf8'));
    if (!agent) return;
    const dest = join(dir, `${agent.name}.md`);
    if (existsSync(dest) && !readFileSync(dest, 'utf8').includes(GEMINI_AGENT_MARK)) return;
    mkdirSync(dir, { recursive: true });
    writeFileSync(dest, agent.text);
  };
  const dropGeminiCopy = (dir: string, name: string): void => {
    const file = join(dir, `${name}.md`);
    if (!existsSync(file)) return;
    try { if (readFileSync(file, 'utf8').includes(GEMINI_AGENT_MARK)) rmSync(file); } catch { /* leave a file we cannot read */ }
  };
  // Agents this project may use, as Gemini CLI subagents in <root>/.gemini/agents (the folder Gemini reads when Moki starts it).
  const publishGeminiAgents = (project: string): void => {
    const files = new Map<string, string>();
    const enabled = new Set(agentsOfProject(project, root));
    for (const agent of listAgents(root)) {
      if (!enabled.has(agent.name) || !isUsableAgent(agent)) continue;
      const text = geminiAgent(readFileSync(resolve(root, agent.path), 'utf8'));
      if (text) files.set(text.name, text.text);
    }
    const own = projectAgentsDir(project, root).dir;
    for (const name of agentFiles(own)) {
      const text = geminiAgent(readFileSync(join(own, `${name}.md`), 'utf8'));
      if (text) files.set(text.name, text.text);
    }
    syncGeminiAgents(join(root, '.gemini', 'agents'), files);
  };

  // The project's MCP servers for a tool Moki starts. Each tool gets the servers that apply to this project.
  // Claude Code gets --mcp-config (a file in workspace/temporary/). Codex gets -c overrides and its home config stays.
  // Cursor, Gemini and Antigravity open in the Moki folder, so their file there is rewritten (the person's entries stay)
  // and holds the last project started in that tool.
  // chat (Claude and Codex, whose config is per process): the conversation, for the labs the AI makes in it.
  function mcpLaunch(tool: ToolKey, project: string, servers: McpServer[] = enabledServers(project, root), scratch = join(root, 'workspace', 'temporary'), chat?: string): string[] {
    try { mirrorProjectSkills(project, root); } catch (e) { mcpLog({ action: 'skills', project, error: e instanceof Error ? e.message : String(e) }); }
    const entries = generated(project, servers, tool === 'claude' || tool === 'codex' ? chat : undefined);
    if (tool === 'claude') {
      const dir = scratch;
      mkdirSync(dir, { recursive: true });
      const file = join(dir, `mcp-${project}-${stamp()}.json`);
      writeFileSync(file, `${JSON.stringify(toolConfig(entries, 'claude'), null, 2)}\n`);
      return ['--mcp-config', file];
    }
    if (tool === 'codex') return codexLaunchArgs(entries);
    if (tool === 'cursor' || tool === 'cursor-agent') {
      try { writeMerged(join(root, '.cursor', 'mcp.json'), entries, 'cursor'); } catch (e) { mcpLog({ action: 'cursor', project, error: e instanceof Error ? e.message : String(e) }); }
    }
    // Antigravity CLI reads MCP servers only from mcp_config.json (global, or <workspace>/.agents/), never from .gemini/settings.json.
    if (tool === 'antigravity') {
      try { writeMerged(join(root, '.agents', 'mcp_config.json'), entries, 'antigravity'); } catch (e) { mcpLog({ action: tool, project, error: e instanceof Error ? e.message : String(e) }); }
    }
    if (tool === 'gemini' || tool === 'antigravity') {
      if (tool === 'gemini') try { writeMerged(join(root, '.gemini', 'settings.json'), entries, 'gemini'); } catch (e) { mcpLog({ action: tool, project, error: e instanceof Error ? e.message : String(e) }); }
      try { publishGeminiAgents(project); } catch (e) { mcpLog({ action: 'agents', project, error: e instanceof Error ? e.message : String(e) }); }
    }
    return [];
  }

  // The servers the AI tools have in their own files, to import into Moki (Moki's own entries left out).
  function foundServers(project: string | null): { source: string; name: string; config: unknown }[] {
    const repo = (project && projectRepository(project, root)) || root;
    const json = (file: string): Record<string, unknown> => { try { return JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>; } catch { return {}; } };
    const claude = json(join(home, '.claude.json')) as { mcpServers?: unknown; projects?: Record<string, { mcpServers?: unknown }> };
    const sources: [string, unknown][] = [
      ['.mcp.json', json(join(repo, '.mcp.json')).mcpServers],
      ['Claude Code (local)', (claude.projects?.[repo] ?? claude.projects?.[posix(repo)])?.mcpServers],
      ['Claude Code (user)', claude.mcpServers],
      ['.cursor/mcp.json', json(join(repo, '.cursor', 'mcp.json')).mcpServers],
      ['.vscode/mcp.json', json(join(repo, '.vscode', 'mcp.json')).servers],
      ['.gemini/settings.json', json(join(repo, '.gemini', 'settings.json')).mcpServers],
    ];
    return sources.flatMap(([source, servers]) => Object.entries(servers && typeof servers === 'object' ? servers as Record<string, unknown> : {})
      .filter(([name, c]) => name !== MOKI_SERVER && !name.startsWith('moki-') && c && typeof c === 'object')
      .map(([name, config]) => ({ source, name, config })));
  }

  // Images a project's Markdown points to (relative paths), embedded as data: URIs: inside the project only
  // (inside() rejects .. and symlinks out), raster types only, each up to IMAGE_LIMIT and OFFICE_LIMIT in all.
  function imageResolver(project: string, from: string, budget = OFFICE_LIMIT): (src: string) => string | null {
    return (src) => {
      const type = IMAGE_TYPES[extname(src).toLowerCase()];
      if (!type || type === 'image/svg+xml' || src.startsWith('/') || src.startsWith('\\')) return null;
      try {
        const file = projectPath(project, posix(join(dirname(from), decodeURIComponent(src))));
        const stat = statSync(file);
        if (!stat.isFile() || stat.size > IMAGE_LIMIT || stat.size > budget) return null;
        budget -= stat.size;
        return `data:${type};base64,${readFileSync(file).toString('base64')}`;
      } catch { return null; }
    };
  }

  // The same pictures for a view of the app: no bytes, only a ref to the file, which the page draws through moki-file://
  // (docImages, then desktop/main.ts) when it scrolls near. A document with a hundred prints stays small.
  function imageLinker(project: string, from: string): (src: string) => { ref: string } | null {
    return (src) => {
      const type = IMAGE_TYPES[extname(src).toLowerCase()];
      if (!type || type === 'image/svg+xml' || src.startsWith('/') || src.startsWith('\\')) return null;
      try {
        const rel = posix(join(dirname(from), decodeURIComponent(src)));
        const stat = statSync(projectPath(project, rel));
        return stat.isFile() && stat.size <= IMAGE_LIMIT ? { ref: imageRef(project, rel) } : null;
      } catch { return null; }
    };
  }

  function readFile(project: string, rel: string): FileContent | Promise<FileContent> {
    const file = projectPath(project, rel);
    if (!existsSync(file) || !statSync(file).isFile()) throw new ServiceError('File not found.');
    const path = posix(String(rel));
    const ext = extname(file).toLowerCase();
    const stat = statSync(file); // taken before reading: a change in between only costs the app one extra read
    const size = stat.size;
    const diagram = diagramKind(file);
    if (diagram) {
      if (size > DIAGRAM_SOURCE_LIMIT) return { kind: 'binary', path, size, openable: isOpenable(file), reason: 'Diagram source is empty or too large.' };
      const text = readFileSync(file, 'utf8');
      return { kind: 'diagram', path, text, diagram, editable: false, version: diagramHash(text) };
    }
    if (ext === '.excalidraw') {
      if (size > DIAGRAM_SOURCE_LIMIT) return { kind: 'binary', path, size, openable: true, reason: 'Drawing too large to open.' };
      return { kind: 'drawing', path, text: readFileSync(file, 'utf8') };
    }
    if (ext === '.doc' || ext === '.xls') return { kind: 'binary', path, size, openable: true, legacy: ext === '.doc' ? 'doc' : 'xls' };
    if (OFFICE_TYPES[ext]) {
      const what = OFFICE_TYPES[ext] === 'docx' ? 'Word document' : 'spreadsheet';
      if (size > OFFICE_LIMIT) return { kind: 'binary', path, size, openable: true, reason: `${what[0].toUpperCase()}${what.slice(1)} too large to preview.` };
      const data = readFileSync(file);
      // Password-protected (and old .doc/.xls) files are not zip packages.
      if (data.subarray(0, 4).toString('hex') === 'd0cf11e0') return { kind: 'binary', path, size, openable: true, reason: `Password-protected ${what}: open it in your program.` };
      const kind = OFFICE_TYPES[ext];
      const version = createHash('sha256').update(data).digest('hex');
      const shape = (r: OfficeParsed): FileContent => (r.kind === 'docx' ? { kind: 'docx', path, html: r.html, version, document: r.document } : { kind: 'xlsx', path, sheets: r.sheets as Sheet[], version, workbook: r.workbook });
      const failed = (): FileContent => ({ kind: 'binary', path, size, openable: true, reason: `Could not read this ${what}.` });
      // With a parse client (the desktop app) the parse runs on a worker thread and the answer is a Promise;
      // without one (tests, other hosts) it runs inline, as before.
      if (deps.parse) return deps.parse.parse(kind, data).then(shape).catch(failed);
      try { return shape(parseOffice(kind, data)); } catch { return failed(); }
    }
    if (ext === '.pdf') {
      if (size > OFFICE_LIMIT) return { kind: 'binary', path, size, openable: true, reason: 'PDF too large to preview.' };
      return served({ kind: 'pdf', path, size, mtime: stat.mtimeMs }, file);
    }
    if (IMAGE_TYPES[ext]) {
      if (size > IMAGE_LIMIT) return { kind: 'binary', path, size, openable: true, reason: 'Image too large to preview.' };
      return served({ kind: 'image', path, size, mtime: stat.mtimeMs }, file);
    }
    if (SLIDE_TYPES[ext]) {
      if (size > SLIDES_LIMIT) return { kind: 'binary', path, size, openable: true, reason: 'Presentation too large to preview.' };
      // Password-protected presentations are not zip packages.
      const head = Buffer.alloc(4);
      const fd = openSync(file, 'r');
      try { readSync(fd, head, 0, 4, 0); } finally { closeSync(fd); }
      if (head.toString('hex') === 'd0cf11e0') return { kind: 'binary', path, size, openable: true, reason: 'Password-protected presentation: open it in your program.' };
      return served({ kind: 'slides', path, size, mtime: stat.mtimeMs }, file);
    }
    // A local page (prototype, exported deck): shown from disk through its URL, so the text limit does not apply.
    if (ext === '.html' || ext === '.htm') {
      if (size > HTML_LIMIT) return { kind: 'binary', path, size, openable: isOpenable(file), reason: 'Page too large to preview.' };
      return served({ kind: 'html', path, text: size > TEXT_LIMIT ? '' : readFileSync(file, 'utf8') }, file);
    }
    if (VIDEO_TYPES[ext]) {
      if (size > VIDEO_LIMIT) return { kind: 'binary', path, size, openable: true, reason: 'Video too large to play here.' };
      return served({ kind: 'video', path, size, mtime: stat.mtimeMs }, file);
    }
    const language = codeLanguage(basename(file));
    const isText = ext === '.md' || ext === '.json' || TEXT_TYPES.has(ext) || Boolean(language);
    if (!isText) return { kind: 'binary', path, size, openable: isOpenable(file) };
    if (size > TEXT_LIMIT) return { kind: 'binary', path, size, openable: isOpenable(file), reason: 'File too large to preview.' };
    const text = readFileSync(file, 'utf8');
    if (ext === '.md') return { kind: 'markdown', path, text, html: markdownToHtml(text, { image: imageLinker(project, path), comments: true }), editable: true };
    if (language) return { kind: 'code', path, text, language };
    // JSON shows as code, with its colors and as written (comments included, as in tsconfig).
    if (ext === '.json') return { kind: 'code', path, text, language: 'json' };
    return { kind: 'text', path, text, editable: isEditable(file) };
  }

  // Prepare once: opening another AI and calling into a conversation use the same validation and context.
  function prepareLaunch(req: LaunchRequest) {
    const project = isProject(req?.project, root) ? req.project : null;
    if (!project) throw new ServiceError('Unknown project.');
    const activity = String(req.activity ?? '');
    const trackingId = req.trackingId;
    if (trackingId !== undefined && (typeof trackingId !== 'string' || !/^[a-f0-9]{32}$/.test(trackingId) || activity === 'resume' || activity === 'talk' || activity === 'call')) throw new ServiceError('Invalid activity tracking identifier.');
    const def = listActivities(root, project).find((a) => a.id === activity); // only the activities this project sees
    if (!def) throw new ServiceError('Unknown activity.');
    if (activity === 'talk' && !req.agent) throw new ServiceError('Choose the agent to talk with.');
    const skillName = activity === 'skill' ? String(req.skill ?? '').trim() : '';
    if (activity === 'skill' && !isUsable(skillName, root)) throw new ServiceError('Choose a skill that can run.');
    if (def.target.kind === 'operation') throw new ServiceError(`The activity "${def.label}" starts the operation ${def.target.name}: start it from the Operations panel.`);
    if (!activityInfo(def, project, []).available) throw new ServiceError(`The activity "${def.label}" is not available yet.`);
    const tool = String(req.tool ?? '');
    if (!isTool(tool)) throw new ServiceError('Unknown tool.');
    const language = LANGUAGES.includes(String(req.language)) ? String(req.language) : 'English';
    const note = cleanPrompt(String(req.note ?? '')).slice(0, 2000);
    const dir = projectDir(project);
    const available = new Set(inboxFiles(dir).map((f) => f.name));
    const names = Array.isArray(req.files) ? req.files.map(String) : [];
    const unknown = names.filter((n) => !available.has(n));
    if (unknown.length) throw new ServiceError(`Not in the project inbox: ${unknown.join(', ')}`);
    if (def.files === 'required' && !names.length) throw new ServiceError('This activity needs at least one file from the inbox.');
    const files = names.map((n) => `${workspaceLabel(root)}/projects/${project}/inbox/${n}`);
    let run = '';
    if (activity === 'resume') {
      run = String(req.run ?? '');
      if (!openRuns(project, root).some((r) => r.id === run)) throw new ServiceError('Choose an open activity to resume.');
    }
    let agent: { name: string; path: string } | undefined;
    if (req.agent) {
      const chosen = findAgent(String(req.agent));
      if (!isUsableAgent(chosen)) throw new ServiceError(`The ${chosen.name} agent is not available yet.`);
      if (!enabledAgents(project).includes(chosen.name)) throw new ServiceError(`The ${chosen.name} agent is not enabled in this project.`);
      agent = { name: chosen.name, path: chosen.path };
    } else if (def.target.kind === 'agent') {
      // An activity of an agent: that agent, unless the person chose another.
      const name = def.target.name;
      const own = listAgents(root).find((a) => a.name === name);
      if (!own || !isUsableAgent(own)) throw new ServiceError(`The ${name} agent is not available yet.`);
      agent = { name: own.name, path: own.path };
    }
    // Shared context is worked out here again from the tags; the UI only says what to leave out.
    const exclude = new Set(Array.isArray(req.exclude) ? req.exclude.map(String) : []);
    const choice = activity === 'resume' ? { own: [], shared: [] } : contextChoice(project, root);
    const offered = new Set([...choice.own, ...choice.shared.flatMap((g) => g.sources.flatMap((s) => s.paths))]);
    const stray = [...exclude].filter((p) => !offered.has(p));
    if (stray.length) throw new ServiceError(`Not in this project's context: ${stray.join(', ')}`);
    const seen = new Set<string>();
    const shared = choice.shared.flatMap((g) => g.sources.map((s) => ({
      tag: g.tag.name, project: s.project,
      paths: s.paths.filter((p) => !exclude.has(p) && !seen.has(p) && Boolean(seen.add(p))),
    }))).filter((s) => s.paths.length);
    const excluded = choice.own.filter((p) => exclude.has(p));
    const mentioned = Array.isArray(req.context) ? [...new Set(req.context.map(String))] : [];
    if (mentioned.length > MAX_INVOKE_FILES) throw new ServiceError(`Mention at most ${MAX_INVOKE_FILES} files.`);
    const references = mentioned.map((p) => invokeFile(project, p, true));
    const request = buildPrompt({ project, activity, root, files: readableInputs(files, root), note, run, language, agent, repository: projectRepository(project, root), shared, excluded, references, workspace: workspaceLabel(root),
      skills: installedSkills(project, root), agents: installedAgents(project, root),
      description: cleanPrompt(projectSummary(project, root).description).slice(0, 2000), globalSkills: linkedGlobalSkills(project),
      available: activity === 'plan' ? { skills: [...linkableSkills()].sort(), agents: listAgents(root).filter(isUsableAgent).map((a) => a.name) } : undefined, skill: skillName });
    // A run made for this request records the activity it came from (state.json activity): the app shows it under that activity.
    // A plain call is no activity: a run the conversation later starts records its own.
    const origin = activity === 'resume' || activity === 'call' ? '' : ` If this request creates a run, record the activity it came from: add --activity ${def.id} to npm run new-run (or write "activity": "${def.id}" in its state.json), with a --title saying what was asked in a few words.`;
    const prompt = (trackingId ? `${request} If this request creates a run, use the slug moki-${trackingId} when creating it, so Moki can identify it. Do not create a run solely for tracking; follow the skill's procedure and approval gates.` : request) + origin;
    return { project, dir, files, run, shared, references, prompt, tool, def };
  }

  function organizeCandidates(project: string): OrganizeCandidate[] {
    const base = projectDir(project);
    const out: OrganizeCandidate[] = [];
    for (const run of listRuns(project, root)) {
      const dir = join(base, 'runs', run.id);
      const artifacts = new Set((Array.isArray(run.artifacts) ? run.artifacts : []).map((a) => posix(String(a)).replace(/^.*?\/runs\//, 'runs/')));
      const walk = (folder: string, depth: number) => {
        if (depth > 6 || !existsSync(folder)) return;
        for (const e of readdirSync(folder, { withFileTypes: true })) {
          if (e.name.startsWith('.') || out.length >= 200) continue;
          const full = join(folder, e.name);
          const rel = posix(relative(base, full));
          if (depth === 0 && ['state.json', 'inputs', 'logs', 'handoff', 'waiting'].includes(e.name)) continue;
          if (e.isDirectory()) { walk(full, depth + 1); continue; }
          if (!e.isFile() || /\.jsonl$|^step-state\.json$/.test(e.name)) continue;
          const size = statSync(full).size;
          const preview = /\.(md|txt|json|csv|html?)$/i.test(e.name) && size < 2_000_000 ? readFileSync(full, 'utf8').replace(/\s+/g, ' ').trim().slice(0, 300) : '';
          out.push({ path: rel, size, run: run.id, title: typeof run.title === 'string' ? run.title : '', status: String(run.status ?? ''), deliverable: artifacts.has(rel), preview });
        }
      };
      walk(dir, 0);
    }
    return out;
  }

  // What the project panel's ▶ and "Use in the terminal" send (scripts/lib/core.ts, buildInvokePrompt). The path of a skill or
  // an agent comes from the project's own list (scripts/lib/project-items.ts), never from the UI. A file can come from any
  // folder of the project, or from the linked folder; hidden names and credentials stay out.
  const MAX_INVOKE_FILES = 20;
  const INVOKE_FILE_TYPES = new Set(['.md', '.txt', '.csv', '.json', '.log', '.xml', '.yaml', '.yml', '.html', '.htm', '.pdf', '.docx', '.xlsx', '.pptx']);
  const SCANNED_TYPES = new Set(['.md', '.txt', '.csv', '.json', '.log', '.xml', '.yaml', '.yml', '.html', '.htm']); // text: read for credentials; the Office files and PDFs are not
  // Code files: only for the files mentioned with @ in an activity's notes (the linked folder's code as context); always scanned.
  const CODE_FILE_TYPES = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.java', '.kt', '.py', '.cs', '.go', '.rb', '.php', '.sql', '.css', '.scss', '.sh', '.properties', '.gradle', '.toml', '.ini']);
  const SCAN_LIMIT = 2 * 1024 * 1024;
  const invokeRank = (rel: string): number => {
    const top = rel.replace(/\\/g, '/').replace(/^\.\//, '').split('/')[0];
    if (top === 'context') return 0;
    if (top === 'inbox' || top === 'notes' || top === 'runs' || top === 'temporary') return 1;
    return 2;
  };
  const invokeFile = (project: string, rel: unknown, code = false): string => {
    const file = projectPath(project, rel);
    const local = posix(relative(realpathSync(projectDir(project)), file));
    const outside = local.startsWith('..') || isAbsolute(local);
    const shown = outside ? String(rel).replace(/\\/g, '/') : local;
    if (!shown || shown.split('/').some((part) => part.startsWith('.'))) throw new ServiceError('Hidden files stay out.');
    if (!existsSync(file) || !statSync(file).isFile()) throw new ServiceError('File not found.');
    const ext = extname(file).toLowerCase();
    const isCode = code && CODE_FILE_TYPES.has(ext);
    if (!INVOKE_FILE_TYPES.has(ext) && !isCode) throw new ServiceError('This kind of file cannot be used this way.');
    if (SCANNED_TYPES.has(ext) || isCode) {
      if (statSync(file).size > SCAN_LIMIT) throw new ServiceError('File too large to check for credentials.');
      const text = readFileSync(file, 'utf8');
      const hit = (SECRET_PATTERNS as [string, RegExp][]).find(([, re]) => re.test(text));
      if (hit) throw new ServiceError(`${shown} looks like it holds a credential (${hit[0]}): it is not sent to an AI.`);
    }
    return outside ? file.split(sep).join('/') : `${workspaceLabel(root)}/projects/${project}/${local}`;
  };
  const invokePrompt = (project: unknown, raw: unknown, language: unknown): string => {
    const id = isProject(project, root) ? project : null;
    if (!id) throw new ServiceError('Unknown project.');
    const r = (raw ?? {}) as { kind?: unknown; name?: unknown; paths?: unknown };
    let target: InvokeTarget;
    if (r.kind === 'file') {
      const paths = Array.isArray(r.paths) ? [...new Set(r.paths.map(String))] : [];
      if (!paths.length || paths.length > MAX_INVOKE_FILES) throw new ServiceError(`Choose from 1 to ${MAX_INVOKE_FILES} files.`);
      target = { kind: 'file', paths: paths.sort((a, b) => invokeRank(a) - invokeRank(b) || a.localeCompare(b)).map((p) => invokeFile(id, p)) };
    } else if (r.kind === 'skill' || r.kind === 'agent') {
      const item = listProjectItems(id, root, home).find((i) => i.kind === r.kind && i.name === r.name);
      if (!item || item.missing) throw new ServiceError(`This ${r.kind} is not available in this project.`);
      target = { kind: item.kind, name: item.name, path: item.path };
    } else throw new ServiceError('Unknown kind.');
    return buildInvokePrompt({ project: id, target, language: LANGUAGES.includes(String(language)) ? String(language) : 'English',
      repository: projectRepository(id, root), workspace: workspaceLabel(root) });
  };
  // Where a skill or agent file is in the app: relative to the project, "@folder/…" in its linked folder; undefined elsewhere (not opened here).
  const appPathOf = (project: string, path: string): string | undefined => {
    const own = `${workspaceLabel(root)}/projects/${project}/`;
    if (path.startsWith(own)) return path.slice(own.length);
    const linked = projectRepository(project, root);
    const prefix = linked ? `${linked.split(sep).join('/')}/` : '';
    return prefix && path.startsWith(prefix) ? `${LINKED}/${path.slice(prefix.length)}` : undefined;
  };

  const editorWithExtension = async (tool: unknown, project: unknown, force: boolean) => {
    if (typeof tool !== 'string' || !isTool(tool) || !TOOLS[tool].mokiExtension) throw new ServiceError('This tool does not take the Moki extension.');
    if (!toolsNow()[tool]) throw new ServiceError(`${TOOLS[tool].label} is not installed on this computer.`);
    const linked = typeof project === 'string' && project ? (projectDir(project), projectRepository(project, root)) : null;
    const folder = linked && existsSync(linked) ? linked : root;
    const installed = force ? '' : await extensionVersion(tool, runCmd);
    const installing = force || installed !== appVersion();
    if (installing) {
      const vsix = await failingAsync(() => mokiVsix(root, appVersion(), tmpdir(), doFetch));
      await failingAsync(() => installExtension(tool, vsix, runCmd));
      toolsSeen = null;
    }
    // The editor may answer the install and still not take the package: what it lists is what counts.
    const version = await extensionVersion(tool, runCmd);
    if (version !== appVersion()) {
      throw new ServiceError(`${TOOLS[tool].label} did not take the Moki extension ${appVersion()} (it lists ${version || 'none'}). Close the editor and try again, or install moki-${appVersion()}.vsix from https://github.com/${MOKI_RELEASES.repo}/releases by hand (Extensions › … › Install from VSIX).`);
    }
    const opened = await runCmd(TOOLS[tool].command!, [folder], 15_000);
    if (opened === null) throw new ServiceError('Could not open the editor.');
    // Then Moki's view in that window (and the project picked): a missed link only means the person clicks the icon.
    const url = mokiExtensionUrl(tool, typeof project === 'string' ? project : '');
    if (url) await runCmd(TOOLS[tool].command!, ['--open-url', url], 15_000);
    // `installed`: installed now. A window of the editor that was already open loads it only after a reload.
    return { version, folder, installed: installing };
  };

  // The body of startOperation, so a routine can start its operation without a dialog.
  const beginOperation = (project: string, id: unknown, raw: unknown) => {
    const op = knownOperation(id);
    const agents = operationAgents();
    const check = checkOperation(op, agents);
    if (check.errors.length) throw new ServiceError(`This operation cannot start: ${check.errors.map(formatMessage).join(' ')}`);
    if (!check.order.length) throw new ServiceError('This operation has no steps.');
    const r = (raw ?? {}) as { tools?: unknown; answers?: unknown; context?: unknown; background?: unknown };
    const installed = toolsNow();
    const tools: Record<string, string> = {};
    for (const sid of check.order) {
      const tool = String((r.tools as Record<string, unknown> | undefined)?.[sid] ?? '');
      if (!(AGENT_AIS as readonly string[]).includes(tool)) throw new ServiceError('Choose an AI tool for every step.');
      if (!installed[tool as ToolKey]) throw new ServiceError(`${TOOLS[tool as ToolKey].label} is not installed on this computer.`);
      tools[sid] = tool;
    }
    const inbox = new Set(inboxFiles(projectDir(project)).map((f) => `inbox/${f.name}`));
    const wanted = new Set(check.initialInputs.map((i) => `${i.step}:${i.input}`));
    const answers: RunRequest['answers'] = (Array.isArray(r.answers) ? r.answers : []).map((a) => {
      const x = (a ?? {}) as { step?: unknown; input?: unknown; text?: unknown; files?: unknown };
      const files = Array.isArray(x.files) ? x.files.map(String) : [];
      const stray = files.filter((f) => !inbox.has(f));
      if (stray.length) throw new ServiceError(`Not in the project inbox: ${stray.join(', ')}`);
      return { step: String(x.step ?? ''), input: String(x.input ?? ''), text: cleanPrompt(String(x.text ?? '')).slice(0, 20_000), files };
    }).filter((a) => wanted.has(`${a.step}:${a.input}`));
    const context = cleanPrompt(String(r.context ?? '')).slice(0, 20_000);
    const background = cleanPrompt(String(r.background ?? '')).slice(0, 20_000);
    const withFiles = agents.map((a) => ({ ...a, file: agentFile(a), servers: serversForAgent(project, a.mcps, root).servers }));
    return failing(() => createOperationRun(projectDir(project), project, op, withFiles, check.order, { tools, answers, context, ...(background ? { background } : {}) }));
  };
  const routineHooks = (): RunHooks => ({
    agents: operationAgents(),
    callTool: (server, tool, args) => deps.callTool ? deps.callTool(server, tool, args) : callTool(server, tool, args),
    startOperation: (project, operationId, request) => beginOperation(project, operationId, request),
    driveOperation: (project, id) => {
      const dir = runDir(project, id);
      const step = advance(dir, project);
      if (step) {
        const result = service.startOperationStep(project, id, step, projectSummary(project, root).deliverableLanguage || 'English');
        if (result.terminal && deps.startTerminal) {
          const error = deps.startTerminal(result.terminal.id, project);
          if (error) { stepExited(dir, project, result.terminal.id); throw new ServiceError(error); }
        }
      }
    },
  });

  const service = {
    session: () => ({ version: appVersion(), platform: process.platform }),

    // Async (disk reads must not block the main process). Calls made while a scan runs share it, and its result is kept for
    // PROJECTS_TTL_MS: the watcher only sees the open project, so a longer cache could go stale for the others (CLI, AI tools).
    projects: (): Promise<ProjectSummary[]> => {
      if (projectsScan && (!projectsDoneAt || Date.now() - projectsDoneAt < PROJECTS_TTL_MS)) return projectsScan;
      projectsDoneAt = 0;
      const scan = listProjectsAsync(root).then((ids) => mapLimit(ids, IO_LIMIT, (id) => projectSummaryAsync(id, root)));
      projectsScan = scan;
      scan.then(() => { if (projectsScan === scan) projectsDoneAt = Date.now(); }, () => { if (projectsScan === scan) projectsScan = null; });
      return scan;
    },

    // Workspaces (start screen): choose one, create one, open a folder as one.
    // busy: something still runs there (an answer coming, a terminal open), for "running" in the workspace menus.
    workspaces: () => {
      const key = (p: string) => (process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p));
      const running = new Set([...conversations.busyDirs().map((d) => dirname(dirname(d))), ...(deps.terminalWorkspaces?.() ?? [])].map(key));
      return { list: listWorkspaces(root).map((w) => ({ ...w, busy: running.has(key(w.path)) })), active: activeWorkspace(root).id };
    },
    // Settings › Themes: the .css themes and snippets of the open workspace (<workspace>/.moki/themes, /snippets),
    // like an Obsidian vault's. Only names of .css files in those folders are read; a file is at most 512 KB.
    appearanceFiles: () => {
      const list = (kind: string) => { const dir = join(workspaceDir(root), '.moki', kind); try { return readdirSync(dir).filter((f) => APPEARANCE_FILE.test(f) && statSync(join(dir, f)).isFile()).sort((a, b) => a.localeCompare(b)); } catch { return []; } };
      return { themes: list('themes'), snippets: list('snippets') };
    },
    appearanceCss: (kind: unknown, name: unknown) => {
      if ((kind !== 'themes' && kind !== 'snippets') || typeof name !== 'string' || !APPEARANCE_FILE.test(name)) throw new ServiceError('Unknown theme file.');
      const file = join(workspaceDir(root), '.moki', kind, name);
      if (!existsSync(file)) return '';
      if (statSync(file).size > 512 * 1024) throw new ServiceError(`${name} is larger than 512 KB.`);
      return readFileSync(file, 'utf8');
    },
    openAppearanceFolder: (kind: unknown) => {
      if (kind !== 'themes' && kind !== 'snippets') throw new ServiceError('Unknown folder.');
      const dir = join(workspaceDir(root), '.moki', kind);
      mkdirSync(dir, { recursive: true });
      deps.openFolder(dir);
      return true;
    },
    selectWorkspace: (id: unknown) => useWorkspace(failing(() => setActiveWorkspace(root, String(id)))),
    // Where a new workspace goes: a folder chosen in the native dialog (its parent).
    chooseWorkspaceLocation: async () => {
      if (!deps.pickFolder) throw new ServiceError('Choosing a folder is not available here.');
      pickedWorkspace = await deps.pickFolder();
      return pickedWorkspace;
    },
    createWorkspace: (name: unknown, location?: unknown) => {
      if (location != null && location !== pickedWorkspace) throw new ServiceError('Choose the folder again.');
      const w = failing(() => createWorkspace(root, String(name ?? ''), location == null ? undefined : String(location)));
      pickedWorkspace = null;
      return useWorkspace(failing(() => setActiveWorkspace(root, w.id)));
    },
    // "In Google Drive": found by the service itself (never a path from the window), in <My Drive>/Moki/<name>.
    driveLocation: () => { const { parent, drive } = driveLocation(); return { parent, mode: drive?.mode ?? null, drive: drive?.path ?? null }; },
    createWorkspaceInDrive: (name: unknown) => {
      const { parent, drive } = driveLocation();
      if (!parent) throw new ServiceError(drive ? 'Google Drive is set to stream files: switch it to mirror files first.' : 'Google Drive for desktop was not found on this computer.');
      mkdirSync(parent, { recursive: true });
      const w = failing(() => createWorkspace(root, String(name ?? ''), parent));
      return useWorkspace(failing(() => setActiveWorkspace(root, w.id)));
    },
    openWorkspaceFolder: async () => {
      if (!deps.pickFolder) throw new ServiceError('Choosing a folder is not available here.');
      const chosen = await deps.pickFolder();
      if (!chosen) return null;
      const w = failing(() => addWorkspaceFolder(root, chosen));
      return useWorkspace(failing(() => setActiveWorkspace(root, w.id)));
    },
    renameWorkspace: (id: unknown, name: unknown) => failing(() => renameWorkspace(root, String(id), String(name ?? ''))),
    forgetWorkspace: (id: unknown) => {
      failing(() => forgetWorkspace(root, String(id)));
      if (resolve(workspaceDir(root)) !== resolve(activeWorkspace(root).path)) useWorkspace(activeWorkspace(root));
      return true;
    },

    // With a folder (from pickFolder), the new project is linked to it right away.
    createProject: (name: unknown, starter: unknown = 'qa', folder?: unknown, tags?: unknown): ProjectSummary & { backup?: string } => {
      const display = String(name ?? '').trim();
      if (!display) throw new ServiceError('Give the project a name.');
      const id = slugify(display);
      if (!id) throw new ServiceError('Use letters or numbers in the name.');
      if (!STARTERS.includes(starter as Starter)) throw new ServiceError('Unknown way to start the project.');
      if (folder != null && (!picked || folder !== picked)) throw new ServiceError('Choose the folder again.');
      const linked = folder == null ? undefined : checkFolder(String(folder));
      let created: ProjectSummary;
      projectsScan = null; // a scan in flight may miss the new project; later calls start their own
      try { created = createProject(id, display, root, starter as Starter); } catch (e) { throw new ServiceError(e instanceof Error ? e.message : String(e)); }
      const language = readPreferences(workspaceDir(root)).deliverableLanguage; // Settings › General; the project can change it
      if (language) {
        const file = join(projectDir(id), 'project.json');
        writeFileSync(file, `${JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>, deliverableLanguage: language }, null, 2)}\n`);
        created = projectSummary(id, root);
      }
      if (Array.isArray(tags) && tags.length) { setProjectTags(id, tags, root); created = projectSummary(id, root); }
      if (!linked) return created;
      picked = null;
      return linkFolder(id, linked);
    },

    // These updates change only presentation fields, never the project id or its other settings.
    setProjectName: (project: string, value: unknown) => {
      const file = join(projectDir(project), 'project.json');
      if (typeof value !== 'string' || !value.trim()) throw new ServiceError('Give the project a name.');
      const data = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      writeFileSync(file, `${JSON.stringify({ ...data, name: value.trim() }, null, 2)}\n`);
      projectsScan = null; // the list the app reloads next must show the new name, not the scan kept for PROJECTS_TTL_MS
      return projectSummary(project, root);
    },
    setProjectDescription: (project: string, value: unknown) => {
      const file = join(projectDir(project), 'project.json');
      if (typeof value !== 'string' || value.length > 2000) throw new ServiceError('Description must be text of at most 2000 characters.');
      const data = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      writeFileSync(file, `${JSON.stringify({ ...data, description: value.trim() }, null, 2)}\n`);
      projectsScan = null; // see setProjectName
      return projectSummary(project, root);
    },

    // Deletes the project folder for good (no trash), only after the word "delete" is typed. A linked folder is never touched.
    deleteProject: (project: string, confirm: unknown) => {
      if (confirm !== 'delete') throw new ServiceError('Type delete to confirm.');
      conversations.close(projectDir(project));
      deps.artifactViewer?.hide(projectDir(project));
      failing(() => rmSync(projectDir(project), { recursive: true, force: true }));
      projectsScan = null; // see createProject
      return true;
    },

    // Suspending moves the project folder to workspace/suspended/ (to save machine resources): routines, search, the
    // project list, the IDE and the AI tools stop seeing it. No file changes; resuming moves it back.
    suspendedProjects: () => listSuspended(root).map((id) => {
      let name = id;
      try { name = String((JSON.parse(readFileSync(join(suspendedDir(root), id, 'project.json'), 'utf8')) as { name?: unknown }).name || id); } catch { /* unreadable: the id */ }
      return { id, name };
    }),
    suspendProject: (project: unknown) => {
      const from = projectDir(project);
      const id = project as string;
      const busy = [
        deps.runningTerminals?.(id) ? 'a terminal' : '',
        conversations.busy(from) ? 'a chat' : '',
        runningRoutines(root, id) ? 'a routine' : '',
      ].filter(Boolean);
      if (busy.length) throw new ServiceError(`Close what is still running in this project first (${busy.join(', ')}).`);
      conversations.close(from); // idle chat processes end with the project; none may write into it once it moved
      mkdirSync(suspendedDir(root), { recursive: true });
      failing(() => renameSync(from, join(suspendedDir(root), id))); // same parent: all or nothing
      projectsScan = null;
      return true;
    },
    // Merging a project into another: what would change (the dialog's preview), then the merge itself, confirmed by
    // typing the receiving project's name. The source is suspended afterwards; it keeps its own copy of everything.
    mergePlan: (source: unknown, target: unknown): MergePlan => {
      const [from, to] = mergeSides(source, target);
      return failing(() => planMerge(from, to, join(root, 'templates', 'project-context')));
    },
    mergeProject: (source: unknown, target: unknown, confirm: unknown): MergePlan & { suspended: boolean } => {
      const [from, to] = mergeSides(source, target);
      if (typeof confirm !== 'string' || confirm.trim() !== to.name) throw new ServiceError('Type the name of the project that receives the files to confirm.');
      const busy = [from.id, to.id].flatMap((id) => [
        deps.runningTerminals?.(id) ? `a terminal of ${projectSummary(id, root).name}` : '',
        conversations.busy(projectDir(id)) ? `a chat of ${projectSummary(id, root).name}` : '',
        runningRoutines(root, id) ? `a routine of ${projectSummary(id, root).name}` : '',
      ]).filter(Boolean);
      if (busy.length) throw new ServiceError(`Close what is still running first (${busy.join(', ')}).`);
      if (existsSync(join(suspendedDir(root), from.id))) throw new ServiceError(`A suspended project "${from.id}" already exists. Resume or delete it before merging this one.`);
      projectsScan = null;
      const plan = failing(() => mergeProjects(from, to, join(root, 'templates', 'project-context'), new Date().toISOString().slice(0, 10), (keep, merged) => {
        keep(join(to.dir, 'tags.json'));
        keep(join(to.dir, 'project.json'));
        keep(join(workspaceDir(root), MCP_FILE));
        const renamed = new Map([...merged.renamed, ...merged.context].map((m) => [m.from, m.to]));
        const mine = fileTags(to.id, root);
        for (const [path, ids] of Object.entries(fileTags(from.id, root))) {
          const run = /^(runs\/[^/]+)(\/.*)$/.exec(path);
          const here = run && renamed.has(run[1]) ? renamed.get(run[1]) + run[2] : renamed.get(path) ?? path;
          if (existsSync(join(to.dir, here))) setFileTags(to.id, here, [...new Set([...(mine[here] ?? []), ...ids])], root);
        }
        setProjectTags(to.id, [...new Set([...projectSummary(to.id, root).tags, ...projectSummary(from.id, root).tags])], root);
        shareServers(from.id, to.id, root);
      }));
      conversations.close(from.dir);
      let suspended = true;
      try { mkdirSync(suspendedDir(root), { recursive: true }); renameSync(from.dir, join(suspendedDir(root), from.id)); } catch { suspended = false; } // merged: suspending is a convenience
      return { ...plan, suspended };
    },
    resumeProject: (id: unknown) => {
      if (typeof id !== 'string' || !listSuspended(root).includes(id)) throw new ServiceError('Unknown suspended project.');
      const target = join(projectsDir(root), id);
      if (existsSync(target)) throw new ServiceError(`A project "${id}" already exists. Rename or delete it before resuming this one.`);
      mkdirSync(projectsDir(root), { recursive: true });
      failing(() => renameSync(join(suspendedDir(root), id), target));
      projectsScan = null;
      setProjectTags(id, projectSummary(id, root).tags, root); // drops tags removed from the catalog while it was suspended
      return projectSummary(id, root);
    },

    // "Open a project" (start screen): the folder chosen in the native dialog. A folder already linked to a project
    // returns that project (it just opens); otherwise the folder and a suggested name, for createProject to link it.
    pickFolder: async (): Promise<FolderOffer | null> => {
      if (!deps.pickFolder) throw new ServiceError('Choosing a folder is not available here.');
      const chosen = await deps.pickFolder();
      return chosen ? offerFolder(chosen) : null;
    },
    // "Open in Moki" on a folder (system context menu, `Moki <folder>`): the same answer as pickFolder, for the folder main.ts received.
    openedFolder: (): FolderOffer | null => {
      const chosen = deps.openedFolder?.();
      return chosen ? offerFolder(chosen) : null;
    },

    // "Open in the IDE" (the linked folder in the tree): that folder in an editor Moki knows (VS Code, Cursor).
    openInEditor: async (project: string, tool: unknown, key: unknown = LINKED) => {
      if (typeof tool !== 'string' || !isTool(tool) || !TOOLS[tool].clipboard || !TOOLS[tool].command) throw new ServiceError('Choose an IDE (VS Code or Cursor).');
      const found = linkedFolders(project, root).find((f) => f.key === key && f.here);
      const folder = found?.path ?? '';
      if (!folder || !existsSync(folder)) throw new ServiceError('This project has no linked folder.');
      if (!toolsNow()[tool]) throw new ServiceError(`${TOOLS[tool].label} is not installed on this computer.`);
      await failingAsync(() => runCmd(TOOLS[tool].command!, [folder], 15_000));
      return true;
    },

    // "Open in the IDE" from a code file: VS Code or Cursor (the one asked for, else the first installed), on its
    // folder (the linked one for a file in it, else the project's) and at that line: `<ide> <folder> -g <file>:<line>`.
    openFileInIde: async (project: string, rel: unknown, line: unknown, tool?: unknown) => {
      const path = String(rel ?? '');
      const file = projectPath(project, path);
      if (!existsSync(file) || !statSync(file).isFile()) throw new ServiceError('File not found.');
      const installed = toolsNow();
      const ides = (['vscode', 'cursor'] as const).filter((k) => installed[k]);
      const chosen = typeof tool === 'string' && (ides as readonly string[]).includes(tool) ? tool as 'vscode' | 'cursor' : ides[0];
      if (!chosen) throw new ServiceError('Install VS Code or Cursor to open files in an IDE.');
      const key = linkedKey(path);
      const folder = (key && linkedFolders(project, root).find((f) => f.key === key && f.here)?.path) || projectDir(project);
      const at = Number.isSafeInteger(line) && (line as number) > 0 ? line as number : 1;
      await failingAsync(() => runCmd(TOOLS[chosen].command!, [folder, '-g', `${file}:${at}`], 15_000));
      return TOOLS[chosen].label.replace(/ \(.*\)$/, '');
    },

    // Tags share context between projects (see contextChoice in scripts/lib/core.ts).
    tags: () => listTags(root),
    saveTag: (tag: unknown) => {
      const t = (tag ?? {}) as { id?: unknown; name?: unknown; color?: unknown; description?: unknown };
      try {
        projectsScan = null;
        return saveTag({ id: t.id == null ? undefined : String(t.id), name: String(t.name ?? ''), color: t.color == null ? undefined : String(t.color), description: t.description == null ? undefined : String(t.description) }, root);
      } catch (e) { throw new ServiceError(e instanceof Error ? e.message : String(e)); }
    },
    removeTag: (id: unknown) => {
      if (!listTags(root).some((t) => t.id === id)) throw new ServiceError('Unknown tag.');
      removeTag(String(id), root);
      projectsScan = null;
      return true;
    },
    setProjectTags: (project: string, ids: unknown) => {
      projectDir(project);
      setProjectTags(project, ids, root);
      projectsScan = null;
      return projectSummary(project, root);
    },
    // The in-app AI terminal's counterpart of launchWithPlugins: indexes the code (codegraph) and returns the install notice, or ''.
    codegraphPrepare,
    // Turns the optional app plugins on or off for this project only.
    setProjectPlugins: (project: string, names: unknown) => {
      const file = join(projectDir(project), 'project.json');
      const list = Array.isArray(names) ? [...new Set(names.map(String))] : [];
      const unknown = list.filter((n) => !PROJECT_PLUGINS.includes(n));
      if (unknown.length) throw new ServiceError(`Unknown plugin: ${unknown.join(', ')}`);
      const data = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      const turningOn = list.includes('codegraph') && !(Array.isArray(data.plugins) && data.plugins.includes('codegraph'));
      if (turningOn) {
        const linked = linkedFolder(project, root);
        if (!linked) throw new ServiceError('codegraph indexes the code of the linked folder: link a folder to this project first.');
        if (linked.writeBlocked) throw new ServiceError(`project.json does not allow writing to the linked folder ${linked.path} (writeAllowed: false), where codegraph keeps its index.`);
      }
      writeFileSync(file, `${JSON.stringify({ ...data, plugins: list.sort() }, null, 2)}\n`);
      projectsScan = null;
      if (turningOn) ensureCodegraphIndex(project);
      return projectSummary(project, root);
    },
    fileTags: (project: string) => { projectDir(project); return fileTags(project, root); },
    setFileTags: (project: string, rel: unknown, ids: unknown) => {
      if (String(rel ?? '').startsWith('@')) throw new ServiceError('Tags are for the files of the project, not of its linked folder.');
      inside(projectDir(project), rel);
      try { return setFileTags(project, String(rel), ids, root); } catch (e) { throw new ServiceError(e instanceof Error ? e.message : String(e)); }
    },
    contextChoice: (project: string) => { projectDir(project); return contextChoice(project, root); },
    // The magnifier: projects and text files of the active workspace, by text and/or tags.
    search: (query: unknown, tags: unknown) => searchWorkspace(root, String(query ?? ''), Array.isArray(tags) ? tags.map(String).slice(0, 20) : []),
    searchExpanded: (query: unknown, tags: unknown, project?: unknown) => searchWorkspaceExpanded(root, String(query ?? ''), Array.isArray(tags) ? tags.map(String).slice(0, 20) : [], isProject(project, root) ? project : undefined),

    skills: () => listSkills(root),

    // Every activity, or the ones a project sees (by tags); favorites first in the app.
    activities: (project?: unknown) => {
      const id = isProject(project, root) ? project : undefined;
      const stars = favorites(root);
      return { activities: listActivities(root, id).filter(isPickable).map((a) => activityInfo(a, id, stars)), languages: LANGUAGES };
    },
    // Favorites of every kind (activities, agents, operations, templates, skills): they come first in their lists.
    favorites: () => allFavorites(root),
    setFavorite: (kind: unknown, id: unknown, on: unknown) => {
      if (!isFavoriteKind(kind)) throw new ServiceError('Unknown list.');
      return failing(() => setFavoriteOf(kind, String(id ?? ''), on === true, root));
    },
    // What an activity of the person's own can use: the ready skills, the usable agents, the workflows, the operations.
    activityTargets: () => {
      const wf = join(root, 'skills', 'qa-orchestrator', 'references', 'workflows');
      return {
        skills: listSkills(root).filter((s) => isUsable(s.name, root)).map((s) => s.name),
        agents: listAgents(root).filter(isUsableAgent).map((a) => a.name),
        workflows: existsSync(wf) ? readdirSync(wf).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)).sort() : [],
        operations: listOperations(root).map((o) => ({ id: o.id, name: o.name })),
      };
    },
    // One activity with its text, for its page in Settings.
    activity: (id: unknown) => {
      const a = getActivity(String(id ?? ''), root);
      if (!a) throw new ServiceError('Unknown activity.');
      return { ...activityInfo(a, undefined, favorites(root)), template: a.template, path: a.path ? relative(root, a.path).split(sep).join('/') : '' };
    },
    // A new activity of the person's own (id: free from the name), or a change to one of theirs.
    saveActivity: (raw: unknown) => {
      const r = (raw ?? {}) as { id?: unknown };
      const { label, text } = activityText(raw);
      const existing = typeof r.id === 'string' && r.id ? getActivity(r.id, root) : undefined;
      if (existing && existing.source !== 'library') throw new ServiceError('An activity that comes with Moki cannot be changed: duplicate it.');
      const id = existing ? existing.id : activityId(label, root);
      return failing(() => saveLibraryActivity(id, text, root));
    },
    // A copy of any builtin or library activity, as one of the person's own.
    duplicateActivity: (id: unknown) => {
      const a = getActivity(String(id ?? ''), root);
      if (!a || a.source === 'moki') throw new ServiceError('This activity cannot be duplicated.');
      const copy = { ...a, label: `${a.label} (copy)` };
      return failing(() => saveLibraryActivity(activityId(copy.label, root), activityMarkdown(copy), root));
    },
    deleteActivity: (id: unknown) => {
      const a = getActivity(String(id ?? ''), root);
      if (!a || a.source !== 'library') throw new ServiceError('Only your own activities can be deleted.');
      failing(() => removeLibraryActivity(a.id, root));
      return true;
    },
    // The workspace's markers (Settings › Markers): icon, name and meaning of each; the defaults until it is saved.
    markers: (defaults?: unknown) => ensureMarkers(workspaceDir(root), defaults),
    saveMarkers: (raw: unknown) => failing(() => saveMarkers(workspaceDir(root), raw)),
    // Settings › General: the workspace's preferences (scripts/lib/preferences.ts). The export folder is chosen in the
    // system's dialog; the UI never sends a path.
    preferences: () => readPreferences(workspaceDir(root)),
    setPreference: (key: unknown, value: unknown) => {
      if (key === 'exportFolder' && value !== '') throw new ServiceError('Choose the folder in the dialog.');
      return failing(() => setPreference(workspaceDir(root), key, value));
    },
    choosePreferenceFolder: async () => {
      if (!deps.pickFolder) throw new ServiceError('Choosing a folder is not available here.');
      const folder = await deps.pickFolder();
      return folder ? failing(() => setPreference(workspaceDir(root), 'exportFolder', folder)) : null;
    },
    // Moki's own updates (desktop/app-update.ts): the latest release, asked at most once an hour unless `now`.
    checkUpdate: async (now?: unknown): Promise<UpdateInfo> => {
      // installable: only an installed Moki can run its installer (a checkout has no runInstaller).
      const told = (info: UpdateInfo): UpdateInfo => ({ ...strip(info), installable: info.installable && Boolean(deps.runInstaller) });
      if (now !== true && lastCheck && Date.now() - lastCheck.at < UPDATE_TTL_MS && lastCheck.info.current === appVersion()) return told(lastCheck.info);
      const info = await failingAsync(() => checkUpdate(appVersion(), process.platform, doFetch));
      lastCheck = { at: Date.now(), info };
      return told(info);
    },
    // The confirmed update: the verified installer runs and Moki closes (the installer opens it again).
    installUpdate: async () => {
      if (!deps.runInstaller) throw new ServiceError('Only the installed Moki updates itself. A copy run from its source code is updated with git.');
      const info = await failingAsync(() => checkUpdate(appVersion(), process.platform, doFetch));
      if (!info.newer) throw new ServiceError(`Moki is up to date (${info.current}).`);
      if (!info.installable) throw new ServiceError(`Moki ${info.latest} cannot be installed from here. See ${info.page}.`);
      const file = await failingAsync(() => downloadInstaller(info.release, join(tmpdir(), 'moki-update'), doFetch));
      deps.runInstaller(file);
      return { version: info.latest };
    },
    // An activity pinned to (or unpinned from) one project's panel: project.json pinnedActivities. Not the workspace's star.
    setActivityPin: (project: string, id: unknown, on: unknown) => {
      const file = join(projectDir(project), 'project.json');
      const a = typeof id === 'string' && ACTIVITY_ID.test(id) ? getActivity(id, root) : undefined;
      if (!a) throw new ServiceError('Unknown activity.');
      const pinned = projectSummary(project, root).pinnedActivities.filter((x) => x !== a.id);
      if (on === true) pinned.push(a.id);
      const data = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      writeFileSync(file, `${JSON.stringify({ ...data, pinnedActivities: pinned }, null, 2)}
`);
      return pinned;
    },
    setActivityFavorite: (id: unknown, on: unknown) => {
      const a = typeof id === 'string' && ACTIVITY_ID.test(id) ? getActivity(id, root) : undefined;
      if (!a) throw new ServiceError('Unknown activity.');
      return setFavorite(a.id, on === true, root);
    },

    // fresh: the PATH read again first (the + menu, when an AI looks missing: it may have been installed since).
    integrations: async (fresh?: unknown) => {
      if (fresh === true) { await deps.fixPath?.(); toolsSeen = null; }
      const available = await toolsFound();
      return (Object.keys(TOOLS) as ToolKey[]).map((k) => ({
        id: k, label: TOOLS[k].label, hint: TOOLS[k].hint ?? '', command: TOOLS[k].command ?? '',
        kind: TOOLS[k].chat ? 'chat' : TOOLS[k].print ? 'print' : TOOLS[k].clipboard ? 'editor' : 'terminal',
        available: available[k], installable: Boolean(TOOLS[k].install),
        docs: TOOLS[k].install?.docs ?? '', download: TOOLS[k].download ?? '', mokiExtension: TOOLS[k].mokiExtension ?? '', effort: Boolean(TOOLS[k].effort),
      }));
    },

    // Settings › My AIs: the PATH read again, then where each terminal tool and editor is, its version
    // and, in the editors that take it, the Moki extension's version ('' = unknown or not installed).
    aiTools: async () => {
      await deps.fixPath?.();
      toolsSeen = null;
      const available = await toolsFound();
      const keys = (Object.keys(TOOLS) as ToolKey[]).filter((k) => TOOLS[k].command);
      return Promise.all(keys.map(async (k) => {
        const found = available[k];
        return {
          id: k, available: found, path: found ? (deps.which ?? which)(TOOLS[k].command!) ?? '' : '',
          version: found ? await toolVersion(k, runCmd) : '',
          extension: found && TOOLS[k].mokiExtension ? await extensionVersion(k, runCmd) : '',
        };
      }));
    },

    // Settings › My AIs › Copy diagnostic: where each command was looked for, for a support request. Copied and returned.
    toolDiagnostic: async () => {
      await deps.fixPath?.();
      toolsSeen = null;
      const find = deps.which ?? which;
      const commands = [...new Set([...Object.values(TOOLS).flatMap((t) => (t.command ? [t.command] : [])), 'node', 'npm'])];
      const text = pathReport(process.platform, process.env, pathRead(), commands.map((c): [string, string | null] => [c, find(c)]));
      deps.copy?.(text);
      return text;
    },

    // Installs the Moki extension of this app's version in the editor, then opens the editor on the project's
    // linked folder (or Moki's folder), where the extension finds the project.
    installMokiExtension: (tool: unknown, project?: unknown) => editorWithExtension(tool, project, true),
    openMokiInEditor: (tool: unknown, project?: unknown) => editorWithExtension(tool, project, false),

    tree: (project: string) => tree(project),
    // What a folder holds, for the folder view (FolderView.tsx): its subfolders and its files with size and date. Hidden
    // names stay out and, in the linked folder, tool folders (node_modules…), as in the tree. Deliveries has its own list.
    folderEntries: (project: string, rel: unknown): { entries: TreeNode[]; more: number } => {
      const r = String(rel ?? '').replace(/\\/g, '/').replace(/\/+$/, '');
      if (!r || r.startsWith('.') || r === 'runs' || r.startsWith('runs/')) throw new ServiceError('Folder not found.');
      const dir = projectPath(project, r);
      if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new ServiceError('Folder not found.');
      const linked = r.startsWith('@');
      const all = readdirSync(dir, { withFileTypes: true })
        .filter((e) => !e.name.startsWith('.') && !(linked && SKIP_LINKED.has(e.name)) && (e.isDirectory() || e.isFile()));
      const entries = all.slice(0, MAX_FOLDER_ENTRIES).flatMap((e): TreeNode[] => {
        const path = `${r}/${e.name}`;
        if (e.isDirectory()) return [{ name: e.name, path, type: 'dir' }];
        try { const st = statSync(join(dir, e.name)); return [{ name: e.name, path, type: 'file', size: st.size, mtime: st.mtimeMs }]; } catch { return []; }
      });
      return { entries, more: Math.max(0, all.length - MAX_FOLDER_ENTRIES) };
    },

    readFile: (project: string, rel: string) => readFile(project, rel),

    // `base`: the text the editor started from. When given, the file is written only if it still holds that text, so a
    // change made meanwhile by someone else (the AI writing the file) is never overwritten by an automatic save.
    saveDrawing: (project: string, rel: string, text: unknown) => {
      const file = projectPath(project, rel);
      if (extname(file).toLowerCase() !== '.excalidraw' || !existsSync(file) || !statSync(file).isFile()) throw new ServiceError('Choose a drawing.');
      if (typeof text !== 'string' || Buffer.byteLength(text) > DIAGRAM_SOURCE_LIMIT) throw new ServiceError('Invalid content.');
      let parsed: { type?: unknown; elements?: unknown };
      try { parsed = JSON.parse(text) as { type?: unknown; elements?: unknown }; }
      catch { throw new ServiceError('This drawing is not valid.'); }
      if (parsed?.type !== 'excalidraw' || !Array.isArray(parsed.elements)) throw new ServiceError('This drawing is not valid.');
      writeFileSync(file, text, 'utf8');
      return readFile(project, rel);
    },

    writeFile: (project: string, rel: string, text: unknown, base?: unknown) => {
      const file = projectPath(project, rel);
      if (!isEditable(file)) throw new ServiceError('Only Markdown and text files can be edited here.');
      if (!existsSync(file)) throw new ServiceError('File not found.');
      if (typeof text !== 'string' || text.length > TEXT_LIMIT) throw new ServiceError('Invalid content.');
      if (typeof base === 'string' && readFileSync(file, 'utf8') !== base) throw new ServiceError(CHANGED_OUTSIDE);
      writeTextSafely(file, text);
      return readFile(project, rel);
    },

    htmlComments: (project: string, rel: string) => {
      const file = projectPath(project, rel);
      if (!/\.html?$/i.test(file) || !existsSync(file) || !statSync(file).isFile()) throw new ServiceError('Choose an HTML page.');
      return failing(() => htmlComments(projectDir(project), rel));
    },
    addHtmlComment: (project: string, rel: string, anchor: unknown, text: unknown, color?: unknown) => {
      const file = projectPath(project, rel);
      if (!/\.html?$/i.test(file) || !existsSync(file) || !statSync(file).isFile()) throw new ServiceError('Choose an HTML page.');
      if (!isHtmlAnchor(anchor) || typeof text !== 'string') throw new ServiceError('Select a passage and write a comment.');
      if (color !== undefined && !isHtmlColor(color)) throw new ServiceError('Invalid comment color.');
      return failing(() => addHtmlComment(projectDir(project), rel, anchor, text, userInfo().username, color));
    },
    changeHtmlComment: (project: string, rel: string, change: unknown) => {
      const file = projectPath(project, rel);
      if (!/\.html?$/i.test(file) || !existsSync(file) || !statSync(file).isFile()) throw new ServiceError('Choose an HTML page.');
      if (!isHtmlCommentChange(change)) throw new ServiceError('Invalid HTML comments.');
      return failing(() => changeHtmlComment(projectDir(project), rel, change, userInfo().username));
    },
    removeHtmlComment: (project: string, rel: string, id: string) => {
      const file = projectPath(project, rel);
      if (!/\.html?$/i.test(file) || !existsSync(file) || !statSync(file).isFile()) throw new ServiceError('Choose an HTML page.');
      return failing(() => removeHtmlComment(projectDir(project), rel, id));
    },

    // Comments and markers on lines of a source file, kept in the project's comment store: the code never changes.
    codeComments: (project: string, rel: string) => { codeTarget(project, rel); return failing(() => codeComments(projectDir(project), rel)); },
    addCodeComment: (project: string, rel: string, anchor: unknown, text: unknown, color?: unknown) => {
      codeTarget(project, rel);
      if (!isCodeAnchor(anchor) || typeof text !== 'string') throw new ServiceError('Select lines and write a comment.');
      if (color !== undefined && !isHtmlColor(color)) throw new ServiceError('Invalid comment color.');
      return failing(() => addCodeComment(projectDir(project), rel, anchor, text, userInfo().username, color));
    },
    changeCodeComment: (project: string, rel: string, change: unknown) => {
      codeTarget(project, rel);
      if (!isCodeCommentChange(change)) throw new ServiceError('Invalid code comment.');
      return failing(() => changeCodeComment(projectDir(project), rel, change, userInfo().username));
    },
    removeCodeComment: (project: string, rel: string, id: string) => { codeTarget(project, rel); return failing(() => removeCodeComment(projectDir(project), rel, String(id))); },
    // Project notes tied to lines of a source file ("Create a note from here"); the note itself is in notes/.
    codeNotes: (project: string, rel: string) => { codeTarget(project, rel); return failing(() => codeNotes(projectDir(project), rel)); },
    addCodeNote: (project: string, rel: string, anchor: unknown, note: unknown) => {
      codeTarget(project, rel);
      if (!isCodeAnchor(anchor) || typeof note !== 'string' || !existsSync(projectPath(project, note))) throw new ServiceError('Select lines and choose a note of this project.');
      return failing(() => addCodeNote(projectDir(project), rel, anchor, note));
    },
    removeCodeNote: (project: string, rel: string, id: string) => { codeTarget(project, rel); return failing(() => removeCodeNote(projectDir(project), rel, String(id))); },

    diagramSettings: (project: string) => failing(() => readDiagramSettings(projectDir(project))),
    saveDiagramSettings: (project: string, raw: unknown) => failing(() => writeDiagramSettings(projectDir(project), raw)),
    renderDiagram: async (project: string, rel: string) => {
      const target = diagramTarget(project, rel), settings = failing(() => readDiagramSettings(projectDir(project)));
      if (diagramJobs >= 2) throw new ServiceError('Two diagrams are already rendering. Try again shortly.');
      diagramJobs++;
      try { return await failingAsync(() => renderDiagramSource(target.diagram, readFileSync(target.file, 'utf8'), settings, doFetch)); }
      finally { diagramJobs--; }
    },
    diagramComments: (project: string, rel: string) => {
      const target = diagramTarget(project, rel);
      return failing(() => diagramComments(projectDir(project), target.path));
    },
    addDiagramComment: (project: string, rel: string, anchor: unknown, text: unknown, color?: unknown) => {
      const target = diagramTarget(project, rel);
      if (!isDiagramAnchor(anchor) || typeof text !== 'string') throw new ServiceError('Select a diagram region and write a comment.');
      if (anchor.sourceHash !== diagramHash(readFileSync(target.file, 'utf8'))) throw new ServiceError(CHANGED_OUTSIDE);
      if (color !== undefined && !isHtmlColor(color)) throw new ServiceError('Invalid comment color.');
      return failing(() => addDiagramComment(projectDir(project), target.path, anchor, text, userInfo().username, color));
    },
    changeDiagramComment: (project: string, rel: string, change: unknown) => {
      const target = diagramTarget(project, rel);
      if (!isDiagramCommentChange(change)) throw new ServiceError('Invalid diagram comment.');
      return failing(() => changeDiagramComment(projectDir(project), target.path, change, userInfo().username));
    },
    removeDiagramComment: (project: string, rel: string, id: unknown) => {
      const target = diagramTarget(project, rel);
      if (typeof id !== 'string' || !id || id.length > 100) throw new ServiceError('Invalid diagram comment.');
      return failing(() => removeDiagramComment(projectDir(project), target.path, id));
    },
    diagramView: (project: string, rel: string) => {
      const target = diagramTarget(project, rel);
      return failing(() => readDiagramView(projectDir(project), target.path));
    },
    saveDiagramView: (project: string, rel: string, view: unknown) => {
      const target = diagramTarget(project, rel);
      if (!isDiagramViewState(view)) throw new ServiceError('Invalid diagram view.');
      if (view.sourceHash !== diagramHash(readFileSync(target.file, 'utf8'))) throw new ServiceError(CHANGED_OUTSIDE);
      return failing(() => saveDiagramView(projectDir(project), target.path, view));
    },
    exportDiagram: async (project: string, rel: string, format: unknown, data: unknown) => {
      const target = diagramTarget(project, rel);
      if (format !== 'svg' && format !== 'png') throw new ServiceError('Choose SVG or PNG.');
      const bytes = failing(() => format === 'svg' ? verifySvgExport(data) : verifyPngExport(data));
      if (!deps.saveFile) throw new ServiceError('Choosing a file is not available here.');
      const destination = await deps.saveFile(exportName(basename(target.path, extname(target.path))), format, 'Export the diagram');
      if (!destination) return { saved: false };
      // Export is a copy. A native dialog choosing the source still cannot replace its text with image bytes.
      if (sameFile(target.file, destination)) throw new ServiceError('Choose a different file for the exported diagram.');
      // Replace the selected entry atomically: a symlink swapped in while the dialog was open is never followed by a write.
      const temporary = join(dirname(destination), `.moki-diagram-export-${randomBytes(12).toString('hex')}.tmp`);
      failing(() => {
        try { writeFileSync(temporary, bytes, { flag: 'wx' }); renameSync(temporary, destination); }
        finally { if (existsSync(temporary)) rmSync(temporary); }
      });
      return { saved: true };
    },
    // A copy of any project file, byte for byte, to a place the user picks in the save dialog (the UI never sends
    // the destination). A Markdown file carries its comments inside it, so the copy imported into another Moki keeps them.
    exportFile: async (project: string, rel: unknown) => {
      const file = projectPath(project, rel);
      if (!existsSync(file) || !statSync(file).isFile()) throw new ServiceError('File not found.');
      if (!deps.saveFile) throw new ServiceError('Choosing a file is not available here.');
      const extension = extname(file);
      const destination = await deps.saveFile(exportName(basename(file, extension)), extension.slice(1), 'Export a copy');
      if (!destination) return null;
      if (sameFile(file, destination)) throw new ServiceError('Choose a different place for the copy.');
      const temporary = join(dirname(destination), `.moki-export-${randomBytes(12).toString('hex')}.tmp`);
      failing(() => {
        try { copyFileSync(file, temporary); renameSync(temporary, destination); }
        finally { if (existsSync(temporary)) rmSync(temporary); }
      });
      return destination;
    },
    // A picture of the project put on the clipboard as an image (the large view's Copy), to paste into a document,
    // a note or another program. PNG and JPEG: what the system clipboard takes as a picture.
    copyImageFile: (project: string, rel: unknown) => {
      const file = projectPath(project, String(rel ?? ''));
      const type = ({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' } as Record<string, string>)[extname(file).toLowerCase()];
      if (!type) throw new ServiceError('Only PNG and JPEG pictures can be copied.');
      const stat = statSync(file, { throwIfNoEntry: false });
      if (!stat?.isFile() || stat.size > IMAGE_LIMIT) throw new ServiceError('This picture is not available any more.');
      if (!deps.copyImage) throw new ServiceError('Copying an image is not available here.');
      const data = `data:${type};base64,${readFileSync(file).toString('base64')}`;
      failing(() => deps.copyImage!(data));
      return true;
    },
    copyDiagramImage: (project: string, rel: string, data: unknown) => {
      diagramTarget(project, rel);
      failing(() => verifyPngExport(data));
      if (!deps.copyImage) throw new ServiceError('Copying an image is not available here.');
      failing(() => deps.copyImage!(data as string));
      return true;
    },

    convertOffice: async (project: string, rel: string) => {
      const file = projectPath(project, rel), extension = extname(file).toLowerCase();
      if (!['.doc', '.xls'].includes(extension) || !existsSync(file) || !statSync(file).isFile() || statSync(file).size > OFFICE_LIMIT) throw new ServiceError('Choose a legacy Word document or spreadsheet of up to 30 MB.');
      const target = `${rel.slice(0, -extension.length)}${extension}x`;
      const destination = projectPath(project, target);
      // A second open uses the copy already made. The original file is never replaced.
      if (existsSync(destination)) return { path: target, created: false };
      try { await convertLegacy(file, destination, deps.convertOffice); }
      catch (error) { if (existsSync(destination)) return { path: target, created: false }; throw error; }
      return { path: target, created: true };
    },

    // Native Office changes are version checked and written atomically; no other package part is rebuilt.
    editOffice: async (project: string, rel: string, version: unknown, raw: unknown) => {
      const file = projectPath(project, rel), extension = extname(file).toLowerCase();
      if (!['.docx', '.xlsx'].includes(extension) || !existsSync(file) || !statSync(file).isFile() || statSync(file).size > OFFICE_LIMIT) throw new ServiceError('Choose a Word document or spreadsheet of up to 30 MB.');
      if (typeof version !== 'string' || !/^[a-f0-9]{64}$/.test(version) || !raw || typeof raw !== 'object') throw new ServiceError('Invalid Office edit.');
      const before = readFileSync(file);
      const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
      if (hash(before) !== version) throw new ServiceError(CHANGED_OUTSIDE);
      const input = raw as Record<string, unknown>;
      const change = { ...input, ...(input.op === 'comment' || input.op === 'reply' ? { author: userInfo().username } : {}) } as WordChange | SheetChange;
      const result = failing(() => extension === '.docx' ? changeWord(before, change as WordChange) : changeSheet(before, change as SheetChange));
      if (hash(readFileSync(file)) !== version) throw new ServiceError(CHANGED_OUTSIDE);
      const temporary = join(dirname(file), '.moki-office-' + randomBytes(8).toString('hex') + '.tmp');
      try { writeFileSync(temporary, result, { flag: 'wx' }); renameSync(temporary, file); }
      finally { if (existsSync(temporary)) rmSync(temporary); }
      return readFile(project, rel);
    },

    // A presentation's speaker notes and comments (the slides themselves are drawn by the app from the file's URL).
    // `version` is the file's hash: a change made against another version is refused, as for Word and Excel.
    slideNotes: (project: string, rel: string): DeckNotes & { version: string } => {
      const file = slideFile(project, rel), bytes = readFileSync(file);
      return { ...failing(() => deckNotes(bytes)), version: createHash('sha256').update(bytes).digest('hex') };
    },
    editSlides: (project: string, rel: string, version: unknown, raw: unknown): DeckNotes & { version: string } => {
      const file = slideFile(project, rel);
      if (typeof version !== 'string' || !/^[a-f0-9]{64}$/.test(version) || !raw || typeof raw !== 'object') throw new ServiceError('Invalid presentation change.');
      const input = raw as Record<string, unknown>;
      const change = { ...input, ...(input.op === 'comment' || input.op === 'reply' ? { author: userInfo().username } : {}) };
      if (!isSlideChange(change)) throw new ServiceError('Invalid presentation change.');
      const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
      const before = readFileSync(file);
      if (hash(before) !== version) throw new ServiceError(CHANGED_OUTSIDE);
      const result = failing(() => changeSlides(before, change as SlideChange));
      if (hash(readFileSync(file)) !== version) throw new ServiceError(CHANGED_OUTSIDE);
      const temporary = join(dirname(file), '.moki-slides-' + randomBytes(8).toString('hex') + '.tmp');
      try { writeFileSync(temporary, result, { flag: 'wx' }); renameSync(temporary, file); }
      catch (error) { throw (error as NodeJS.ErrnoException).code === 'EBUSY' || (error as NodeJS.ErrnoException).code === 'EPERM' ? new ServiceError('The presentation is open in another program: close it there to save.') : error; }
      finally { if (existsSync(temporary)) rmSync(temporary); }
      return { ...failing(() => deckNotes(result)), version: hash(result) };
    },

    // Preview of unsaved Markdown (the note popup, a .md tab with edits); same renderer as readFile.
    // With the project and the file's path, its relative images are embedded as in readFile.
    renderMarkdown: (text: unknown, project?: unknown, path?: unknown) => markdownToHtml(typeof text === 'string' ? text.slice(0, TEXT_LIMIT) : '',
      { image: typeof project === 'string' && typeof path === 'string' ? imageLinker(project, path) : null, comments: true }),
    // Who comments on a file (the computer's user name).
    userName: () => userInfo().username,

    // Templates (Settings › Templates): the document styles of the workspace, each applying to the projects its tags reach.
    // For each one: the projects it applies to, and the ones that use it (as their default, or by the automatic choice).
    templates: () => {
      const projects = listProjects(root);
      const used = Object.fromEntries(projects.map((p) => [p, templateFor(p, root)?.id ?? '']));
      return listTemplates(root).map((t) => ({
        ...t,
        appliesTo: projects.filter((p) => reaches(t.tags, p, root)),
        usedBy: projects.filter((p) => used[p] === t.id),
        defaultOf: projects.filter((p) => (JSON.parse(readFileSync(join(projectDir(p), 'project.json'), 'utf8')) as { template?: unknown }).template === t.id),
      }));
    },
    saveTemplate: (raw: unknown) => {
      if (JSON.stringify(raw ?? null).length > 1_000_000) throw new ServiceError('Invalid template.');
      return failing(() => saveTemplate(raw, root));
    },
    removeTemplate: (id: unknown) => { failing(() => removeTemplate(String(id ?? ''), root)); return true; },
    // A base file the AI follows in structure and formatting. Old .doc/.xls files become .docx/.xlsx first.
    uploadTemplateModel: async (raw: unknown, fileName: unknown, data: unknown) => {
      const name = String(fileName ?? '').split(/[\\/]/).pop() ?? '';
      const bytes = data instanceof Uint8Array ? data : data instanceof ArrayBuffer ? new Uint8Array(data) : null;
      if (!bytes || !bytes.length) throw new ServiceError('The file is empty.');
      if (bytes.length > OFFICE_LIMIT) throw new ServiceError('The file is larger than 30 MB.');
      const legacy = /\.(doc|xls)$/i.exec(name);
      if (!legacy) return failing(() => saveTemplateModel(raw, name, Buffer.from(bytes), root));
      const tmp = mkdtempSync(join(tmpdir(), 'moki-template-'));
      try {
        const input = join(tmp, `model.${legacy[1].toLowerCase()}`), output = `${input}x`;
        writeFileSync(input, bytes);
        await convertLegacy(input, output, deps.convertOffice);
        return failing(() => saveTemplateModel(raw, `${name}x`, readFileSync(output), root));
      } finally { rmSync(tmp, { recursive: true, force: true }); }
    },
    openTemplateModel: (id: unknown) => { deps.openPath(failing(() => templateModelPath(String(id ?? ''), root))); return true; },
    // The template a project uses when more than one applies (null: the automatic choice).
    setProjectTemplate: (project: string, id: unknown) => {
      projectDir(project);
      failing(() => setProjectTemplate(project, id ? String(id) : null, root));
      return true;
    },

    // A new note: notes/<title slug>.md, numbered when the name is taken. Returns its path.
    createNote: (project: string, title: unknown, text: unknown) => {
      const slug = slugify(String(title ?? ''));
      if (!slug) throw new ServiceError('Give the note a title with letters or numbers.');
      if (typeof text !== 'string' || text.length > TEXT_LIMIT) throw new ServiceError('Invalid content.');
      const dir = projectDir(project);
      mkdirSync(inside(dir, 'notes'), { recursive: true });
      let rel = `notes/${slug}.md`;
      for (let i = 2; existsSync(inside(dir, rel)); i++) rel = `notes/${slug}-${i}.md`;
      writeFileSync(inside(dir, rel), text, 'utf8');
      return rel;
    },

    noteTitles: (project: string) => failing(() => noteTitles(projectDir(project))),
    setNoteTitle: (project: string, path: unknown, title: unknown) => {
      if (typeof path !== 'string' || !/^notes\/[^/\\]+\.md$/.test(path)) throw new ServiceError('Note not found.');
      if (typeof title !== 'string' || title.trim().length > 120 || /[\x00-\x1f]/.test(title)) throw new ServiceError('Invalid note title.');
      const dir = projectDir(project);
      const file = inside(dir, path);
      if (!existsSync(file) || !statSync(file).isFile()) throw new ServiceError('Note not found.');
      failing(() => setNoteTitle(dir, path, title.trim()));
      return true;
    },

    // Do not overwrite a newer version saved by another open note editor.
    writeNoteIfUnchanged: (project: string, path: unknown, text: unknown, expected: unknown) => {
      if (typeof path !== 'string' || !/^notes\/[^/\\]+\.md$/.test(path)) throw new ServiceError('Note not found.');
      if (typeof text !== 'string' || text.length > TEXT_LIMIT || typeof expected !== 'string' || expected.length > TEXT_LIMIT) throw new ServiceError('Invalid content.');
      const file = inside(projectDir(project), path);
      if (!existsSync(file) || !statSync(file).isFile()) throw new ServiceError('Note not found.');
      if (readFileSync(file, 'utf8') !== expected) return false;
      writeTextSafely(file, text);
      return true;
    },

    // A note saved as a file of the user's choice, outside the workspace: only here, through the save dialog
    // (the UI never sends the destination). pdf: scripts/pdf.mjs in a child process (Edge/Chrome/Chromium
    // prints it) in a temporary folder, so no .html lands next to the file. Returns the path, or null when cancelled.
    exportNote: async (project: string, path: unknown, format: unknown) => {
      const rel = String(path ?? '');
      if (!/^notes\/[^/]+\.md$/.test(rel)) throw new ServiceError('Only notes can be exported here.');
      if (format !== 'pdf' && format !== 'md' && format !== 'txt') throw new ServiceError('Choose PDF, Markdown or text.');
      const dir = projectDir(project);
      const file = inside(dir, rel);
      if (!existsSync(file)) throw new ServiceError('This note no longer exists.');
      if (!deps.saveFile) throw new ServiceError('Choosing a file is not available here.');
      const chosen = await deps.saveFile(exportName(basename(rel, '.md')), format);
      if (!chosen) return null;
      const out = chosen.toLowerCase().endsWith(`.${format}`) ? chosen : `${chosen}.${format}`;
      const text = readFileSync(file, 'utf8');
      if (format === 'md') writeFileSync(out, text, 'utf8');
      // Images are files beside the note (images/) or, in older notes, data: URLs inside it; a text file keeps only their description.
      else if (format === 'txt') writeFileSync(out, text.replace(/!\[([^\]]*)\]\((?:data:[^)]*|[^)\s:]+\.(?:png|jpe?g|gif|webp|bmp)(?:\s+"[^"]*")?)\)/gi, (_, alt: string) => `[${alt || 'image'}]`), 'utf8');
      else {
        const tmp = mkdtempSync(join(tmpdir(), 'moki-note-'));
        try {
          // The PDF is drawn from a copy in a temporary folder: the note's own pictures go into it (ponytail: up to
          // EXPORT_IMAGES in all; a larger export would pass the note's folder to scripts/pdf.mjs instead).
          const image = imageResolver(project, rel, EXPORT_IMAGES);
          writeFileSync(join(tmp, 'note.md'), text.replace(/!\[([^\]]*)\]\(([^)\s:]+)((?:\s+"[^"]*")?)\)/g, (whole, alt: string, src: string, title: string) => {
            const uri = image(src);
            return uri ? `![${alt}](${uri}${title})` : whole;
          }), 'utf8');
          const style = templateFor(project, root)?.style;
          if (style) writeFileSync(join(tmp, 'style.json'), JSON.stringify(style), 'utf8');
          const args = [join(root, 'scripts', 'pdf.mjs'), join(tmp, 'note.md'), join(tmp, 'note.pdf'), ...(style ? ['--style', join(tmp, 'style.json')] : [])];
          try {
            await promisify(execFile)(process.execPath, args, { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 150000 });
          } catch (e) {
            if ((e as { code?: unknown }).code === 2) throw new ServiceError('No Edge, Chrome or Chromium found to create the PDF. Install one, or export as Markdown or text.');
            throw new ServiceError('Could not create the PDF.');
          }
          cpSync(join(tmp, 'note.pdf'), out);
        } finally {
          rmSync(tmp, { recursive: true, force: true });
        }
      }
      return out;
    },

    // A project note moved to another project (its menu): the file goes to that project's notes/, numbered when the
    // name is taken there, with its title and tags. Its ties to PDF pages and lines of code stay behind and are let go,
    // and its links to this project's files no longer open: the plan counts both for the confirmation.
    moveNotePlan: (project: string, path: unknown, target: unknown) => {
      const m = noteMove(project, path, target);
      return { pdf: failing(() => forgetPdfNote(m.dir, m.rel, false)), code: failing(() => forgetCodeNote(m.dir, m.rel, false)), links: m.links };
    },
    moveNote: async (project: string, path: unknown, target: unknown): Promise<string> => {
      const m = noteMove(project, path, target);
      const stem = m.rel.slice('notes/'.length, -'.md'.length);
      let dest = m.rel;
      for (let i = 2; existsSync(join(m.to, dest)); i++) dest = `notes/${stem}-${i}.md`;
      const destFile = inside(m.to, dest);
      const title = failing(() => noteTitles(m.dir)).find((item) => item.path === m.rel)?.title || (dest === m.rel ? '' : stem.replace(/-/g, ' '));
      const tags = fileTags(project, root)[m.rel] ?? [];
      mkdirSync(join(m.to, 'notes'), { recursive: true });
      const body = readFileSync(m.file, 'utf8');
      writeFileSync(destFile, body, { flag: 'wx' });
      // Its pictures (files under notes/, such as notes/images/…) go with it; the originals stay, another note may show them too.
      for (const [, src] of body.matchAll(/!\[[^\]]*\]\(([^)\s:]+\.(?:png|jpe?g|gif|webp|bmp))(?:\s+"[^"]*")?\)/gi)) {
        try {
          const rel = posix(join('notes', decodeURIComponent(src)));
          if (!rel.startsWith('notes/')) continue;
          const from = inside(m.dir, rel), to = inside(m.to, rel);
          if (!existsSync(to) && statSync(from).isFile()) { mkdirSync(dirname(to), { recursive: true }); copyFileSync(from, to); }
        } catch { /* a picture that is gone stays gone */ }
      }
      try {
        if (title) setNoteTitle(m.to, dest, title);
        if (tags.length) setFileTags(m.target, dest, tags, root);
        await trash(m.file);
      } catch (e) {
        rmSync(destFile, { force: true });
        try { setNoteTitle(m.to, dest, ''); setFileTags(m.target, dest, [], root); } catch { /* best effort: the copy is gone */ }
        throw new ServiceError(e instanceof Error ? e.message : String(e));
      }
      failing(() => {
        setNoteTitle(m.dir, m.rel, '');
        if (tags.length) setFileTags(project, m.rel, [], root);
        forgetPdfNote(m.dir, m.rel);
        forgetCodeNote(m.dir, m.rel);
      });
      return dest;
    },
    // A project note, deleted from the start screen: only files under notes/, moved to the trash.
    deleteNote: async (project: string, path: unknown) => {
      const rel = String(path ?? '');
      if (!/^notes\/.+\.md$/.test(rel)) throw new ServiceError('Only notes can be deleted here.');
      const file = inside(projectDir(project), rel);
      if (!existsSync(file)) throw new ServiceError('This note no longer exists.');
      await trash(file);
      return true;
    },

    // ---------------------------------------------------------- multi-agent operations

    // The agents an operation can use: usable library agents and the agents installed for every project.
    operationAgents: (): OperationAgent[] => operationAgents(),
    // language: the app's, for the example operation created the first time (see seedExample).
    operations: (language?: unknown) => {
      failing(() => seedExample(root, String(language ?? 'en')));
      return listOperations(root).map((op) => ({ ...op, check: checkOperation(op, operationAgents()) }));
    },
    operation: (id: unknown) => {
      const op = listOperations(root).find((o) => o.id === id);
      if (!op) throw new ServiceError('Unknown operation.');
      return { ...op, check: checkOperation(op, operationAgents()) };
    },
    checkOperation: (raw: unknown) => checkOperation(cleanOperation(raw), operationAgents()),
    // A new arrow: which output of the first agent answers each input of the next one (by shared words).
    suggestLink: (from: unknown, to: unknown) => {
      const agents = operationAgents();
      const a = agents.find((x) => x.key === from);
      const b = agents.find((x) => x.key === to);
      if (!a || !b) return {};
      return Object.fromEntries(b.inputs.map((input) => [input, suggestOutput(input, a.outputs)]).filter(([, o]) => o));
    },
    // A new operation (no id) is named after its title; an existing one keeps its id when renamed.
    saveOperation: (raw: unknown) => {
      const op = cleanOperation(raw);
      const all = listOperations(root);
      if (op.id) {
        if (!all.some((o) => o.id === op.id)) throw new ServiceError('Unknown operation.');
      } else {
        const base = slugify(op.name) || 'operation';
        op.id = base;
        for (let i = 2; all.some((o) => o.id === op.id); i++) op.id = `${base}-${i}`;
      }
      if (all.some((o) => o.id !== op.id && o.name.toLowerCase() === op.name.toLowerCase())) throw new ServiceError(`There is already an operation named "${op.name}".`);
      const check = checkOperation(op, operationAgents());
      if (check.errors.length) throw new ServiceError(`Not saved: ${check.errors.map(formatMessage).join(' ')}`);
      failing(() => writeOperation(op, root));
      return { ...op, check };
    },
    // ---- in a project: linked in project.json ("operations"), started from the side panel, run step by step

    projectOperations: (project: string) => {
      const linked = linkedOperations(project);
      const all = listOperations(root);
      return linked.flatMap((id) => all.filter((o) => o.id === id)).map((op) => ({ ...op, check: checkOperation(op, operationAgents()) }));
    },
    setProjectOperations: (project: string, ids: unknown) => {
      const file = join(projectDir(project), 'project.json');
      const known = new Set(listOperations(root).map((o) => o.id));
      const list = Array.isArray(ids) ? [...new Set(ids.map(String))].filter((id) => known.has(id)) : [];
      const data = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      writeFileSync(file, `${JSON.stringify({ ...data, operations: list }, null, 2)}\n`, 'utf8');
      return list;
    },
    // What the start screen needs: the steps in order with their agent, default AI and MCP servers, and the MCP servers each AI tool has.
    operationPlan: (project: string, id: unknown) => {
      const op = knownOperation(id);
      const agents = operationAgents();
      const check = checkOperation(op, agents);
      const steps = check.order.map((sid) => {
        const step = op.steps.find((x) => x.id === sid);
        const agent = agents.find((a) => a.key === step?.agent);
        const link = op.links.find((l) => l.to === sid);
        return { id: sid, agent: agent?.name ?? '', role: step ? stepRole(op, step) : '', description: agent?.description ?? '', ai: agent?.ai ?? '', mcps: agent?.mcps ?? [], gate: link?.gate ?? '', outputs: agent?.outputs ?? [] };
      });
      return { operation: { ...op, check }, steps, mcpsByTool: mcpsByTool(project), inbox: inboxFiles(projectDir(project)).map((f) => f.name) };
    },
    startOperation: (project: string, id: unknown, raw: unknown) => beginOperation(project, id, raw),
    operationRuns: (project: string) => listRuns(project, root).filter(isOperationRun).map((run) => run),
    // The files one step delivered (outputs/<slot>), for the run screen to show them in place.
    // source: what regenerates the step's deliverables (source/<step>/), instead of the deliverables themselves.
    operationOutputs: (project: string, runId: unknown, slot: unknown, source?: unknown) => {
      const dir = runDir(project, runId);
      if (typeof slot !== 'string' || !/^[\w.-]+$/.test(slot)) throw new ServiceError('Unknown step.');
      const base = join(dir, source === true ? 'source' : 'outputs', slot);
      const rel = posix(relative(projectDir(project), base));
      const files: { path: string; name: string; size: number }[] = [];
      const walk = (d: string, prefix: string): void => {
        if (!existsSync(d)) return;
        for (const e of readdirSync(d, { withFileTypes: true })) {
          if (files.length >= 200 || e.name.startsWith('.')) continue;
          const name = prefix ? `${prefix}/${e.name}` : e.name;
          if (e.isDirectory()) walk(join(d, e.name), name);
          else if (e.isFile()) files.push({ path: `${rel}/${name}`, name, size: statSync(join(d, e.name)).size });
        }
      };
      walk(base, '');
      return files;
    },

    operationRun: (project: string, runId: unknown) => {
      const dir = runDir(project, runId);
      const run = readRun(dir);
      return { ...run, canRedo: canRedo(run), events: runEvents(dir), chat: runChat(dir), files: deliveredFiles(dir, run),
        visits: run.visits.map((v) => ({
          ...v, handoff: existsSync(join(dir, 'handoff', `${v.slot}.md`)), missing: v.status === 'running' ? missingOutputs(dir, run, v) : [],
          live: v.status === 'running' && liveTerminal(v.terminal), // its terminal is open in this session: it can be shown and answered there
          ...(v.status === 'running' ? { activityAt: stepActivity(dir, v.slot, v.terminal) } : {}),
        })) };
    },
    // Moves every open operation of the project on, with no window needed: a step whose files are there is done (its
    // terminal closes a few seconds later), and the next step starts in a terminal of its own, out of sight (a click on
    // its card shows it). The app calls it when files change; the main process every few seconds for each project
    // with a step running, in whatever workspace it started (workspace). Returns the steps it started.
    driveOperations: (project: string, language?: unknown, workspace?: string) => inWorkspace(workspace, () => {
      projectDir(project);
      if (LANGUAGES.includes(String(language))) driveLanguage = String(language);
      const started: { run: string; step: string }[] = [];
      for (const r of listRuns(project, root).filter((x) => isOperationRun(x) && !['completed', 'cancelled'].includes(x.status))) {
        const dir = runDir(project, r.id);
        const step = failing(() => advance(dir, project));
        for (const v of readRun(dir).visits) {
          if (v.status === 'done' && v.terminal && liveTerminal(v.terminal) && Date.now() - Date.parse(v.finishedAt ?? '') > STEP_CLOSE_MS) deps.killTerminal?.(v.terminal);
        }
        if (!step || !deps.startTerminal) continue;
        const result = service.startOperationStep(project, r.id, step, driveLanguage);
        if (!result.terminal) continue;
        const error = deps.startTerminal(result.terminal.id, project);
        if (error) { stepExited(dir, project, result.terminal.id); continue; }
        started.push({ run: r.id, step });
      }
      return started;
    }),
    // The notices the project's runs give since the last look (desktop/notify.ts); the main process asks every few
    // seconds for each project with a terminal running. The first look only records.
    runNotices: (project: string, workspace?: string): Notice[] => {
      const here = !workspace || resolve(workspace) === resolve(workspaceDir(root));
      return inWorkspace(workspace, () => {
      const key = `${resolve(workspaceDir(root))}\0${project}`;
      const { changes, seen } = runChanges(runsSeen.get(key), listRuns(project, root));
      runsSeen.set(key, seen);
      if (!changes.length) return [];
      const summary = projectSummary(project, root);
      const prefs = readPreferences(workspaceDir(root));
      return changes.flatMap((c): Notice[] => {
        const sound = noticeSound(c.kind, prefs, summary.notify);
        return sound ? [{ kind: c.kind, sound, project, projectName: summary.name, here, state: c.state, label: c.label, detail: '', run: c.run }] : [];
      });
      });
    },
    // Kept for the IDE companion: the steps to start now (it starts them in its own terminals).
    advanceOperations: (project: string) => {
      projectDir(project);
      return listRuns(project, root).filter((r) => isOperationRun(r) && !['completed', 'cancelled'].includes(r.status)).flatMap((r) => {
        const step = failing(() => advance(runDir(project, r.id), project));
        return step ? [{ run: r.id, step }] : [];
      });
    },
    // The failed step (or one whose terminal is gone) taken as done with what it delivered, ending as `outcome`.
    acceptOperationStep: (project: string, runId: unknown, outcome?: unknown) => {
      const { run, terminal } = failing(() => accept(runDir(project, runId), project, String(outcome ?? '')));
      if (terminal) deps.killTerminal?.(terminal);
      return run;
    },
    // The user ends the operation, naming its final deliverable (runs/<id>/outputs/<slot>/<file>, or '').
    finishOperation: (project: string, runId: unknown, final?: unknown) => {
      const finalPath = String(final ?? '');
      const { run, terminal } = failing(() => finish(runDir(project, runId), project, finalPath ? `workspace/projects/${project}/${finalPath}` : ''));
      if (terminal) deps.killTerminal?.(terminal);
      return run;
    },
    // slot: the visit to start ("s2", or "s2-2" when a loop brought the step back).
    startOperationStep: (project: string, runId: unknown, slot: unknown, language: unknown) => {
      const dir = runDir(project, runId);
      const run = readRun(dir);
      const v = run.visits[run.visits.length - 1];
      if (!v || v.slot !== slot || v.status !== 'ready' || run.paused || run.decision || run.status === 'cancelled') throw new ServiceError('This step cannot start now.');
      const lang = LANGUAGES.includes(String(language)) ? String(language) : 'English';
      const prompt = stepPrompt(run, v.slot, workspaceLabel(root), lang);
      const step = run.steps.find((x) => x.id === v.step);
      // The step gets the MCP servers its agent names, as they were when the run started: a run never changes tools midway.
      const tool = step?.ai as ToolKey;
      const servers = step?.servers ?? [];
      const current = new Map(enabledServers(project, root).map((s) => [s.id, JSON.stringify(s)]));
      const mcpChanged = servers.some((s) => current.get(s.id) !== JSON.stringify(s));
      const result = launchWithPlugins(tool, windowsSafePrompt(prompt, project, root), project, mcpLaunch(tool, project, servers)); // the project's app plugins, as for any request
      if (result.opened) failing(() => markStarted(dir, v.slot, result.terminal?.id));
      else failing(() => startFailed(dir, v.slot, result.message || 'Could not open the tool.'));
      return { ...result, prompt, mcpChanged };
    },
    approveOperationStep: (project: string, runId: unknown) => failing(() => approve(runDir(project, runId))),
    // The user's choice when no arrow fits the result, or a loop reached its limit: a step to go to, or '' to end the operation.
    chooseOperationPath: (project: string, runId: unknown, to: unknown) => failing(() => decide(runDir(project, runId), String(to ?? ''))),
    pauseOperation: (project: string, runId: unknown, paused: unknown) => failing(() => setPaused(runDir(project, runId), paused === true)),
    // The user's "no" to the step waiting for approval: the step before runs again with the reasons (redo), or the operation ends.
    rejectOperationStep: (project: string, runId: unknown, notes: unknown, redo: unknown, files?: unknown) => {
      const reasons = cleanPrompt(String(notes ?? ''));
      const list = attachedFiles(project, files);
      return failing(() => reject(runDir(project, runId), reasons, redo === true, 'user', list, withAttached(project, reasons, list)));
    },
    // Your comments on what the step before delivered (its Markdown and PDF files), while the run waits for your approval.
    operationReviewComments: async (project: string, runId: unknown): Promise<ReviewComment[]> => {
      const dir = runDir(project, runId);
      const run = readRun(dir);
      const last = run.visits.at(-1);
      const prev = run.visits.find((v) => v.slot === last?.from);
      if (last?.status !== 'awaiting-approval' || !prev) return [];
      const out: ReviewComment[] = [];
      for (const f of deliveredFiles(dir, run).filter((x) => x.slot === prev.slot)) {
        if (/\.md$/i.test(f.path)) out.push(...mdReview(f.path, readFileSync(join(projectDir(project), f.path), 'utf8')));
        // A PDF whose comments cannot be read here (no PDF reader, a damaged file) adds none; the others still go.
        else if (/\.pdf$/i.test(f.path)) out.push(...pdfReview(f.path, await service.pdfComments(project, f.path).catch(() => [])));
      }
      return out;
    },
    // "Ask for changes with my comments": the list goes in a file of the run (a reason is one line: it is typed into a
    // terminal), attached to the request for changes with what you wrote.
    rejectWithComments: async (project: string, runId: unknown, notes: unknown, files?: unknown) => {
      const comments = await service.operationReviewComments(project, runId);
      if (!comments.length) throw new ServiceError('There are no comments in what this step delivered.');
      const dir = runDir(project, runId);
      const slot = readRun(dir).visits.at(-1)?.from ?? '';
      const review = `runs/${String(runId)}/inputs/review-${slot}.md`;
      writeFileSync(join(projectDir(project), review), `# Comments on what ${slot} delivered\n\n${reviewRequest(comments)}\n`, 'utf8');
      const said = cleanPrompt(String(notes ?? ''));
      const list = [...attachedFiles(project, files), review];
      const reasons = `${said ? `${said} ` : ''}Fix the ${comments.length} comment(s) I left in what you delivered: they are in ${review.split('/').pop()}, each with its file, page and marked text.`;
      return failing(() => reject(dir, reasons, true, 'user', list, withAttached(project, reasons, list)));
    },
    // ai: another AI tool for the step (one installed on this computer), e.g. when its own is not.
    retryOperationStep: (project: string, runId: unknown, ai?: unknown) => {
      const tool = typeof ai === 'string' ? ai : '';
      if (tool) {
        if (!(AGENT_AIS as readonly string[]).includes(tool)) throw new ServiceError('Choose an AI tool for every step.');
        if (!toolsNow()[tool as ToolKey]) throw new ServiceError(`${TOOLS[tool as ToolKey].label} is not installed on this computer.`);
      }
      return failing(() => retry(runDir(project, runId), tool));
    },
    // The user's answer to the step waiting for one: typed into its terminal when it is open, else the step reopens in a new one with it.
    // files: attachments of the answer (paths in the project); the agent gets their paths with it.
    answerOperationStep: (project: string, runId: unknown, text: unknown, files?: unknown) => {
      const dir = runDir(project, runId);
      const v = readRun(dir).visits.at(-1);
      if (!v || v.status !== 'running') throw new ServiceError('No step is waiting for an answer.');
      const answer = cleanPrompt(String(text ?? '')).slice(0, 4000); // one line, no control characters: safe to type into a terminal
      const list = attachedFiles(project, files);
      if (liveTerminal(v.terminal) && deps.writeTerminal) {
        if (!answer && !list.length) throw new ServiceError('Write your answer.');
        deps.writeTerminal(v.terminal as string, `${withAttached(project, answer, list)}\r`);
        failing(() => answered(dir, answer, list));
        return { sent: 'terminal' as const };
      }
      failing(() => resume(dir, answer, list, withAttached(project, answer, list)));
      return { sent: 'reopened' as const };
    },
    // The running step in a new terminal (its own is gone, or the user wants it started again), with what it was waiting on.
    reopenOperationStep: (project: string, runId: unknown) => {
      const dir = runDir(project, runId);
      const v = readRun(dir).visits.at(-1);
      if (v?.terminal && liveTerminal(v.terminal)) deps.killTerminal?.(v.terminal);
      return failing(() => resume(dir, ''));
    },
    // A terminal tab of the project closed: the step it ran is done, or failed. True when it belonged to an open operation.
    // workspace: where the terminal was started. A step that ends while another workspace is open still moves its
    // own operation: the workspace is set only for this synchronous update, then the open one comes back.
    operationStepExited: (project: string, terminal: unknown, workspace?: string) => inWorkspace(workspace, () => {
      projectDir(project);
      const id = String(terminal ?? '');
      return Boolean(id) && listRuns(project, root).filter((r) => isOperationRun(r) && !['completed', 'cancelled'].includes(r.status))
        .some((r) => failing(() => stepExited(runDir(project, r.id), project, id)));
    }, false),
    cancelOperation: (project: string, runId: unknown) => {
      const { run, terminal } = failing(() => cancel(runDir(project, runId)));
      if (terminal) deps.killTerminal?.(terminal);
      return run;
    },

    // An operation to another computer: <id>.moki-operation.json with the library agents it uses (scripts/lib/operations.ts).
    exportOperation: async (id: unknown) => {
      const op = listOperations(root).find((o) => o.id === id);
      if (!op) throw new ServiceError('Unknown operation.');
      if (!deps.saveFile) throw new ServiceError('Choosing a file is not available here.');
      const agents = libraryAgentsOf(op).flatMap((name): PackedAgent[] => {
        const agent = listAgents(root).find((a) => a.source === 'custom' && a.name === name);
        if (!agent) return [];
        const file = customFile(agent);
        return existsSync(file) ? [{ name, file: `${agent.category}/${name}.md`, text: readFileSync(file, 'utf8') }] : [];
      });
      const destination = await deps.saveFile(`${op.id}.moki-operation`, 'json', 'Export the operation');
      if (!destination) return null;
      writeFileSync(destination, `${JSON.stringify(packOperation(op, agents), null, 2)}
`, 'utf8');
      return { path: destination, agents: agents.length };
    },
    // Import, in two calls: read the chosen file (what it brings, what is already here), then apply the person's choice.
    importOperationPick: async () => {
      if (!deps.pickFile) throw new ServiceError('Choosing a file is not available here.');
      const chosen = await deps.pickFile({ name: 'Moki operation', extensions: ['json'] });
      if (!chosen) return null;
      if (statSync(chosen).size > MAX_PACK_BYTES) throw new ServiceError('This file is too large for an operation.');
      let raw: unknown;
      try { raw = JSON.parse(readFileSync(chosen, 'utf8')); } catch { throw new ServiceError('This is not a Moki operation file.'); }
      const pack = failing(() => unpackOperation(raw));
      pendingImport = pack;
      const mine = listAgents(root).filter((a) => a.source === 'custom');
      return {
        id: pack.operation.id, name: pack.operation.name, exists: listOperations(root).some((o) => o.id === pack.operation.id),
        agents: pack.agents.map((a) => {
          const here = mine.find((m) => m.name === a.name);
          const same = here && existsSync(customFile(here)) && readFileSync(customFile(here), 'utf8') === a.text;
          return { name: a.name, status: !here ? 'new' : same ? 'same' : 'different' };
        }),
      };
    },
    // mode: replace the operation with the same id, or keep it and add a copy. An agent already here stays as it is.
    importOperationApply: (mode: unknown) => {
      const pack = pendingImport;
      if (!pack) throw new ServiceError('Choose the operation file again.');
      if (mode !== 'replace' && mode !== 'copy') throw new ServiceError('Choose to replace or to copy.');
      const kept: string[] = [];
      const mine = listAgents(root).filter((a) => a.source === 'custom');
      for (const a of pack.agents) {
        if (mine.some((m) => m.name === a.name)) { const m = mine.find((x) => x.name === a.name) as Agent; if (readFileSync(customFile(m), 'utf8') !== a.text) kept.push(a.name); continue; }
        const { agent, errors } = parseAgent(a.text, 'custom', a.file);
        if (!agent || errors.length) { kept.push(a.name); continue; }
        const file = inside(libraryDir(root), a.file);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, a.text, 'utf8');
      }
      const ids = listOperations(root).map((o) => o.id);
      const op = { ...pack.operation, id: mode === 'copy' ? freeOperationId(pack.operation.id, ids) : pack.operation.id };
      if (mode === 'copy' && op.id !== pack.operation.id) op.name = `${op.name} (2)`.slice(0, 80);
      failing(() => writeOperation(op, root));
      pendingImport = null;
      return { id: op.id, kept };
    },

    deleteOperation: (id: unknown) => {
      if (!listOperations(root).some((o) => o.id === id)) throw new ServiceError('Unknown operation.');
      failing(() => removeOperation(String(id), root));
      return true;
    },

    // ---------------------------------------------------------- agents

    categories: () => listCategories(root),

    agents: (): AgentInfo[] => listAgents(root).map(({ body: _body, ...a }) => ({ ...a, usable: isUsableAgent({ ...a, body: '' }) })),

    agent: (name: string) => {
      const agent = findAgent(name);
      return { ...agent, usable: isUsableAgent(agent), text: readFileSync(resolve(root, agent.path), 'utf8'), html: markdownToHtml(agent.body) };
    },

    duplicateAgent: (name: string) => {
      findAgent(name);
      const copy = duplicateAgent(name, root);
      return { ...copy, usable: isUsableAgent(copy) };
    },

    // Inputs, outputs, MCP servers and AI tool of one of the user's own agents, from the agent library form.
    saveAgentContract: (name: string, raw: unknown) => {
      const agent = findAgent(name);
      if (agent.source !== 'custom') throw new ServiceError('Built-in agents cannot be edited. Duplicate it to customize.');
      const contract = failing(() => cleanContract(raw));
      const invalid = validateContract({ ...contract, access: agent.access }); // before writing: a bad name would break the file
      if (invalid.length) throw new ServiceError(`Not saved: ${invalid.join('; ')}`);
      const text = failing(() => withContract(readFileSync(customFile(agent), 'utf8'), contract));
      const { agent: parsed, errors } = parseAgent(text, 'custom', agent.path);
      const problems = parsed
        ? [...errors, ...validateAgent(parsed, { skills: listSkills(root).map((s) => s.name), categories: [], fileName: agent.name, folder: agent.category })]
        : errors;
      if (problems.length) throw new ServiceError(`Not saved: ${problems.join('; ')}`);
      writeFileSync(customFile(agent), text, 'utf8');
      return true;
    },

    // MCP servers configured where the AI tools start (a project's linked folder, or the framework root), for the agent forms.
    knownMcps: (project?: unknown) => {
      const id = isProject(project, root) ? project : null;
      const managed = (id ? enabledServers(id, root) : listServers(root)).map((s) => s.id);
      return [...new Set([...managed, ...mcpServers(id).map((n) => n.name)])].sort((a, b) => a.localeCompare(b));
    },

    // ---------------------------------------------------------- MCP servers (Settings › MCP servers)

    // The catalog, with the last test of each server and the projects it is given to; and the projects to choose from.
    mcpCatalog: () => {
      const status = mcpStatus();
      return {
        servers: listServers(root).map((s) => ({ ...s, status: status[s.id] ?? null, usedBy: usersOf(s) })),
        projects: listProjects(root).map((id) => ({ id, name: projectSummary(id, root).name })),
      };
    },
    saveMcpServer: (raw: unknown) => {
      const saved = failing(() => saveServer(raw, root));
      mcpLog({ action: 'save', server: saved.id, projects: saved.projects });
      return saved;
    },
    removeMcpServer: (server: unknown) => {
      failing(() => removeServer(String(server ?? ''), root));
      const status = mcpStatus();
      if (status[String(server)]) { delete status[String(server)]; saveStatus(status); }
      mcpLog({ action: 'remove', server });
      return true;
    },
    // Starts (or calls) the server once to list its tools, only when the person asks.
    testMcpServer: async (server: unknown) => {
      const workspace = workspaceDir(root);
      const found = listServers(root).find((s) => s.id === server);
      if (!found) throw new ServiceError('Unknown MCP server.');
      const result = await (deps.probe ?? probeServer)(found);
      if (workspaceDir(root) !== workspace) throw new ServiceError('The workspace changed. Test the server again in its workspace.');
      saveStatus({ ...mcpStatus(), [found.id]: result });
      mcpLog({ action: 'test', server: found.id, ok: result.ok, tools: result.tools.length, ms: result.ms, ...(result.error ? { error: result.error } : {}) });
      return result;
    },
    // A pasted configuration (Claude Code, Cursor or VS Code format), global or for the projects chosen;
    // credentials written in it become ${VARIABLE}.
    importMcpServers: (text: unknown, projects?: unknown) => {
      const { servers, replaced } = failing(() => importConfig(String(text ?? '').slice(0, 200_000)));
      const where = Array.isArray(projects) ? projects.map(String) : [];
      const saved: McpServer[] = [];
      const problems: string[] = [];
      for (const raw of servers) {
        try { saved.push(saveServer({ ...(raw as object), projects: where }, root)); } catch (e) { problems.push(e instanceof McpError ? e.message : String(e)); }
      }
      mcpLog({ action: 'import', servers: saved.map((s) => s.id), projects: where });
      return { saved, replaced, problems };
    },
    // Servers configured in the AI tools' own files (for "Import into Moki").
    foundMcpServers: (project?: unknown) => foundServers(isProject(project, root) ? project : null),
    // The project's servers in a tool's format, copied to paste where Moki does not put them.
    copyMcpConfig: (project: string, tool: unknown) => {
      projectDir(project);
      const text = `${JSON.stringify(toolConfig(generated(project, enabledServers(project, root)), tool === 'cursor' ? 'cursor' : 'claude'), null, 2)}\n`;
      deps.copy?.(text);
      return { text, copied: Boolean(deps.copy) };
    },
    // Cursor opened on the system's own folder: Moki's entries in <linked folder>/.cursor/mcp.json, the person's entries kept.
    // Like any write to the linked folder it needs the person's confirmation, and writeAllowed: false refuses it.
    syncCursorMcp: (project: string, allow: unknown) => {
      projectDir(project);
      const linked = linkedFolder(project, root);
      if (!linked) throw new ServiceError('This project has no linked folder. Link the system\'s folder first (Choose my folder).');
      if (linked.writeBlocked) throw new ServiceError(`project.json does not allow writing to the linked folder ${linked.path} (writeAllowed: false).`);
      if (!existsSync(linked.path)) throw new ServiceError(`The linked folder was not found: ${linked.path}. Link it again.`);
      const file = join(linked.path, '.cursor', 'mcp.json');
      if (allow !== true) throw new ServiceError(`This changes ${file}. Confirm to allow it.`);
      const result = failing(() => syncCursorFolder(linked.path, generated(project, enabledServers(project, root))));
      mcpLog({ action: 'sync-cursor', project, changed: result.changed });
      return result;
    },

    // Only the user's own agents can be edited; the text is validated like a built-in agent.
    saveAgent: (name: string, text: unknown) => {
      const agent = findAgent(name);
      if (agent.source !== 'custom') throw new ServiceError('Built-in agents cannot be edited. Duplicate it to customize.');
      if (typeof text !== 'string' || text.length > 200_000) throw new ServiceError('Invalid content.');
      const { agent: parsed, errors } = parseAgent(text, 'custom', agent.path);
      const problems = parsed
        ? [...errors, ...validateAgent(parsed, { skills: listSkills(root).map((s) => s.name), categories: [], fileName: agent.name, folder: agent.category })]
        : errors;
      if (problems.length) throw new ServiceError(`Not saved: ${problems.join('; ')}`);
      writeFileSync(customFile(agent), text.replace(/\r\n/g, '\n'), 'utf8');
      return true;
    },

    deleteAgent: (name: string) => {
      const agent = findAgent(name);
      if (agent.source !== 'custom') throw new ServiceError('Built-in agents cannot be deleted.');
      rmSync(customFile(agent));
      return true;
    },

    projectAgents: (project: string) => enabledAgents(project),

    // Turns agents on or off in one project, through the project's own tag (Set up project).
    setProjectAgents: (project: string, names: unknown) => {
      projectDir(project);
      return failing(() => setAgentsOfProject(project, checkAgents(names), root));
    },
    // ---- tags: which projects an agent, a template, an MCP server or an operation applies to
    // The tags to choose from: the workspace's own tags, and one per project ("project:<id>").
    tagCatalog: () => ({
      tags: listTags(root),
      projects: listProjects(root).map((id) => { const s = projectSummary(id, root); return { id: projectTag(id), project: id, name: s.name, tags: s.tags }; }),
    }),
    agentTags: () => agentTags(root),
    setAgentTags: (name: unknown, tags: unknown) => failing(() => setAgentTags(String(name ?? ''), tags, root)),
    // One of the user's own agents, saved at once from its page: description, instructions,
    // skills and what it needs and delivers in an operation (built-in agents: duplicate first).
    saveAgentProfile: (name: string, raw: unknown) => {
      const agent = findAgent(name);
      if (agent.source !== 'custom') throw new ServiceError('Built-in agents cannot be edited. Duplicate it to customize.');
      const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
      const description = String(input.description ?? '').trim();
      const body = String(input.body ?? '');
      if (!description) throw new ServiceError('Write a description.');
      if (description.length > 1024 || body.length > 200_000) throw new ServiceError('Invalid content.');
      const known = new Set(listSkills(root).map((s) => s.name));
      const list = Array.isArray(input.skills) ? [...new Set(input.skills.map(String))] : [];
      const unknown = list.filter((n) => !known.has(n));
      if (unknown.length) throw new ServiceError(`Unknown skills: ${unknown.join(', ')}`);
      const contract = failing(() => cleanContract(input.contract));
      const invalid = validateContract({ ...contract, access: agent.access });
      if (invalid.length) throw new ServiceError(`Not saved: ${invalid.join('; ')}`);
      const text = failing(() => withProfile(withContract(withSkills(readFileSync(customFile(agent), 'utf8'), list), contract), { description, body }));
      const { agent: parsed, errors } = parseAgent(text, 'custom', agent.path);
      const problems = parsed ? [...errors, ...validateAgent(parsed, { skills: [...known], categories: [], fileName: agent.name, folder: agent.category })] : errors;
      if (problems.length) throw new ServiceError(`Not saved: ${problems.join('; ')}`);
      writeFileSync(customFile(agent), text, 'utf8');
      return true;
    },

    run: (project: string, runId: string) => {
      projectDir(project);
      const run = listRuns(project, root).find((r) => r.id === runId);
      if (!run) throw new ServiceError('Unknown activity.');
      return run;
    },

    inbox: (project: string) => inboxFiles(projectDir(project)),

    // Files dropped on the workspace are copied into the project inbox and stay there.
    // A drop on a folder copies them there instead. Folders and anything that is not a real file are skipped.
    importFiles: (project: string, paths: unknown, into?: unknown) => {
      projectDir(project);
      if (!Array.isArray(paths) || paths.some((p) => typeof p !== 'string')) throw new ServiceError('Drop files from your computer.');
      const list = paths as string[];
      if (!list.length) throw new ServiceError('Drop files from your computer.');
      if (list.length > 40) throw new ServiceError('Drop up to 40 files.');
      const dest = String(into ?? 'inbox').replace(/\\/g, '/').replace(/\/+$/, '') || 'inbox';
      if (runsFolder(dest)) throw new ServiceError('Activities keep their own structure. Create it in another folder.');
      if (sealedFolder(dest)) throw new ServiceError('This file stays where it is.');
      const folder = projectPath(project, dest);
      if (!existsSync(folder) || !statSync(folder).isDirectory()) throw new ServiceError('Folder not found.');
      const saved: string[] = [];
      const skipped: string[] = [];
      for (const source of list) {
        const name = basename(source) || source;
        if (!isAbsolute(source) || !existsSync(source)) { skipped.push(name); continue; }
        const st = statSync(source);
        if (!st.isFile() || st.size > 200 * 1024 * 1024) { skipped.push(name); continue; }
        if (dest === 'inbox') saved.push(`inbox/${basename(copyToInbox(project, source, root))}`);
        else saved.push(copyInto(project, source, dest));
      }
      if (!saved.length) throw new ServiceError('Nothing was added. Drop files from your computer, not folders.');
      return { saved, skipped };
    },

    // A file dragged from one project folder onto another. Execution files, project.json and the linked folder stay put.
    moveEntry: (project: string, from: unknown, toDir: unknown) => moveOne(project, from, toDir),
    // Several files and folders dragged together (Ctrl+click in the tree). An item inside a folder that also goes is
    // carried by that folder. Moves stop at the first refusal: what moved is returned with the reason for the rest.
    moveEntries: (project: string, from: unknown, toDir: unknown): { moved: { from: string; to: string }[]; error: string } => {
      if (!Array.isArray(from) || !from.length || from.length > 500 || from.some((p) => typeof p !== 'string')) throw new ServiceError('Choose the files to move.');
      const paths = [...new Set((from as string[]).map((p) => p.replace(/\\/g, '/').replace(/\/+$/, '')))];
      const carried = paths.filter((p) => !paths.some((other) => other !== p && p.startsWith(`${other}/`)));
      const moved: { from: string; to: string }[] = [];
      for (const path of carried) {
        try { moved.push({ from: path, to: moveOne(project, path, toDir) }); } catch (e) {
          return { moved, error: `${path.split('/').pop()}: ${e instanceof Error ? e.message : String(e)}` };
        }
      }
      return { moved, error: '' };
    },

    // A file or folder renamed where it is (the tree's Rename). A file keeps its extension: the name
    // given is the new stem. Notes keep their file (their title is renamed instead, so links to them
    // stay valid); the fixed folders, the activities (their state and checks use these names), the
    // linked folder itself and Moki's own files keep theirs. What is inside the linked folder can be renamed.
    renameEntry: (project: string, rel: unknown, name: unknown) => {
      const source = String(rel ?? '').replace(/\\/g, '/').replace(/\/+$/, '');
      if (!source || KEPT_NAMES.has(source) || FIXED_FOLDERS.has(source) || runsFolder(source) || /^@[^/]+$/.test(source) || source.startsWith('.')
        || /^notes\/[^/]+\.md$/.test(source)) throw new ServiceError('This item keeps its name.');
      const fromPath = projectPath(project, source);
      if (!existsSync(fromPath)) throw new ServiceError('File not found.');
      const entry = validName(name) + (statSync(fromPath).isFile() ? extname(source) : '');
      const parent = source.includes('/') ? source.slice(0, source.lastIndexOf('/')) : '';
      const target = parent ? `${parent}/${entry}` : entry;
      if (target === source) return source;
      // Only the letter case changes: on Windows and macOS the "existing" file is this very one.
      const caseOnly = target.toLowerCase() === source.toLowerCase();
      if (!caseOnly && existsSync(projectPath(project, target))) throw new ServiceError('A file or folder with this name already exists here.');
      renameSync(fromPath, projectPath(project, target));
      moveFileTags(project, source, target, root);
      failing(() => movePdfNotes(projectDir(project), source, target));
      failing(() => moveHtmlComments(projectDir(project), source, target));
      return target;
    },

    openRuns: (project: string) => {
      projectDir(project);
      return openRuns(project, root).map((r) => ({ id: r.id, status: r.status, currentStep: r.currentStep ?? '' }));
    },

    activityRuns: (project: string) => {
      projectDir(project);
      const labels = activityLabels(project);
      return listRuns(project, root).filter((r) => !r.operation).map((r) => ({ id: r.id, status: r.status, currentStep: r.currentStep ?? '', skill: r.skill ?? '', workflow: r.workflow ?? '', ...runOrigin(r, labels) }));
    },

    openFolder: (project: string, rel = '') => {
      const dir = inside(projectDir(project), rel);
      if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new ServiceError('Folder not found.');
      deps.openFolder(dir);
      return true;
    },

    // A new empty Markdown/text file or folder inside a project folder (the tree menu). Activities (runs/) keep their own structure.
    // A file name without an extension gets .md. Returns the new path.
    createEntry: (project: string, parent: unknown, name: unknown, kind: unknown) => {
      const dir = projectDir(project);
      const rel = String(parent ?? '').replace(/\/+$/, '');
      if (rel === 'runs' || rel.startsWith('runs/')) throw new ServiceError('Activities keep their own structure. Create it in another folder.');
      if (rel === 'notes') mkdirSync(inside(dir, 'notes'), { recursive: true }); // listed before the first note exists
      const folder = projectPath(project, rel);
      if (!existsSync(folder) || !statSync(folder).isDirectory()) throw new ServiceError('Folder not found.');
      let entry = validName(name);
      if (kind === 'file') {
        if (!extname(entry)) entry += '.md';
        if (!isEditable(entry) && !BLANK_FILES[extname(entry).toLowerCase()]) throw new ServiceError('Only Markdown (.md), text (.txt), spreadsheet (.xlsx) and Word (.docx) files can be created here.');
      } else if (kind !== 'folder') throw new ServiceError('Unknown kind.');
      const path = rel ? `${rel}/${entry}` : entry;
      const target = projectPath(project, path);
      if (existsSync(target)) throw new ServiceError('A file or folder with this name already exists here.');
      if (kind === 'file') writeFileSync(target, BLANK_FILES[extname(entry).toLowerCase()]?.() ?? '', { flag: 'wx' }); else mkdirSync(target);
      return path;
    },

    // A file or folder goes to the trash. A fixed project folder is emptied and stays (the tree
    // recreates it if it is missing). project.json and the linked folder itself stay.
    // Scratch files are not kept: what served its purpose is deleted for good (never the trash — thousands of helper
    // files sent to the Windows trash froze the app as the project opened). The work/ folder of each completed or
    // cancelled run always goes. temporary/ is emptied unless a terminal of this project still runs (busy): it may be
    // reading a pasted print or its request file there; the app empties it when that project's last terminal ends.
    // Returns what went.
    cleanProject: async (project: string, options: { busy?: boolean } = {}) => {
      const dir = projectDir(project);
      const removed: string[] = [];
      const tmp = join(dir, 'temporary');
      if (!options.busy && existsSync(tmp)) {
        for (const name of readdirSync(tmp)) {
          try { rmSync(join(tmp, name), { recursive: true, force: true }); removed.push(`temporary/${name}`); } catch { /* in use: next time */ }
        }
      }
      removed.push(...removeFinishedWork(project));
      // Opted in (project.json cleanOutputsAfterContext): a finished run whose deliverables are all in context/ no longer
      // needs its outputs/. Operation runs keep theirs (their steps read them). context/ itself is never touched.
      if (projectSummary(project, root).cleanOutputsAfterContext) {
        const context = walkFiles(join(dir, 'context'));
        for (const run of listRuns(project, root)) {
          if (run.operation || !DONE_STATUSES.has(String(run.status))) continue;
          const outputs = join(dir, 'runs', run.id, 'outputs');
          const delivered = deliveredPaths(project, run.artifacts).filter((rel) => rel.startsWith(`runs/${run.id}/outputs/`));
          if (!delivered.length || !existsSync(outputs) || !delivered.every((rel) => inContext(join(dir, rel), context))) continue;
          try { await trash(outputs); removed.push(`runs/${run.id}/outputs`); } catch { /* in use: next time */ }
        }
      }
      return removed;
    },

    // A run just finished (the project watcher saw a change): its helper files go at once, not at the next opening.
    removeFinishedWork: (project: string) => removeFinishedWork(project),

    // The workspace's scratch files (launch requests, --mcp-config files): deleted for good. With a project, only the
    // MCP files written for it (its last terminal ended); without one, everything (the app started, or no terminal runs).
    cleanWorkspaceScratch: (project?: string) => {
      const removed: string[] = [];
      for (const tmp of new Set([join(workspaceDir(root), 'temporary'), join(root, 'workspace', 'temporary')])) {
        if (!existsSync(tmp)) continue;
        for (const name of readdirSync(tmp)) {
          if (project && !(name.startsWith(`mcp-${project}-`) && /^\d{8}-\d{6}\.json$/.test(name.slice(`mcp-${project}-`.length)))) continue;
          try { rmSync(join(tmp, name), { recursive: true, force: true }); removed.push(name); } catch { /* in use: next time */ }
        }
      }
      return removed;
    },

    // The deliverables of the runs each terminal created (state.json terminal + artifacts), as paths relative to the
    // project, existing files only: the app opens them in that terminal's group. Never every file the AI touched.
    terminalDeliverables: (project: string) => {
      const dir = projectDir(project);
      const out: Record<string, string[]> = {};
      for (const run of listRuns(project, root)) {
        const terminal = (run as { terminal?: unknown }).terminal;
        if (typeof terminal !== 'string' || !/^t[\w-]{1,40}$/.test(terminal)) continue;
        const files = (Array.isArray(run.artifacts) ? run.artifacts : []).map((a) => String(a).replace(/\\/g, '/').replace(`workspace/projects/${project}/`, ''))
          .filter((rel) => !rel.startsWith('/') && !/^[a-z]:/i.test(rel) && !rel.split('/').includes('..') && existsSync(join(dir, rel)) && statSync(join(dir, rel)).isFile());
        if (files.length) out[terminal] = [...new Set([...(out[terminal] ?? []), ...files])];
      }
      return out;
    },

    // Files in a run's outputs/ that are not among its deliverables (state.json artifacts): leftovers to clean.
    // A run that lists no deliverables has none to compare with, so nothing is called a leftover.
    runLeftovers: (project: string, runId: unknown) => leftoversOf(project, runId),
    cleanRun: async (project: string, runId: unknown, paths: unknown) => {
      const leftovers = new Set(leftoversOf(project, runId));
      const chosen = Array.isArray(paths) ? [...new Set(paths.map(String))] : [];
      if (!chosen.length) throw new ServiceError('Choose the files to clean.');
      const bad = chosen.find((p) => !leftovers.has(p));
      if (bad) throw new ServiceError(`Not a leftover of this run: ${bad}`);
      for (const p of chosen) await trash(projectPath(project, p));
      return chosen.length;
    },

    deleteEntry: async (project: string, rel: unknown) => {
      const path = String(rel ?? '').replace(/\\/g, '/').replace(/\/+$/, '');
      if (!path || path === 'project.json' || /^@[^/]+$/.test(path)) throw new ServiceError('This file stays. Delete the project from the project list.');
      const target = projectPath(project, path);
      if (!existsSync(target)) throw new ServiceError('File not found.');
      if (FIXED_FOLDERS.has(path) && statSync(target).isDirectory()) {
        for (const name of readdirSync(target)) await trash(join(target, name));
        return true;
      }
      await trash(target);
      return true;
    },

    // Where a file or folder of the project is on this computer: shown selected in the file manager, or its full path (to copy).
    revealPath: (project: string, rel: unknown) => {
      const path = projectPath(project, rel);
      if (!existsSync(path)) throw new ServiceError('File not found.');
      if (deps.reveal) deps.reveal(path); else deps.openFolder(statSync(path).isDirectory() ? path : dirname(path));
      return true;
    },
    // A text the user copies (the Markdown source's Copy all), through the system clipboard: it works whether or not the window has the focus.
    copyText: (text: unknown) => {
      if (typeof text !== 'string' || text.length > TEXT_LIMIT) throw new ServiceError('Invalid content.');
      if (!deps.copy) throw new ServiceError('Copying is not available here.');
      deps.copy(text);
      return true;
    },
    copyPath: (project: string, rel: unknown) => {
      const path = projectPath(project, rel);
      if (!existsSync(path)) throw new ServiceError('File not found.');
      if (!deps.copy) throw new ServiceError('Copying is not available here.');
      deps.copy(path);
      return path;
    },

    // The full path of a project file, for an AI terminal (a file dragged from the tree onto it).
    fullPath: (project: string, rel: unknown) => {
      const path = projectPath(project, rel);
      if (!existsSync(path)) throw new ServiceError('File not found.');
      return path;
    },

    // An image pasted into an AI terminal: kept in temporary/pasted/ (emptied with the temporary folder), so the
    // AI gets a file path it can read. Returns the full path.
    savePastedImage: (project: string, data: unknown, type: unknown) => {
      projectDir(project);
      const ext = PASTED_TYPES[String(type)];
      const bytes = data instanceof Uint8Array ? data : data instanceof ArrayBuffer ? new Uint8Array(data) : null;
      if (!ext || !bytes || !bytes.length) throw new ServiceError('Paste an image (PNG, JPEG, GIF or WebP).');
      if (bytes.length > IMAGE_LIMIT) throw new ServiceError('Image too large to paste.');
      const folder = projectPath(project, 'temporary/pasted');
      mkdirSync(folder, { recursive: true });
      const file = join(folder, printName(folder, ext));
      writeFileSync(file, bytes);
      return file;
    },
    // A picture pasted or dropped into a Markdown document of the project: a file in images/ beside the document, whose
    // relative path goes into the ![](…). The document keeps only the path, so it stays small (the app draws the file).
    saveDocImage: (project: string, rel: unknown, data: unknown, type: unknown) => {
      const doc = String(rel ?? '');
      if (!/\.md$/i.test(doc) || !existsSync(projectPath(project, doc))) throw new ServiceError('File not found.');
      const ext = PASTED_TYPES[String(type)];
      const bytes = data instanceof Uint8Array ? data : data instanceof ArrayBuffer ? new Uint8Array(data) : null;
      if (!ext || !bytes || !bytes.length) throw new ServiceError('Paste an image (PNG, JPEG, GIF or WebP).');
      if (bytes.length > IMAGE_LIMIT) throw new ServiceError('Image too large to paste.');
      const into = readPreferences(workspaceDir(root)).imagesFolder; // Settings › General
      const folder = projectPath(project, posix(join(dirname(doc), into)));
      mkdirSync(folder, { recursive: true });
      const name = printName(folder, ext);
      writeFileSync(join(folder, name), bytes, { flag: 'wx' });
      return `${encodeURIComponent(into)}/${name}`; // a space would end the Markdown link
    },
    // The files behind the pictures a view shows (refs from imageLinker), for desktop/main.ts to grant their moki-file://
    // URLs. A ref of another project, outside it, or of what is no longer an image within the limit is left out.
    docImages: (project: string, refs: unknown) => {
      if (!Array.isArray(refs)) throw new ServiceError('Invalid images.');
      projectDir(project);
      const files = new Map<string, string>();
      for (const ref of refs.slice(0, 512)) {
        if (typeof ref !== 'string' || ref.length > 4096 || !/^(?:[0-9a-f]{2})+$/.test(ref)) continue;
        const [owner, rel, extra] = Buffer.from(ref, 'hex').toString('utf8').split('\n');
        const type = IMAGE_TYPES[extname(rel ?? '').toLowerCase()];
        if (owner !== project || !rel || extra !== undefined || !type || type === 'image/svg+xml') continue;
        try {
          const file = projectPath(project, rel);
          const stat = statSync(file);
          if (stat.isFile() && stat.size <= IMAGE_LIMIT) files.set(ref, file);
        } catch { /* left out */ }
      }
      const value = { refs: [...files.keys()] };
      contentImages.set(value, files);
      return value;
    },
    // A Markdown document with its pictures stored inside it (data: URIs, as earlier versions pasted them): each becomes a
    // file in images/ beside it and the text keeps its path. Written whole through a temporary file. Returns how many.
    extractDocImages: (project: string, rel: unknown) => {
      const doc = String(rel ?? '');
      const file = projectPath(project, doc);
      if (!/\.md$/i.test(doc) || !existsSync(file) || !statSync(file).isFile()) throw new ServiceError('File not found.');
      const into = readPreferences(workspaceDir(root)).imagesFolder;
      const folder = projectPath(project, posix(join(dirname(doc), into)));
      let extracted = 0;
      const text = readFileSync(file, 'utf8').replace(/(!\[[^\]]*\]\()data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/=\s]+?)((?:\s+"[^"]*")?\))/g, (whole, open: string, kind: string, data: string, close: string) => {
        const bytes = Buffer.from(data.replace(/\s/g, ''), 'base64');
        if (!bytes.length || bytes.length > IMAGE_LIMIT) return whole;
        mkdirSync(folder, { recursive: true });
        const name = printName(folder, kind === 'jpeg' ? 'jpg' : kind);
        writeFileSync(join(folder, name), bytes, { flag: 'wx' });
        extracted++;
        return `${open}${encodeURIComponent(into)}/${name}${close}`;
      });
      if (extracted) writeTextSafely(file, text);
      return { extracted };
    },

    // Chat attachments: a file dropped or picked from the computer, or pasted, saved in the project's
    // temporary/attachments/ from its bytes (never from a path the window sends). Returns the path in the project.
    saveAttachment: (project: string, name: unknown, data: unknown) => {
      projectDir(project);
      const bytes = data instanceof Uint8Array ? data : data instanceof ArrayBuffer ? new Uint8Array(data) : null;
      if (!bytes || !bytes.length) throw new ServiceError('The file is empty.');
      if (bytes.length > ATTACHMENT_LIMIT) throw new ServiceError('The file is too large to attach (25 MB at most).');
      const clean = (basename(String(name ?? '')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/^\.+/, '').trim() || 'file').slice(-120);
      const folder = projectPath(project, 'temporary/attachments');
      mkdirSync(folder, { recursive: true });
      let file = clean;
      for (let n = 2; existsSync(join(folder, file)); n++) file = clean.replace(/(\.[^.]*)?$/, (ext) => `-${n}${ext}`);
      writeFileSync(join(folder, file), bytes);
      return `temporary/attachments/${file}`;
    },
    // The files a chat answer names (desktop/chat-files.ts): found in this project, gone, or not reachable.
    chatAnswerFiles: (project: string, text: unknown, id?: unknown): ChatFile[] => {
      return service.chatFiles(project, chatFileRefs(typeof text === 'string' ? text.slice(0, TEXT_LIMIT) : ''), id);
    },
    chatFiles: (project: string, refs: unknown, id?: unknown): ChatFile[] => {
      const dir = projectDir(project);
      const record = id === undefined ? undefined : failing(() => conversations.state(dir, String(id)).record);
      const list = Array.isArray(refs) ? refs.filter((r): r is string => typeof r === 'string' && r.length > 0 && r.length < 1000).slice(0, 20) : [];
      const files = list.map((ref) => {
        const file = resolveChatFile(projectsDir(root), project, workspaceLabel(root), ref);
        const kept = file.status === 'outside' && file.image && record ? keepChatImage(dir, record, ref, home) : null;
        return kept ? { ...file, status: 'ok' as const, path: kept } : file;
      });
      return files.filter((f, i) => !files.slice(0, i).some((other) => f.status === 'ok' && other.status === 'ok' && f.path === other.path));
    },
    // A picture shown in a conversation saved to Deliveries (its save icon): copied - never moved - into the
    // conversation's run (chatRun), from where it can be moved to any folder. Saved again, it is not copied twice.
    chatSaveImage: (project: string, id: unknown, ref: unknown): string => {
      const dir = projectDir(project);
      if (typeof id !== 'string') throw new ServiceError('Unknown conversation.');
      const record = conversations.state(dir, id).record;
      const rel = String(ref ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
      if (!CHAT_IMAGE.has(extname(rel).toLowerCase())) throw new ServiceError('Only pictures are saved from the chat.');
      const source = projectPath(project, rel);
      const stat = statSync(source, { throwIfNoEntry: false });
      if (!stat?.isFile() || stat.size > IMAGE_LIMIT) throw new ServiceError('This picture is not available any more.');
      const bytes = readFileSync(source);
      const run = chatRun(project, record);
      const saved = deliveredPaths(project, run.state.artifacts).find((p) => {
        try { return readFileSync(projectPath(project, p)).equals(bytes); } catch { return false; }
      });
      if (saved) return saved;
      const outputs = join(dir, 'runs', run.id, 'outputs');
      mkdirSync(outputs, { recursive: true });
      // A copy Moki named by a hash (a Codex picture) gets a readable name.
      const ext = extname(rel).toLowerCase();
      const name = uniqueName(outputs, '', /^[0-9a-f]{16,}$/i.test(basename(rel, extname(rel))) ? `image${ext}` : basename(rel));
      writeFileSync(join(outputs, name), bytes, { flag: 'wx' });
      const out = `runs/${run.id}/outputs/${name}`;
      run.state.artifacts = [...(Array.isArray(run.state.artifacts) ? run.state.artifacts : []), `workspace/projects/${project}/${out}`];
      run.state.updatedAt = new Date().toISOString();
      writeRunState(run.file, run.state);
      return out;
    },

    // Hudson (desktop/hudson.ts): the files the runs left, for the AI to sort. A run's state, its inputs, the
    // operations' own folders and journals are not offered: Moki and the skills need them.
    organizeCandidates: (project: string) => organizeCandidates(project),

    // Applies the steps of Hudson's plan the person approved. "context" moves a Markdown or text file into context/
    // and lists it in context/index.md; "rename" renames it in its folder; "delete" sends it to the trash.
    organizeApply: async (project: string, steps: unknown) => {
      if (!Array.isArray(steps) || steps.length > 200) throw new ServiceError('Nothing to apply.');
      const base = projectDir(project);
      const offered = new Set(organizeCandidates(project).map((c) => c.path));
      const done: string[] = [];
      const failed: string[] = [];
      for (const raw of steps) {
        const step = raw as { path?: unknown; do?: unknown; name?: unknown; why?: unknown };
        const rel = typeof step.path === 'string' ? step.path : '';
        if (!offered.has(rel)) { failed.push(rel); continue; }
        const file = projectPath(project, rel);
        try {
          if (step.do === 'delete') await trash(file);
          else if (step.do === 'rename') {
            const name = typeof step.name === 'string' ? safeName(step.name, basename(file)) : null;
            if (!name || existsSync(join(dirname(file), name))) throw new Error('name');
            renameSync(file, join(dirname(file), name));
          } else if (step.do === 'context' && /\.(md|txt)$/i.test(file)) {
            const context = join(base, 'context');
            mkdirSync(context, { recursive: true });
            let name = basename(file);
            for (let n = 2; existsSync(join(context, name)); n++) name = basename(file).replace(/(\.[^.]+)$/, `-${n}$1`);
            renameSync(file, join(context, name));
            const index = join(context, 'index.md');
            const covers = typeof step.why === 'string' && step.why.trim() ? step.why.trim().replace(/[|\r\n]+/g, ' ').slice(0, 200) : 'Brought from a run';
            const row = `| [${name}](${encodeURI(name)}) | ${covers} | ${new Date().toISOString().slice(0, 10)} |\n`;
            if (!existsSync(index)) writeFileSync(index, `# Context index\n\n| File | Covers | Last confirmed update |\n|---|---|---|\n${row}`);
            else appendFileSync(index, `${readFileSync(index, 'utf8').endsWith('\n') ? '' : '\n'}${row}`);
          } else continue; // keep
          done.push(rel);
        } catch { failed.push(rel); }
      }
      return { done, failed };
    },

    // "Choose my folder": links a folder of this machine (chosen in the native dialog) to the project.
    // Only project.json changes; the folder's AI settings are backed up inside it, nothing else in it is touched.
    // A folder of this computer for the project: the main one when it has none here, otherwise another one beside it.
    // key: a folder linked on another computer, chosen here.
    linkRepository: async (project: string, key?: unknown) => {
      projectDir(project);
      if (!deps.pickFolder) throw new ServiceError('Choosing a folder is not available here.');
      const known = linkedFolders(project, root);
      const target = typeof key === 'string' ? known.find((f) => f.key === key) : undefined;
      if (key !== undefined && key !== null && !target) throw new ServiceError('This folder is not linked to the project.');
      const chosen = await deps.pickFolder();
      if (!chosen) return null;
      const folder = checkFolder(chosen);
      const main = known.find((f) => f.main);
      if (!main || target?.main || (!target && !main.here && !known.some((f) => !f.main))) return linkFolder(project, folder);
      return changeFolders(project, (repos) => withExtraFolder(repos, folder, target?.key));
    },
    unlinkFolder: (project: string, key: unknown) => changeFolders(project, (repos) => withoutFolder(repos, String(key ?? ''))),
    makeMainFolder: (project: string, key: unknown) => changeFolders(project, (repos) => withMainFolder(repos, String(key ?? ''))),

    openLinkedFolder: (project: string) => {
      projectDir(project);
      const repo = projectRepository(project, root);
      if (!repo) throw new ServiceError('No folder is linked to this project.');
      if (!existsSync(repo) || !statSync(repo).isDirectory()) throw new ServiceError(`The linked folder was not found: ${repo}`);
      deps.openFolder(repo);
      return true;
    },

    openExternal: (project: string, rel: string) => {
      const file = projectPath(project, rel);
      if (!existsSync(file) || !statSync(file).isFile()) throw new ServiceError('File not found.');
      if (!isOpenable(file)) throw new ServiceError('This type of file is not opened from the app.');
      deps.openPath(file);
      return true;
    },

    // "Open with" (Excel, Word and PDF): the programs the system offers; the one chosen must be among them.
    openWithApps: async (project: string, rel: string) => {
      const [chooser, file] = openWithTarget(project, rel);
      return { dialog: chooser.dialog, apps: await chooser.apps(file) };
    },

    openWith: async (project: string, rel: string, app: unknown) => {
      const [chooser, file] = openWithTarget(project, rel);
      const known = app === '' ? chooser.dialog : typeof app === 'string' && (await chooser.apps(file)).some((a) => a.id === app);
      if (!known) throw new ServiceError('This program is not offered for this file.');
      await chooser.open(file, app as string);
      return true;
    },

    // PDF comments, written by PdfCraft. The author is the system user name.
    pdfcraftStatus: () => ({ available: Boolean(deps.pdfcraft?.available()), platform: process.platform }),
    pdfComments: async (project: string, rel: unknown) => {
      const t = pdfTarget(project, rel);
      return toComments((await failingAsync(() => t.pdf.run(pdfScript(t.path, null, userInfo().username), t.dir))).at(-1));
    },
    pdfNotes: (project: string, rel: unknown) => {
      const dir = projectDir(project);
      const file = inside(dir, rel);
      if (extname(file).toLowerCase() !== '.pdf' || !existsSync(file) || !statSync(file).isFile()) throw new ServiceError('PDF not found.');
      return failing(() => pdfNotes(dir, posix(relative(dir, file))));
    },
    setPdfNotes: (project: string, rel: unknown, value: unknown) => {
      const dir = projectDir(project);
      const file = inside(dir, rel);
      if (extname(file).toLowerCase() !== '.pdf' || !existsSync(file) || !statSync(file).isFile()) throw new ServiceError('PDF not found.');
      if (!Array.isArray(value) || value.length > 1000 || !value.every(validPdfNote) || new Set(value.map((n) => n.id)).size !== value.length) throw new ServiceError('Invalid PDF note associations.');
      for (const entry of value) if ('path' in entry.note) {
        const note = inside(dir, entry.note.path);
        if (!existsSync(note) || !statSync(note).isFile()) throw new ServiceError('Note not found.');
      }
      failing(() => setPdfNotes(dir, posix(relative(dir, file)), value));
      return value;
    },
    pdfChange: async (project: string, rel: unknown, change: unknown) => {
      const t = pdfTarget(project, rel);
      const c = failing(() => parsePdfChange(change));
      const saveAs = editedCopy(t.dir, t.path, isPageEdit(c));
      const linkedNotes = failing(() => pdfNotes(t.dir, t.path));
      const results = await failingAsync(() => t.pdf.run(pdfScript(t.path, c, userInfo().username, saveAs), t.dir));
      if (linkedNotes.length) failing(() => setPdfNotes(t.dir, saveAs ?? t.path, remapPdfNotes(linkedNotes, c)));
      return { path: saveAs ?? t.path, comments: toComments(results.at(-1)) };
    },

    // ---------------------------------------------------------- installed skills and agents (Skills & agents dialog)

    // Skill registry (SkillMD). Free text and/or one category from the fixed list.
    searchSkills: (query: unknown, category: unknown = '', page: unknown = 1) => {
      const q = cleanPrompt(String(query ?? '')).slice(0, 200);
      const cat = String(category ?? '');
      if (cat && !CATEGORIES.includes(cat)) throw new ServiceError('Unknown category.');
      if (!q && !cat) throw new ServiceError('Type what you need or choose a category.');
      if (!Number.isInteger(page) || (page as number) < 1 || (page as number) > MAX_PAGE) throw new ServiceError('Invalid page.');
      return searchSkills(q, cat, page as number, doFetch);
    },

    // ArtCraft Launcher apps (desktop/craft-download.ts): Moki downloads and verifies the SHA-256, it never installs or runs the file.
    craftApps: () => CRAFT_APPS.map(({ id, label }) => ({ id, label })),
    craftDownloadInfo: async (id: unknown) => {
      const app = craftApp(id);
      const { platform, arch, family } = craftSystem();
      return failingAsync(async () => {
        const options = chooseAssets(app, await latestRelease(app, doFetch), platform, arch, family);
        const { release } = options[0];
        return { id: app.id, label: app.label, tag: release.tag, page: release.page, options: options.map((o) => ({ file: o.asset.name, size: o.asset.size, url: o.url })) };
      });
    },
    // The tag must still be the latest and the file one of those offered for this system; the destination comes only from the save dialog. null = cancelled.
    craftDownload: async (id: unknown, tag: unknown, file: unknown) => {
      const app = craftApp(id);
      const { platform, arch, family } = craftSystem();
      const choice = await failingAsync(async () => {
        const release = await latestRelease(app, doFetch);
        if (release.tag !== tag) throw new ServiceError(`A newer release of ${app.label} came out (${release.tag}). Review the download again.`);
        return chooseAsset(app, release, platform, arch, family, String(file));
      });
      const sha256 = await failingAsync(() => checksum(app, choice, doFetch));
      if (!sha256) throw new ServiceError(`${app.label} ${choice.release.tag} publishes no SHA-256 for ${choice.asset.name}, and Moki does not download a file nothing vouches for.`);
      if (!deps.saveFile) throw new ServiceError('Choosing a file is not available here.');
      const dot = choice.asset.name.lastIndexOf('.');
      const ext = choice.asset.name.slice(dot + 1);
      const chosen = await deps.saveFile(choice.asset.name.slice(0, dot), ext, `Save ${app.label}`);
      if (!chosen) return null;
      const dest = chosen.toLowerCase().endsWith(`.${ext.toLowerCase()}`) ? chosen : `${chosen}.${ext}`;
      await failingAsync(() => download(choice, sha256, dest, doFetch));
      if (deps.reveal) deps.reveal(dest); else deps.openFolder(dirname(dest));
      return { path: dest, sha256 };
    },

    installedSkills: (project: string) => {
      projectDir(project);
      return { project: installedSkills(project, root), global: [...new Set(globalSkillDirs.flatMap(skillFolders))], artcraft: artcraftSkills() };
    },

    // For a linked folder, its current .claude is copied to backups/claude-<date>/.claude once the download is verified, before anything is written.
    installSkill: (project: string, slug: unknown, scope: unknown, allowClaudeWrite: unknown = false) => {
      const targets = scopeFolders(project, scope).skills;
      const repo = linkedWrite(project, scope, allowClaudeWrite, 'install');
      let backup: string | undefined;
      return installSkill(String(slug ?? ''), targets, doFetch, () => {
        if (repo) backup = backupAiConfig(backupsDir(project), repo, 'claude', ['.claude', '.agents']);
      }).then((result) => ({ ...result, backup }));
    },

    // "Create skill": the AI tool drafts skill-proposals/<name>/SKILL.md from the QA's prompt; nothing is installed until installProposal.
    proposeSkill: (project: string, req: { name?: unknown; prompt?: unknown; tool?: unknown; language?: unknown }) => {
      const dir = projectDir(project);
      const name = slugify(String(req?.name ?? ''));
      if (!name) throw new ServiceError('Give the skill a name (letters or numbers).');
      const prompt = cleanPrompt(String(req?.prompt ?? '')).slice(0, AGENT_TEXT_LIMIT);
      if (!prompt) throw new ServiceError('Describe what the skill should do.');
      const tool = String(req?.tool ?? '');
      if (!isTool(tool) || !TOOLS[tool].command) throw new ServiceError('Choose an AI tool installed on this computer.');
      if (existsSync(join(dir, PROPOSALS, name))) throw new ServiceError(`A proposal named "${name}" already exists. Install it, delete it or choose another name.`);
      const language = LANGUAGES.includes(String(req?.language)) ? String(req?.language) : 'English';
      const folder = `${workspaceLabel(root)}/projects/${project}/${PROPOSALS}/${name}`;
      const sent = [
        `Follow AGENTS.md. Project: ${project}.`,
        `Draft a proposal for a new Agent Skill named "${name}" from my description: ${JSON.stringify(prompt)}.`,
        `Write it to ${folder}/SKILL.md: YAML frontmatter with name: ${name} and a description saying what it does and when to use it, then the step-by-step instructions, inputs, outputs and approval points.`,
        `Supporting files, if any, go to ${folder}/references/. Write only inside ${folder}; do not install the skill or change any other folder: I review and install it from the app.`,
        'Do not invent project rules or data: what my description does not say becomes an open question in the proposal.',
        `When done, summarize the proposal and ask what to adjust. Talk to me in ${language}.`,
      ].join(' ');
      return { ...launchWithPlugins(tool, TOOLS[tool].clipboard ? sent : windowsSafePrompt(sent, project, root), project), prompt: sent };
    },

    skillProposals: (project: string) => {
      const dir = join(projectDir(project), PROPOSALS);
      return skillFolders(dir).map((name) => ({ name, description: describe(join(dir, name, 'SKILL.md')) }));
    },

    // Copies a reviewed proposal to the chosen skills folder(s), like installSkill (same confirmation and backup for a linked folder).
    installProposal: (project: string, name: unknown, scope: unknown, allowClaudeWrite: unknown = false) => {
      const dir = join(projectDir(project), PROPOSALS);
      const n = String(name);
      if (!skillFolders(dir).includes(n)) throw new ServiceError('Unknown skill proposal.');
      const targets = scopeFolders(project, scope).skills;
      for (const t of targets) if (existsSync(join(t, n))) throw new ServiceError(`"${n}" is already installed in ${t}.`);
      const repo = linkedWrite(project, scope, allowClaudeWrite, 'install');
      const backup = repo ? backupAiConfig(backupsDir(project), repo, 'claude', ['.claude', '.agents']) : undefined;
      for (const t of targets) cpSync(join(dir, n), join(t, n), { recursive: true });
      return { name: n, folders: targets.map((t) => join(t, n)), backup };
    },

    // Upload of skills and agents (a .claude folder, a skills/ or agents/ folder, a single skill, or a .zip of those).
    // The source is chosen in the native dialog and read here; nothing is written until claudeUploadApply, after the
    // user marked items and confirmed. Destinations are the existing install scopes (scopeFolders).
    claudeUploadPick: async (source: unknown, project: unknown = '', scope: unknown = 'global') => {
      if (source !== 'folder' && source !== 'zip' && source !== 'file') throw new ServiceError('Choose a folder, or a .zip or .md file.');
      const pick = source === 'folder' ? deps.pickFolder : deps.pickFile;
      if (!pick) throw new ServiceError('Choosing a file or folder is not available here.');
      const chosen = await pick();
      if (!chosen) return null;
      return readUpload(chosen, project, scope);
    },
    // A folder or file dropped on the upload area: the window gives its path (preload filePath); it is only read here.
    claudeUploadPath: (path: unknown, project: unknown = '', scope: unknown = 'global') => {
      const p = String(path ?? '');
      if (!p || !isAbsolute(p)) throw new ServiceError('Drop a folder, or a .zip or .md file.');
      return readUpload(p, project, scope);
    },

    // What was brought from a project's settings: "<kind>:<name>" → the project (its name) and when.
    uploads: () => {
      const names = Object.fromEntries(listProjects(root).map((p) => [p, projectSummary(p, root).name]));
      return Object.fromEntries(Object.entries(listUploads(root)).map(([k, v]) => [k, { ...v, projectName: names[v.project] ?? v.project }]));
    },

    // The same upload seen for another destination (the user changed the scope): items already installed there are blocked.
    claudeUploadPreview: (project: unknown = '', scope: unknown = 'global') => uploadPreview(project, scope),

    claudeUploadApply: (project: unknown, scope: unknown, selected: unknown, allowClaudeWrite: unknown = false) => {
      const view = uploadPreview(project, scope);
      const keys = Array.isArray(selected) ? [...new Set(selected.map(String))] : [];
      if (!keys.length) throw new ServiceError('Choose at least one item.');
      const items = keys.map((k) => view.items.find((i) => `${i.kind}:${i.name}` === k) ?? null);
      if (items.some((i) => !i)) throw new ServiceError('Unknown item in this upload.');
      const bad = items.find((i) => i?.blocked);
      if (bad) throw new ServiceError(`"${bad.name}" cannot be installed (${bad.blocked?.reason}).`);
      const id = typeof project === 'string' ? project : '';
      const bring = scope === 'bring';
      const repo = bring ? '' : linkedWrite(id, scope, allowClaudeWrite, 'install');
      const f = uploadFolders(id, scope);
      // An activity kept only for a project gets its tag; one for all projects (global or brought) gets none.
      const activityTags = scope === 'project' ? [projectTag(id)] : [];
      // A repeated agent name is blocked in the scan and shares its key with the one offered: install only the latter.
      const entries = (upload as Scan).entries.filter((e) => !e.blocked && keys.includes(`${e.kind}:${e.name}`));
      const backup = repo ? backupAiConfig(backupsDir(id), repo, 'claude', ['.claude', '.agents']) : undefined;
      // Everything is new (installed names are blocked), so undoing a failure is removing what was created.
      const created: string[] = [];
      const make = (dir: string) => { let top = ''; for (let d = dir; !existsSync(d); d = dirname(d)) top = d; mkdirSync(dir, { recursive: true }); if (top) created.push(top); };
      const installed: { kind: string; name: string; folders: string[] }[] = [];
      try {
        for (const e of entries) {
          const folders: string[] = [];
          if (e.kind === 'skill') {
            for (const base of f.skills) {
              const dir = join(base, e.name);
              make(dir);
              folders.push(dir);
              for (const file of e.files) {
                const target = inside(dir, file.path); // refuses ../ and absolute paths
                mkdirSync(dirname(target), { recursive: true });
                writeFileSync(target, file.data);
              }
            }
          } else if (e.kind === 'activity') {
            const { activity } = parseActivity(e.files[0].data.toString('utf8'), e.name, 'library');
            if (!activity) throw new Error(`${e.name} is not a valid activity`);
            const saved = saveLibraryActivity(e.name, activityMarkdown({ ...activity, tags: activityTags }), root);
            if (saved.path) { created.push(saved.path); folders.push(saved.path); }
          } else if (bring) {
            // One of the person's agents, in Moki's format, without a tag: it reaches every project.
            const { text, category } = libraryAgentText(e.files[0].data.toString('utf8'), e.name);
            const dir = join(f.agents, category);
            make(dir);
            const target = inside(dir, `${e.name}.md`);
            writeFileSync(target, text);
            created.push(target);
            folders.push(target);
          } else {
            make(f.agents);
            const target = inside(f.agents, `${e.name}.md`);
            writeFileSync(target, e.files[0].data);
            created.push(target);
            folders.push(target);
            if (repo) writeGeminiCopy(join(repo, '.gemini', 'agents'), target);
            else if (scope === 'global') writeGeminiCopy(join(home, '.gemini', 'agents'), target);
          }
          installed.push({ kind: e.kind, name: e.name, folders });
        }
      } catch (e) {
        for (const c of created.reverse()) rmSync(c, { recursive: true, force: true });
        throw new ServiceError(`Could not install: ${e instanceof Error ? e.message : String(e)}. Nothing was installed.`);
      }
      upload = null;
      if (bring) {
        // Linked to the project it came from: skills by name (agents and activities have no tag, they are for all);
        // then remembered as brought (library/uploads.json: the project panel lists the agents from it).
        const skills = installed.filter((x) => x.kind === 'skill').map((x) => x.name);
        if (skills.length) {
          const file = join(projectDir(id), 'project.json');
          const data = JSON.parse(readFileSync(file, 'utf8')) as { linkedSkills?: unknown };
          const linked = Array.isArray(data.linkedSkills) ? data.linkedSkills.map(String) : [];
          writeFileSync(file, `${JSON.stringify({ ...data, linkedSkills: [...new Set([...linked, ...skills])].sort() }, null, 2)}\n`);
        }
        recordUploads(installed.map((i) => ({ kind: i.kind as 'skill' | 'agent' | 'activity', name: i.name })), id, root);
      }
      return { installed, backup };
    },

    // Agents may only use skills already installed in their own scope's folder.
    // Project (repository) agents may also use Moki's own usable skills (skills/ in the framework).
    scopeAgents: (project: string, scope: unknown) => {
      const f = scopeFolders(project, scope);
      const installed = [...new Set(f.skills.flatMap(skillFolders))].sort();
      const builtin = scope === 'project' ? frameworkSkills().filter((s) => !installed.includes(s.name)) : [];
      return { skills: installed, builtin, agents: agentFiles(f.agents), folder: f.label, agentsFolder: f.agentsLabel };
    },

    // For a linked folder the agent goes to <folder>/.claude/agents, only after the user confirms (allowClaudeWrite), with a backup first.
    createScopeAgent: (project: string, req: ScopeAgentRequest, allowClaudeWrite: unknown = false) => {
      const f = scopeFolders(project, req?.scope);
      const repo = linkedWrite(project, req?.scope, allowClaudeWrite, 'agent');
      const name = slugify(String(req?.name ?? ''));
      if (!name) throw new ServiceError('Give the agent a name (letters or numbers).');
      const description = String(req?.description ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
      if (!description) throw new ServiceError('Describe what the agent does.');
      if (description.length > AGENT_TEXT_LIMIT) throw new ServiceError(`Keep the description under ${AGENT_TEXT_LIMIT} characters.`);
      const wanted = Array.isArray(req?.skills) ? [...new Set(req.skills.map(String))] : [];
      // A repository agent runs outside the framework, so it gets absolute paths to the framework's skills.
      const builtin = req.scope === 'project' ? frameworkSkills().map((s) => s.name) : [];
      const skills = wanted.map((n) => {
        const base = f.skills.find((dir) => skillFolders(dir).includes(n));
        if (base) return { name: n, path: req.scope === 'project' ? `${f.label}/${n}/SKILL.md` : join(base, n, 'SKILL.md') };
        if (builtin.includes(n)) return { name: n, path: repo ? `${posix(root)}/skills/${n}/SKILL.md` : `skills/${n}/SKILL.md`, builtin: true };
        throw new ServiceError(`"${n}" is not installed in ${f.label}. Install it first in Find skills.`);
      });
      const contract = failing(() => cleanContract(req?.contract));
      const invalid = validateContract(contract);
      if (invalid.length) throw new ServiceError(`Not created: ${invalid.join('; ')}`);
      if (existsSync(join(f.agents, `${name}.md`))) throw new ServiceError(`An agent named "${name}" already exists here.`); // name is a slug
      const backup = repo ? backupAiConfig(backupsDir(project), repo, 'claude', ['.claude']) : undefined;
      mkdirSync(f.agents, { recursive: true });
      const file = inside(f.agents, `${name}.md`);
      const framework = skills.some((s) => 'builtin' in s) ? { root: repo ? posix(root) : '.', project, workspace: workspaceLabel(root) === 'workspace' ? undefined : workspaceLabel(root) } : undefined;
      writeFileSync(file, agentMarkdown({ name, description, skills: skills.map(({ name: n, path }) => ({ name: n, path })), framework, contract }), 'utf8');
      if (repo) writeGeminiCopy(join(repo, '.gemini', 'agents'), file);
      else if (req?.scope === 'global') writeGeminiCopy(join(home, '.gemini', 'agents'), file);
      return { name, file, backup };
    },

    // "This repository" tab: skills and agents installed only for this project (its linked folder's .claude, or the project folder).
    projectItems: (project: string) => {
      projectDir(project);
      const s = projectSkillsDir(project, root);
      const a = projectAgentsDir(project, root);
      return {
        skillsFolder: s.label, agentsFolder: a.label,
        skills: skillFolders(s.dir).map((name) => ({ name, description: describe(join(s.dir, name, 'SKILL.md')) })),
        agents: agentFiles(a.dir).map((name) => ({ name, description: describe(join(a.dir, `${name}.md`)), ...withContractOf(join(a.dir, `${name}.md`)) })),
      };
    },

    // Removing from a linked folder needs the user's confirmation (allowClaudeWrite) and backs up its .claude first.
    removeProjectItem: async (project: string, kind: unknown, name: unknown, allowClaudeWrite: unknown = false) => {
      projectDir(project);
      const skills = projectSkillsDir(project, root).dir;
      const agents = projectAgentsDir(project, root).dir;
      const n = String(name);
      if (kind !== 'skill' && kind !== 'agent') throw new ServiceError('Unknown kind.');
      const target = kind === 'skill' ? skillFolders(skills).includes(n) && join(skills, n) : agentFiles(agents).includes(n) && join(agents, `${n}.md`);
      if (!target) throw new ServiceError(`This ${kind} is not installed in this project.`);
      const repo = linkedWrite(project, 'project', allowClaudeWrite, 'remove');
      const backup = repo ? backupAiConfig(backupsDir(project), repo, 'claude', ['.claude', '.agents']) : undefined;
      await trash(target);
      if (kind === 'skill' && repo) {
        const copy = join(repo, '.agents', 'skills', n);
        if (existsSync(copy)) await trash(copy);
      }
      if (kind === 'agent' && repo) dropGeminiCopy(join(repo, '.gemini', 'agents'), n);
      return { backup };
    },

    // "Global" tab and the start screen: skills and agents for all projects, in the user's folder.
    globalItems: () => {
      const projects = listProjects(root).map((id) => projectSummary(id, root));
      return {
        skills: [...new Set(globalSkillDirs.flatMap(skillFolders))].sort().map((name) => {
          const folders = globalSkill(name);
          return { name, description: describe(join(folders[0], 'SKILL.md')), folders, linkedBy: projects.filter((p) => p.linkedSkills.includes(name)).map((p) => p.name) };
        }),
        agents: agentFiles(globalAgentsDir).map((name) => ({ name, description: describe(join(globalAgentsDir, `${name}.md`)), file: join(globalAgentsDir, `${name}.md`), ...withContractOf(join(globalAgentsDir, `${name}.md`)) })),
      };
    },

    // "Set up the project": its goal, the global and ArtCraft skills it uses (by reference, nothing is copied) and,
    // when given, its agents. Only skills installed globally or Moki's ArtCraft skills can be linked. When the AI left a plan.json,
    // contextFiles approves it with the files the user kept.
    // The project's settings. name, defaults and startInstructions are written only when given (older callers leave them).
    // What the workspace's settings give this project, as its settings show it (the same tags, seen from here):
    // agents, the person's activities, templates (with the one in use) and MCP servers (read-only here).
    projectLinks: (project: string) => {
      projectDir(project);
      const names = Object.fromEntries(listTags(root).map((t) => [t.id, t.name]));
      const reach = (tags: string[]) => { const r = reachOf(tags, project, root); return r.via ? { state: r.state, via: names[r.via] ?? r.via } : { state: r.state }; };
      const agentMap = agentTags(root);
      const inUse = templateFor(project, root)?.id ?? '';
      const chosen = (JSON.parse(readFileSync(join(projectDir(project), 'project.json'), 'utf8')) as { template?: unknown }).template;
      return {
        agents: Object.fromEntries(listAgents(root).filter(isUsableAgent).map((a) => [a.name, reach(agentMap[a.name] ?? [])])),
        activities: listActivities(root).filter((a) => a.source === 'library').map((a) => ({ id: a.id, name: a.label, ...reach(a.tags) })),
        templates: listTemplates(root).map((t) => ({ id: t.id, name: t.name, ...reach(t.tags), inUse: t.id === inUse, chosen: t.id === chosen })),
        mcp: listServers(root).filter((s) => s.id !== MOKI_SERVER).map((s) => ({ id: s.id, name: s.name, state: !s.projects.length ? 'all' : s.projects.includes(project) ? 'own' : 'off' })),
      };
    },
    // Turns the person's activities and the templates on or off in this project through its own tag (the workspace's
    // settings then show that tag), and picks the template in use (null: the automatic choice). A template for every
    // project stays: it is the one used when nothing else applies.
    setProjectLinks: (project: string, req: { activities?: unknown; templates?: unknown; template?: unknown }) => {
      projectDir(project);
      const projects = listProjects(root);
      const flags = (v: unknown): [string, boolean][] => (v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v as Record<string, unknown>).map(([k, on]) => [k, on === true]) : []);
      for (const [id, on] of flags(req?.activities)) {
        const a = getActivity(id, root);
        if (!a || a.source !== 'library') throw new ServiceError('Only your own activities can be linked here.');
        const tags = failing(() => withProject(a.tags, project, on, projects, root));
        if (tags.join() !== a.tags.join()) failing(() => saveLibraryActivity(a.id, activityMarkdown({ ...a, tags }), root));
      }
      for (const [id, on] of flags(req?.templates)) {
        const t = listTemplates(root).find((x) => x.id === id);
        if (!t) throw new ServiceError('Unknown template.');
        if (!on && !t.tags.length) throw new ServiceError('The template for every project stays: it is used when no other applies.');
        const tags = failing(() => withProject(t.tags, project, on, projects, root));
        if (tags.join() !== t.tags.join()) failing(() => saveTemplate({ ...t, tags }, root));
      }
      if (req?.template !== undefined) failing(() => setProjectTemplate(project, req.template ? String(req.template) : null, root));
      return true;
    },

    setupProject: (project: string, req: { name?: unknown; description?: unknown; linkedSkills?: unknown; agents?: unknown; contextFiles?: unknown; folders?: unknown; defaults?: unknown; startInstructions?: unknown; cleanOutputsAfterContext?: unknown; notify?: unknown }) => {
      const file = join(projectDir(project), 'project.json');
      // The description keeps its lines, as when it is edited on its own (setProjectDescription); requests clean it when they quote it.
      const description = String(req?.description ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, 2000);
      const name = req?.name === undefined ? undefined : String(req.name).trim();
      if (name !== undefined && !name) throw new ServiceError('Give the project a name.');
      const defaults = req?.defaults === undefined ? undefined : checkDefaults(project, req.defaults);
      // The instructions keep their lines (they are read and edited here); control characters other than line breaks go.
      const startInstructions = req?.startInstructions === undefined ? undefined
        : String(req.startInstructions).replace(/\r\n/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, START_INSTRUCTIONS_LIMIT);
      const linkable = linkableSkills();
      const wanted = Array.isArray(req?.linkedSkills) ? [...new Set(req.linkedSkills.map(String))] : [];
      const missing = wanted.filter((n) => !linkable.has(n));
      if (missing.length) throw new ServiceError(`Not installed for all projects: ${missing.join(', ')}`);
      // A default skill installed for all projects is linked, so requests from here name it.
      const linked = [...new Set([...wanted, ...(defaults ?? []).filter((d) => d.kind === 'skill' && linkable.has(d.id)).map((d) => d.id)])];
      const chosen = req?.agents === undefined ? undefined : checkAgents(req.agents);
      // A default agent is turned on in the project.
      const needed = (defaults ?? []).filter((d) => d.kind === 'agent').map((d) => d.id);
      const base = chosen ?? enabledAgents(project);
      const agents = needed.some((n) => !base.includes(n)) ? [...new Set([...base, ...needed])] : chosen;
      const data = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      writeFileSync(file, `${JSON.stringify({
        ...data, ...(name !== undefined ? { name } : {}), description, linkedSkills: linked.sort(),
        ...(defaults !== undefined ? { defaults } : {}), ...(startInstructions !== undefined ? { startInstructions } : {}),
        ...(req?.cleanOutputsAfterContext !== undefined ? { cleanOutputsAfterContext: req.cleanOutputsAfterContext === true } : {}),
        ...(req?.notify !== undefined ? { notify: req.notify !== false } : {}),
      }, null, 2)}\n`);
      if (name !== undefined) projectsScan = null; // see setProjectName
      if (agents) failing(() => setAgentsOfProject(project, agents, root));
      const plan = readPlan(project);
      if (plan && Array.isArray(req?.contextFiles)) {
        const kept = new Set(req.contextFiles.map(String));
        const keptFolders = new Set(Array.isArray(req.folders) ? req.folders.map(String) : []);
        const approved = { ...plan, approved: true, skills: linked, agents: enabledAgents(project), contextFiles: plan.contextFiles.filter((f) => kept.has(f.path)), folders: plan.folders.filter((f) => keptFolders.has(f.path)) };
        writeFileSync(join(projectDir(project), 'plan.json'), `${JSON.stringify(approved, null, 2)}\n`);
      }
      return projectSummary(project, root);
    },

    readPlan: (project: string) => readPlan(project),

    // What an AI opened in this project without a choice starts with: its request ('' = nothing set) and what its
    // tab names (the default's name, or several). One activity without files starts like any activity (its own
    // request, its origin recorded); anything else asks the AI to take the role and skills set and wait.
    startOf: (project: string, tool: string, language: unknown) => {
      const summary = projectSummary(project, root);
      const lang = LANGUAGES.includes(String(language)) ? String(language) : 'English';
      const set = summary.defaults.filter((d) => d.kind !== 'operation');
      const only = set.length === 1 && set[0].kind === 'activity' ? listActivities(root, project).find((a) => a.id === set[0].id) : undefined;
      if (only && only.files === 'none' && only.target.kind !== 'operation') {
        try {
          const prepared = prepareLaunch({ project, activity: only.id, tool, files: [], language: lang, note: summary.startInstructions } as LaunchRequest);
          return { prompt: prepared.prompt, label: only.label, several: false };
        } catch { /* not available now: start as the other defaults do */ }
      }
      const prompt = buildStartPrompt({ project, defaults: summary.defaults, instructions: summary.startInstructions, language: lang,
        repository: projectRepository(project, root), workspace: workspaceLabel(root), globalSkills: linkedGlobalSkills(project), items: listProjectItems(project, root, home), root });
      if (!prompt) return { prompt: '', label: '', several: false };
      const names = set.map((d) => (d.kind === 'activity' ? listActivities(root, project).find((a) => a.id === d.id)?.label ?? d.id : d.id));
      // Only the skills and agents the AI is told about (nothing set as a default, no instructions): the tab says nothing.
      return { prompt, label: names.length === 1 ? names[0] : '', several: names.length ? names.length > 1 : Boolean(summary.startInstructions.trim()) };
    },

    // The chat of a project (desktop/chat.ts): what the tool gets at each start of its process, as a terminal of that
    // tool does (the project's MCP servers and app plugins), plus the project's context in a file (never on the
    // command line). `lostChat`: the session to resume is gone, so the context also carries that conversation.
    // `conversation`: the conversation's id, so the AI knows the folder of its own (pictures it makes stay there).
    chatSetup: (project: unknown, tool: unknown, language: unknown, lostChat?: unknown, conversation?: unknown): { contextFile: string; extra: string[]; scratch: string[] } => {
      const dir = projectDir(project);
      const id = project as string;
      if (!isChatTool(tool)) throw new ServiceError('This AI tool has no chat yet.');
      const summary = projectSummary(id, root);
      const lang = LANGUAGES.includes(String(language)) ? String(language) : 'English';
      let context = buildStartPrompt({ project: id, defaults: summary.defaults, instructions: summary.startInstructions, language: lang, chat: true,
        repository: projectRepository(id, root), workspace: workspaceLabel(root), globalSkills: linkedGlobalSkills(id), items: listProjectItems(id, root, home), root });
      if (lostChat !== undefined) {
        // The message being answered goes again on its own: the transcript stops before it (and its empty answer).
        const record = readChat(dir, lostChat);
        const last = record.messages.at(-1);
        if (last?.role === 'assistant' && !last.text && record.messages.at(-2)?.role === 'user') record.messages.splice(-2);
        const past = chatTranscript(record);
        if (past) context += `\n\nThis conversation started in an earlier session that is no longer available. What was said so far:\n\n${past}`;
      }
      if (typeof conversation === 'string' && /^[\w-]{1,80}$/.test(conversation)) {
        context += `\nThis conversation's own folder: ${join(dir, CHATS_DIR, conversation)} (in Markdown: ${CHATS_DIR}/${conversation}/<file>).`;
      }
      // The active workspace's scratch folder, out of the project's file tree; the chat deletes both files once read.
      const tmp = join(workspaceDir(root), 'temporary');
      mkdirSync(tmp, { recursive: true });
      const contextFile = join(tmp, `chat-${id}-${stamp()}-${randomBytes(3).toString('hex')}.md`);
      writeFileSync(contextFile, `${context}\n`, 'utf8');
      const mcp = mcpLaunch(tool, id, enabledServers(id, root), tmp, typeof conversation === 'string' && /^[\w-]{1,80}$/.test(conversation) ? conversation : undefined);
      return { contextFile, extra: [...pluginArgs(tool, root, summary.plugins), ...mcp], scratch: [contextFile, ...(mcp[0] === '--mcp-config' && mcp[1] ? [mcp[1]] : [])] };
    },
    chats: (project: unknown): ChatSummary[] => listChats(projectDir(project)),
    chat: (project: unknown, id: unknown): ChatRecord => readChat(projectDir(project), id),
    chatModels: (tool: unknown) => {
      if (!isChatTool(tool)) throw new ServiceError('This AI tool has no chat yet.');
      return chatModels(tool, home);
    },
    chatModel: (project: unknown, id: unknown, model: unknown) => {
      const dir = projectDir(project);
      if (typeof id !== 'string') throw new ServiceError('Unknown conversation.');
      return failing(() => conversations.setModel(dir, id, model));
    },
    // A Claude artifact linked in a chat answer, shown over the chat tab (desktop/artifact-viewer-host.ts).
    showArtifact: (project: unknown, url: unknown, bounds: unknown) => {
      const dir = projectDir(project);
      if (!isArtifactUrl(url)) throw new ServiceError('This link is not a Claude artifact.');
      if (!deps.artifactViewer) throw new ServiceError('Artifacts open only in the desktop app.');
      return deps.artifactViewer.show(dir, url as string, failing(() => viewerBounds(bounds)));
    },
    hideArtifact: (project: unknown) => { deps.artifactViewer?.hide(projectDir(project)); return true; },
    reloadArtifact: (project: unknown) => { deps.artifactViewer?.reload(projectDir(project)); return true; },
    // Interactive Labs (scripts/lib/lab): the chat card and the expanded editor read and save them here; the engine
    // runs in the app. Every save names the version it started from (a newer one is a conflict).
    labOpen: (project: unknown, id: unknown) => {
      const dir = projectDir(project);
      return failing(() => {
        const { manifest, model } = readLab(dir, String(id));
        return { manifest, model, issues: validateLab(model).issues, state: readLabState(dir, String(id)), versions: listVersions(dir, String(id)) };
      });
    },
    labSave: (project: unknown, id: unknown, model: unknown, expectedVersion: unknown, note?: unknown) => {
      const dir = projectDir(project);
      return failing(() => saveLab(dir, String(id), model, Number(expectedVersion), typeof note === 'string' && note.trim() ? note : 'edited'));
    },
    labRestore: (project: unknown, id: unknown, version: unknown, expectedVersion: unknown) => {
      const dir = projectDir(project);
      return failing(() => restoreLab(dir, String(id), Number(version), Number(expectedVersion)));
    },
    labSetState: (project: unknown, id: unknown, state: unknown) => {
      const dir = projectDir(project);
      failing(() => writeLabState(dir, String(id), state)); return true;
    },
    chatState: (project: unknown, id: unknown) => {
      const dir = projectDir(project);
      if (typeof id !== 'string') throw new ServiceError('Unknown conversation.');
      return failing(() => conversations.state(dir, id));
    },
    // label: the message is a request from Call… (shown folded under that name, which titles the conversation).
    // attachments: files of this project (paths in it) the person added to the message; each must be there.
    chatSend: async (project: unknown, id: unknown, tool: unknown, text: unknown, language: unknown, label?: unknown, attachments?: unknown, model?: unknown) => {
      const dir = projectDir(project);
      if (!isChatTool(tool)) throw new ServiceError('This AI tool has no chat yet.');
      if (id !== undefined && typeof id !== 'string') throw new ServiceError('Unknown conversation.');
      if (typeof text !== 'string') throw new ServiceError('Write a message first.');
      const selected = model === undefined ? undefined : failing(() => chatModel(model));
      const files = (Array.isArray(attachments) ? attachments : []).slice(0, 10).map((ref) => {
        const file = resolveChatFile(projectsDir(root), project as string, workspaceLabel(root), String(ref));
        if (file.status !== 'ok') throw new ServiceError(`The attached file ${file.name} is not in this project any more.`);
        return file.path;
      });
      const name = typeof label === 'string' ? cleanPrompt(label).replace(/\s+/g, ' ').trim().slice(0, 120) : '';
      const workspace = workspaceDir(root);
      await deps.fixPath?.();
      if (workspaceDir(root) !== workspace || projectDir(project) !== dir) throw new ServiceError('The workspace changed. Open the chat again.');
      const file = deps.chatCommand ? process.execPath : (deps.which ?? which)(TOOLS[tool].command ?? tool);
      if (!file) throw new ServiceError('Install this AI in Settings › My AIs first.');
      // An npm wrapper (codex.cmd) would need cmd.exe, which cannot take the quotes of the MCP settings: its script runs on Node directly.
      const shim = deps.chatCommand ? null : npmShim(file, (deps.which ?? which)('node'));
      const imageProfile = { CODEX_HOME: process.env.CODEX_HOME }; // keep the profile that owns this session
      return failing(() => conversations.send(dir, id, tool, text, (record, onEvent) => createChatSession({
        file, adapter: CHAT_ADAPTERS[tool], cwd: root,
        // ELECTRON_RUN_AS_NODE only for the test script run by Electron: the real tool passes its environment to every
        // program it starts, and an Electron program (VS Code's `code`) would then run as plain Node. Moki's own MCP
        // server sets it in its own entry when it needs it (scripts/lib/mcp.ts).
        env: { ...process.env, ...(deps.chatCommand ? { ELECTRON_RUN_AS_NODE: '1' } : {}), QA_ROOT: root, QA_WORKSPACE: workspace, CLAUDE_CODE_ARTIFACT_AUTO_OPEN: '0' },
        sessionId: record.sessionId, onEvent: (event) => {
          // The labs this conversation's AI created during this answer (moki_lab_create with --chat) show under it.
          if (event.kind === 'tool-done' || event.kind === 'turn-end') {
            const answer = record.messages.at(-1);
            if (answer?.role === 'assistant') try {
              const labs = listLabs(dir).filter((l) => l.chat === record.id && l.created >= answer.at).sort((a, b) => a.created.localeCompare(b.created)).map((l) => l.id);
              if (labs.length) answer.labs = labs;
            } catch { /* a broken .labs folder does not stop the chat */ }
          }
          if (event.kind === 'turn-end' && record.tool === 'codex') {
            const answer = record.messages.at(-1);
            if (answer?.role === 'assistant') {
              for (const ref of chatFileRefs(answer.text)) keepChatImage(dir, record, ref, home, imageProfile);
              // What Codex generated during this answer shows in it, even when the text names no path.
              for (const rel of newChatImages(dir, record, Date.parse(answer.at) - 1000, home, imageProfile)) answer.text += `\n\n![](${rel})`;
            }
          }
          onEvent(event);
        }, command: deps.chatCommand ?? (shim ? (args) => ({ file: shim.node, args: [shim.script, ...args] }) : undefined),
        setup: ({ lost }) => service.chatSetup(project, tool, language, lost ? record.id : undefined, record.id),
      }), name || undefined, files, selected));
    },
    // The queue of a conversation (messages written while an answer was coming): edit, remove, continue after a pause.
    chatQueueEdit: (project: unknown, id: unknown, item: unknown, text: unknown) => {
      const dir = projectDir(project);
      if (typeof id !== 'string') throw new ServiceError('Unknown conversation.');
      return failing(() => conversations.queueEdit(dir, id, item, text));
    },
    chatQueueRemove: (project: unknown, id: unknown, item: unknown) => {
      const dir = projectDir(project);
      if (typeof id !== 'string') throw new ServiceError('Unknown conversation.');
      return failing(() => conversations.queueRemove(dir, id, item));
    },
    // A conversation not live any more (the app was closed) sends its first queued message as a new one, which starts the AI.
    chatQueueResume: async (project: unknown, id: unknown, language: unknown) => {
      const dir = projectDir(project);
      if (typeof id !== 'string') throw new ServiceError('Unknown conversation.');
      const { state, take } = failing(() => conversations.queueResume(dir, id));
      if (!take) return state;
      try { return await service.chatSend(project, id, state.record.tool, take.text, language, take.label, take.attachments); }
      catch (e) { failing(() => conversations.queueReturn(dir, id, take)); throw e; }
    },
    chatStop: (project: unknown, id: unknown) => {
      const dir = projectDir(project);
      if (typeof id !== 'string') throw new ServiceError('Unknown conversation.');
      conversations.stop(dir, id); return true;
    },
    // Evolution (Mycroft, scripts/lib/evolution.ts): an item's versions, the change waiting for the person, what they
    // taught it. Approving, declining, going back and restoring the original happen only here, on the person's click.
    // `project`: the project whose own learnings show too (never another project's).
    evolution: (kind: unknown, name: unknown, project?: unknown) => {
      const item = failing(() => evolutionItem(kind, name, root));
      const h = itemHistory(item.kind, item.name, root);
      const waiting = pendingProposals(root).find((p) => p.kind === item.kind && p.name === item.name);
      const own = typeof project === 'string' && project ? projectDir(project) : undefined;
      const learnings = listLearnings(root, own).filter((l) => l.kind === item.kind && l.name === item.name);
      return {
        kind: item.kind, name: item.name, builtin: item.builtin, active: h.active, entries: h.entries, originalChanged: originalChanged(item, root),
        proposal: waiting ? { id: waiting.id, at: waiting.at, reason: waiting.reason, proposedBy: waiting.proposedBy,
          learnings: learnings.filter((l) => waiting.learnings.includes(l.id)).map((l) => l.text), diff: lineDiff(currentText(item, root), waiting.text) } : null,
        learnings: learnings.filter((l) => l.status === 'open'),
      };
    },
    // The difference between two versions (0: the original).
    evolutionDiff: (kind: unknown, name: unknown, from: unknown, to: unknown) => {
      const item = failing(() => evolutionItem(kind, name, root));
      return failing(() => lineDiff(versionText(item, Number(from), root), versionText(item, Number(to), root)));
    },
    // The changes waiting for the person, every item (the notification bell).
    evolutionWaiting: () => pendingProposals(root).map(({ id, kind, name, reason, at }) => ({ id, kind, name, reason, at })),
    approveVersion: (kind: unknown, name: unknown, proposalId: unknown, project?: unknown) => {
      const item = failing(() => evolutionItem(kind, name, root));
      const own = typeof project === 'string' && project ? projectDir(project) : undefined;
      failing(() => approveProposal(item, proposalId, root, own));
      return service.evolution(kind, name, project);
    },
    declineVersion: (kind: unknown, name: unknown, proposalId: unknown) => {
      const item = failing(() => evolutionItem(kind, name, root));
      failing(() => declineProposal(item, proposalId, root));
      return service.evolution(kind, name);
    },
    // "Go back to this version" (a new version with its text) and "Restore the original" (version 0).
    revertVersion: (kind: unknown, name: unknown, version: unknown, project?: unknown) => {
      const item = failing(() => evolutionItem(kind, name, root));
      failing(() => revertTo(item, typeof version === 'number' ? version : Number.NaN, root));
      return service.evolution(kind, name, project);
    },
    // "Teach this item something": what the person wants, in their words, for the workspace or only one project.
    // source: where it was taught (an operation's conversation names the operation and the step); Moki settings by default.
    teach: (kind: unknown, name: unknown, text: unknown, project?: unknown, source?: unknown) => {
      const item = failing(() => evolutionItem(kind, name, root));
      const own = typeof project === 'string' && project ? { id: project, dir: projectDir(project) } : undefined;
      const from = typeof source === 'string' && source.trim() ? cleanPrompt(source).slice(0, 300) : 'Moki settings';
      failing(() => learn({ kind: item.kind, name: item.name, text, scope: own ? 'project' : 'workspace', source: from }, root, own));
      return service.evolution(kind, name, project);
    },
    dismissTeaching: (kind: unknown, name: unknown, learningId: unknown, project?: unknown) => {
      const own = typeof project === 'string' && project ? projectDir(project) : undefined;
      if (typeof learningId !== 'string') throw new ServiceError('Unknown learning.');
      dismissLearning(learningId, root, own);
      return service.evolution(kind, name, project);
    },
    // Settings › My AIs and the status bar's Usage: each AI's accounts, the one in use, hiding one, and a new one to sign in to.
    aiAccounts: () => aiAccounts.list(),
    useAiAccount: (tool: unknown, id: unknown) => failing(() => aiAccounts.use(tool, id)),
    hideAiAccount: (tool: unknown, id: unknown, on: unknown) => failing(() => aiAccounts.hide(tool, id, on === true)),
    addAiAccount: (tool: unknown, name: unknown) => failing(() => aiAccounts.add(tool, name)),
    aiAccountStatus: (tool: unknown, id: unknown, refresh: unknown) => failingAsync(() => aiAccounts.status(tool, id, refresh === true)),
    aiAccountLogin: (tool: unknown, id: unknown) => failing(() => aiAccounts.login(tool, id)),
    aiAccountLoginCode: (tool: unknown, id: unknown, code: unknown) => failing(() => aiAccounts.loginCode(tool, id, code)),
    aiAccountLoginCancel: (tool: unknown, id: unknown) => failing(() => aiAccounts.cancelLogin(tool, id)),
    closeChats: () => { conversations.close(); deps.artifactViewer?.close(); return true; },

    // A workspace in a synced folder (Google Drive...): another computer that has it open, and the copies the sync
    // app left when both changed a file. Nothing is locked, merged or deleted without the person's choice.
    workspacePresence: () => otherPresence(workspaceDir(root), machineName()),
    claimWorkspace: () => { clearPresence(workspaceDir(root), String(otherPresence(workspaceDir(root), machineName())?.machine ?? '')); markPresence(workspaceDir(root), machineName()); return true; },
    leaveWorkspace: () => { clearInterval(presence); clearPresence(workspaceDir(root), machineName()); return true; },
    workspaceConflicts: () => findConflicts(workspaceDir(root)),
    // keep 'copy': the copy takes the file's place and the file goes to the trash; keep 'file': the copy goes.
    resolveConflict: async (copy: unknown, keep: unknown) => {
      const dir = workspaceDir(root);
      const hit = findConflicts(dir).find((c) => c.copy === copy);
      if (!hit || (keep !== 'file' && keep !== 'copy')) throw new ServiceError('That conflict is no longer there.');
      if (keep === 'file') { await trash(join(dir, hit.copy)); return true; }
      await trash(join(dir, hit.file));
      renameSync(join(dir, hit.copy), join(dir, hit.file));
      return true;
    },
    removeChat: (project: unknown, id: unknown) => {
      const dir = projectDir(project);
      if (typeof id !== 'string') throw new ServiceError('Unknown conversation.');
      conversations.close(dir, id); removeChat(dir, id); return true;
    },

    openGlobal: (kind: unknown, name: unknown) => {
      if (kind === 'skill') deps.openFolder(globalSkill(name)[0]);
      else if (kind === 'agent') deps.openPath(globalAgent(name));
      else throw new ServiceError('Unknown kind.');
      return true;
    },

    // "Agents for all projects" screen (start screen): read, edit by hand, or ask an AI tool to edit one of ~/.claude/agents.
    globalAgent: (name: unknown) => {
      const file = globalAgent(name);
      const text = readFileSync(file, 'utf8');
      const { body } = parseFrontmatter(text) as { body: string };
      return { name: String(name), description: describe(file), file, text, html: markdownToHtml(body ?? text), ...withContractOf(file) };
    },

    saveGlobalAgent: (name: unknown, text: unknown) => {
      const file = globalAgent(name);
      if (typeof text !== 'string' || text.length > 200_000) throw new ServiceError('Invalid content.');
      const { data } = parseFrontmatter(text) as { data: Record<string, unknown> | null };
      if (typeof data?.name !== 'string' || !data.name.trim() || typeof data.description !== 'string' || !data.description.trim()) {
        throw new ServiceError('Not saved: the file must start with frontmatter (between --- lines) giving the agent a name and a description.');
      }
      writeFileSync(file, text.replace(/\r\n/g, '\n'), 'utf8');
      return true;
    },

    // The AI tool edits only that file and shows the change before saving; nothing here needs a project.
    editGlobalAgent: (name: unknown, req: { prompt?: unknown; tool?: unknown; language?: unknown }) => {
      const file = posix(globalAgent(name));
      const prompt = cleanPrompt(String(req?.prompt ?? '')).slice(0, AGENT_TEXT_LIMIT);
      if (!prompt) throw new ServiceError('Describe what to change in the agent.');
      const tool = String(req?.tool ?? '');
      if (!isTool(tool) || !TOOLS[tool].command) throw new ServiceError('Choose an AI tool installed on this computer.');
      const language = LANGUAGES.includes(String(req?.language)) ? String(req?.language) : 'English';
      const sent = [
        `Edit the agent file ${file} (a Claude Code agent for all projects, in my user folder). This is not a QA activity: no project or run is needed.`,
        `What I want changed: ${JSON.stringify(prompt)}.`,
        'Change only that file and keep its YAML frontmatter valid (name, description and its other fields).',
        'Do not invent rules or data: what my request does not say becomes a question to me. Show me the change and wait for my OK before saving it.',
        `Talk to me in ${language}.`,
      ].join(' ');
      // Windows command lines corrupt accents (see windowsSafePrompt, which needs a project): the request goes to workspace/temporary/.
      let launched = sent;
      if (!TOOLS[tool].clipboard && process.platform === 'win32' && !/^[\x20-\x7e]*$/.test(sent)) {
        const dir = join(root, 'workspace', 'temporary');
        const request = `request-${stamp()}.md`;
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, request), `${sent}\n`, 'utf8');
        launched = `Your request is in the file workspace/temporary/${request} (UTF-8 text). Read it and follow it exactly.`;
      }
      return { ...deps.launch(tool, launched, root), prompt: sent };
    },

    // A skill is removed from every global folder it is in (~/.claude/skills and ~/.agents/skills).
    removeGlobal: async (kind: unknown, name: unknown) => {
      const targets = kind === 'skill' ? globalSkill(name) : kind === 'agent' ? [globalAgent(name)] : null;
      if (!targets) throw new ServiceError('Unknown kind.');
      for (const t of targets) await trash(t);
      if (kind === 'agent') dropGeminiCopy(join(home, '.gemini', 'agents'), String(name));
      return true;
    },

    // The skills and agents the project uses (the project panel's section; projectItems above is what is installed in it). `open`: the file in the app, when it is the project's.
    usedItems: (project: unknown): (ProjectItem & { open?: string })[] => {
      projectDir(project); // unknown projects are refused
      const id = String(project);
      return listProjectItems(id, root, home).map((i) => ({ ...i, ...(i.path && appPathOf(id, i.path) ? { open: appPathOf(id, i.path) } : {}) }));
    },

    // The request for a skill, an agent or files of Context and Notes ({ kind, name } or { kind: 'file', paths }), for a new AI to start with.
    invokePrompt,

    // The same request typed into a running AI terminal of the project: pasted, never submitted.
    invokeItem: (project: unknown, target: unknown, language: unknown, terminalId: unknown) => {
      if (typeof terminalId !== 'string') throw new ServiceError('Choose a running AI terminal in this project.');
      const prompt = invokePrompt(project, target, language);
      if (!deps.pasteRequest?.(String(project), terminalId, prompt)) throw new ServiceError('Choose a running AI terminal in this project.');
      return { prepared: true, prompt };
    },

    invokeInTerminal: (req: LaunchRequest, terminalId: unknown) => {
      if (typeof terminalId !== 'string') throw new ServiceError('Choose a running AI terminal in this project.');
      const prepared = prepareLaunch({ ...req, tool: 'print' });
      if (!deps.pasteRequest?.(prepared.project, terminalId, prepared.prompt)) throw new ServiceError('Choose a running AI terminal in this project.');
      return { prepared: true, prompt: prepared.prompt };
    },
    chatRequest: (req: LaunchRequest) => ({ prompt: prepareLaunch({ ...req, tool: 'print' }).prompt }),

    // ---------------------------------------------------------- routines

    listRoutines: () => listProjects(root).flatMap((id) => listRoutineFiles(root, id).filter((r) => !r.archived).map((r) => ({ ...r, projectName: projectSummary(id, root).name }))),
    routineActivity: () => {
      const rows = listProjects(root).flatMap((project) => listRoutineFiles(root, project).map((routine) => {
        syncExecutions(root, project, routine.id, routineHooks());
        const labels = { routineName: routine.name, projectName: projectSummary(project, root).name };
        return {
          executions: listExecutions(root, project, routine.id).map((e) => ({ ...e, ...labels })),
          proposals: listProposals(root, project, routine.id).map((p) => ({ ...p, ...labels })),
        };
      }));
      return { executions: rows.flatMap((r) => r.executions).sort((a, b) => b.startedAt.localeCompare(a.startedAt)), proposals: rows.flatMap((r) => r.proposals).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) };
    },
    routine: (project: unknown, id: unknown) => {
      projectDir(project);
      const routine = failing(() => readRoutine(root, String(project), String(id ?? '')));
      syncExecutions(root, String(project), routine.id, routineHooks());
      return { routine, executions: listExecutions(root, String(project), routine.id), proposals: listProposals(root, String(project), routine.id) };
    },
    saveRoutine: (project: unknown, raw: unknown) => {
      projectDir(project);
      return failing(() => saveRoutineOf(root, String(project), raw, operationAgents()));
    },
    setRoutineEnabled: (project: unknown, id: unknown, enabled: unknown) => {
      projectDir(project);
      return failing(() => setEnabled(root, String(project), String(id ?? ''), enabled === true));
    },
    duplicateRoutine: (project: unknown, id: unknown) => {
      projectDir(project);
      return failing(() => duplicateRoutine(root, String(project), String(id ?? ''), operationAgents()));
    },
    archiveRoutine: (project: unknown, id: unknown) => {
      projectDir(project);
      return failing(() => archiveRoutine(root, String(project), String(id ?? '')));
    },
    deleteRoutine: (project: unknown, id: unknown) => {
      projectDir(project);
      failing(() => deleteRoutine(root, String(project), String(id ?? '')));
      return true;
    },
    runRoutine: (project: unknown, id: unknown) => {
      projectDir(project);
      return runRoutine(root, String(project), String(id ?? ''), 'manual', routineHooks());
    },
    tickRoutines: () => tick(root, routineHooks()),
    // The update report of one check: each item that changed, field by field, before and after.
    routineReport: (project: unknown, routineId: unknown, executionId: unknown) => {
      projectDir(project);
      return failing(() => readReport(root, String(project), String(routineId ?? ''), String(executionId ?? '')));
    },
    // The report as Markdown in the project's temporary/ (deleted with it once the AI is done), for the update activity
    // to read. Returns its path inside the project.
    routineReportFile: (project: unknown, routineId: unknown, executionId: unknown) => {
      const dir = projectDir(project);
      const report = failing(() => readReport(root, String(project), String(routineId ?? ''), String(executionId ?? '')));
      const rel = `temporary/routine-update-${report.id}.md`;
      mkdirSync(join(dir, 'temporary'), { recursive: true });
      writeFileSync(join(dir, ...rel.split('/')), reportMarkdown(report), 'utf8');
      return rel;
    },
    decideProposal: (project: unknown, routineId: unknown, proposalId: unknown, result: unknown) => {
      projectDir(project);
      const decision = result === 'approved' || result === 'rejected' || result === 'deferred' ? result : '';
      if (!decision) throw new ServiceError('Choose approve, reject or defer.');
      return failing(() => decideProposal(root, String(project), String(routineId ?? ''), String(proposalId ?? ''), decision));
    },
    routineSettings: () => settingsOf(root),
    saveRoutineSettings: (raw: unknown) => saveRoutineSettings(root, raw),
    notifications: () => notesOf(root),
    systemNotifications: () => systemNotesOf(root),
    readNotifications: (ids: unknown) => readNotes(root, ids === 'all' ? 'all' : Array.isArray(ids) ? ids.map(String) : []),
    dismissNotifications: (ids: unknown) => dismissVisibleNotes(root, ids === 'all' ? 'all' : Array.isArray(ids) ? ids.map(String) : []),

    launch: (req: LaunchRequest) => {
      const { project, dir, files, run, shared, references, prompt, tool, def } = prepareLaunch(req);
      const t = TOOLS[tool];
      if (t.print || t.chat) {
        const upload = t.chat ? [
          join(root, 'dist', 'chat', 'quality-agents-all.md'), join(dir, 'project.json'),
          ...[join(dir, 'context', 'index.md'), join(dir, 'plan.json')].filter((f) => existsSync(f)), // blank projects start without context/
          ...(run ? [join(dir, 'runs', run, 'state.json')] : []), ...files.map((f) => resolve(root, f)),
          ...shared.flatMap((s) => s.paths.map((p) => resolve(root, p))), ...references.map((p) => resolve(root, p)),
        ] : [];
        return { opened: false, prompt, upload, bundleReady: existsSync(join(root, 'dist', 'chat', 'quality-agents-all.md')) };
      }
      const sent = t.clipboard ? prompt : windowsSafePrompt(prompt, project, root);
      const effort = def.effort && t.effort ? t.effort(def.effort) : []; // the activity's effort, in this tool's own flag
      return { ...launchWithPlugins(tool, sent, project, [...mcpLaunch(tool, project), ...effort]), prompt };
    },

    // The Configurador (desktop/configurator.ts): what the workspace has now, for the AI to reuse names and ids.
    configSnapshot: (project: unknown): ConfigSnapshot => {
      const id = typeof project === 'string' && project ? project : '';
      const info = id ? projectSummary(id, root) : null;
      return {
        project: info ? { id, name: info.name, description: info.description ?? '', tags: info.tags ?? [] } : null,
        projects: listProjects(root).map((p) => ({ id: p, name: projectSummary(p, root).name })),
        agents: listAgents(root).map((a) => ({ name: a.name, description: a.description.slice(0, 160) })),
        skills: listSkills(root).map((s) => s.name),
        activities: listActivities(root, id || undefined).map((a) => ({ id: a.id, label: a.label })),
        operations: listOperations(root).map((o) => ({ id: o.id, name: o.name })),
        routines: id ? listRoutineFiles(root, id).filter((r) => !r.archived).map((r) => ({ id: r.id, name: r.name })) : [],
        mcp: (id ? enabledServers(id, root) : listServers(root)).filter((s) => s.id !== MOKI_SERVER).map((s) => ({ id: s.id, name: s.name, access: s.access, tools: [] })),
        templates: listTemplates(root).map((t) => ({ id: t.id, name: t.name, baseFile: Boolean(t.model) })),
        tags: listTags(root).map((t) => ({ id: t.id, name: t.name })),
      };
    },
    // Applies the steps the person kept checked, one by one, through the same calls the Settings screens use.
    // A step that fails does not stop the others; each result says what happened.
    configApply: async (project: unknown, raw: unknown): Promise<{ title: string; ok: boolean; message: string }[]> => {
      const id = typeof project === 'string' && project ? project : '';
      if (id) projectDir(id);
      const steps = readConfigPlan(JSON.stringify({ steps: Array.isArray(raw) ? raw : [] }), Boolean(id)).steps;
      const out: { title: string; ok: boolean; message: string }[] = [];
      for (const step of steps) {
        const d = step.data;
        try {
          if (step.kind === 'routine') { const r = service.saveRoutine(id, d); out.push({ title: step.title, ok: true, message: r.routine.name }); }
          else if (step.kind === 'activity') { const a = service.saveActivity(d); out.push({ title: step.title, ok: true, message: a.label }); }
          else if (step.kind === 'agent') {
            const made = service.createScopeAgent(id, { name: String(d.name ?? ''), description: String(d.description ?? ''), skills: Array.isArray(d.skills) ? d.skills.map(String) : [], scope: d.scope === 'global' ? 'global' : 'project' } as ScopeAgentRequest);
            out.push({ title: step.title, ok: true, message: made.name });
          } else if (step.kind === 'template') {
            const style = (d.style && typeof d.style === 'object' ? d.style : {}) as Record<string, unknown>;
            const t = service.saveTemplate({ name: d.name, tags: d.tags, style });
            out.push({ title: step.title, ok: true, message: t.name });
          } else if (step.kind === 'mcp') {
            const { env: _env, headers: _headers, ...safe } = d; // secrets are added by the person, never by the AI
            const s = service.saveMcpServer({ ...safe, id: undefined });
            out.push({ title: step.title, ok: true, message: s.name });
          } else if (step.kind === 'tag') { const t = service.saveTag({ name: d.name, description: d.description }); out.push({ title: step.title, ok: true, message: t.name }); }
          else if (step.kind === 'project') {
            if (typeof d.description === 'string') service.setProjectDescription(id, d.description);
            if (Array.isArray(d.tags)) service.setProjectTags(id, d.tags.map(String));
            out.push({ title: step.title, ok: true, message: projectSummary(id, root).name });
          }
        } catch (e) {
          out.push({ title: step.title, ok: false, message: e instanceof Error ? e.message : String(e) });
        }
      }
      return out;
    },
  };
  return service;
}

export type Service = ReturnType<typeof createService>;

export type CallResult = { ok: true; value: unknown } | { ok: false; error: string };

// One request from the UI (desktop qa:call, VS Code webview message): only names of service methods run.
export async function callService(service: Service, method: unknown, args: unknown): Promise<CallResult> {
  if (typeof method !== 'string' || !Object.hasOwn(service, method)) return { ok: false, error: 'Unknown action.' };
  try {
    const fn = service[method as keyof Service] as (...a: unknown[]) => unknown;
    return { ok: true, value: await fn(...(Array.isArray(args) ? args : [])) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
