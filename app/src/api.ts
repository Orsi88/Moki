import type { HtmlAnchor, HtmlComment, HtmlCommentChange } from '../../scripts/lib/html-comments.ts';
import type { CodeAnchor, CodeComment, CodeCommentChange, CodeNote } from '../../scripts/lib/code-comment-types.ts';
export type { CodeAnchor, CodeComment, CodeCommentChange, CodeNote } from '../../scripts/lib/code-comment-types.ts';
import type { DiagramKind, DiagramSettings, DiagramRenderResult, DiagramAnchor, DiagramComment, DiagramCommentChange, DiagramViewState } from '../../scripts/lib/diagram-types.ts';
export type { DiagramKind, DiagramSettings, DiagramRenderResult, DiagramAnchor, DiagramComment, DiagramCommentChange, DiagramViewState } from '../../scripts/lib/diagram-types.ts';
import type { WordDocument, WordChange, WorkbookInfo, SheetChange, DeckNotes, SlideChange } from '../../scripts/lib/office-types.ts';
import type { Marker } from '../../scripts/lib/marker-labels.ts';
import type { Issue, LabModel } from '../../scripts/lib/lab/model.ts';
import type { LabManifest } from '../../scripts/lib/lab/store.ts';
export type { LabManifest };
export interface LabOpen { manifest: LabManifest; model: LabModel; issues: Issue[]; state: Record<string, unknown>; versions: { version: number; at: string; note: string }[] }
export type { Marker } from '../../scripts/lib/marker-labels.ts';
// Client for the desktop app's main process (see desktop/preload.ts and
// desktop/service.ts). Every call goes through one validated IPC channel.

import { lang, t } from './i18n';

// A project's default (project.json defaults): several of each kind may be set.
// A quick assistant of a note (desktop/note-assist.ts): the answer, or what went wrong ('no-tool': neither Claude Code nor Codex).
export type { NoteHelper } from './note-assist';
import type { NoteHelper } from './note-assist';
// Hudson's plan for the files the runs left (desktop/hudson.ts): each file with an action the person approves.
export type OrganizeAction = 'context' | 'rename' | 'delete' | 'keep';
export interface OrganizeCandidate { path: string; size: number; run: string; title: string; status: string; deliverable: boolean; preview: string }
export interface OrganizeStep { path: string; do: OrganizeAction; name?: string; why: string }
// The Configurador's plan (desktop/configurator.ts): steps the person checks before Moki applies them.
export type ConfigKind = 'routine' | 'activity' | 'agent' | 'template' | 'mcp' | 'tag' | 'project';
export interface ConfigStep { kind: ConfigKind; title: string; why: string; data: Record<string, unknown> }
export interface ConfigPlanAnswer { plan?: { steps: ConfigStep[]; questions: string[]; answer: string }; tool?: string; error?: string }
export interface HudsonPlan { files?: OrganizeCandidate[]; plan?: OrganizeStep[]; tool?: string; error?: string }
export interface NoteAssistResult { answer?: string; tool?: string; error?: string }
export interface ProjectDefault { kind: 'activity' | 'agent' | 'skill' | 'operation'; id: string }
export interface ProjectSummary {
  id: string; name: string; description: string; onboardingStatus: string; deliverableLanguage: string; runs: number; openRuns: number;
  repository: string; // folder linked to the project ('' when none)
  linkElsewhere?: { path: string; machine: string }; // linked on another computer only (a workspace in a synced folder)
  linkedSkills: string[]; // global skills this project uses, by name
  starter: Starter;
  tags: string[]; // tag ids
  plugins: string[]; // app plugins turned on for this project (caveman, superpowers)
  defaults: ProjectDefault[]; // what an AI opened in the project without a choice starts with
  startInstructions: string; // sent with that start only
  cleanOutputsAfterContext: boolean; // a finished run's outputs/ go to the trash once its deliverables are in context/
  notify: boolean; // notices about this project (chat answers, activities, operation steps)
  pinnedActivities: string[]; // activities pinned to this project's panel (the pin, not the workspace's star)
}
// A tag shares context between projects: the context of the projects with it and the files marked with it.
export interface Tag { id: string; name: string; color: string; description: string }
export interface SharedSource { project: string; name: string; whole: boolean; paths: string[] }
export interface FileHit { project: string; projectName: string; path: string; snippet: string; line: number; tags: string[] }
// A copy a sync app (Google Drive...) left next to a workspace file both computers changed (desktop/workspace-sync.ts).
export interface SyncConflict { file: string; copy: string; fileAt: string; copyAt: string }
export type FolderOffer = { folder: string; name: string; project?: ProjectSummary };
export interface SearchResult { projects: ProjectSummary[]; files: FileHit[]; truncated: boolean }
export interface ContextChoice { own: string[]; shared: { tag: Tag; sources: SharedSource[] }[] }
// A workspace, like an Obsidian vault: a folder with its own projects, tags and settings.
// busy: an answer is still coming or a terminal is still open there (it keeps running after switching workspace).
export interface WorkspaceInfo { id: string; name: string; path: string; isDefault: boolean; missing: boolean; projects: number; busy?: boolean }
// How a new project starts: with the QA context files, or blank (the AI interviews and proposes a plan).
export type Starter = 'qa' | 'blank' | 'minimal';
// The AI's recommendation for a blank project (plan.json), reviewed in "Set up project".
export interface Plan {
  approved: boolean; skills: string[]; agents: string[]; searchSkills: string[];
  contextFiles: { path: string; contains: string }[];
  folders: { path: string; contains: string }[];
}
export interface SkillInfo { name: string; status: string; description: string }
export type ToolKind = 'terminal' | 'editor' | 'chat' | 'print';
export interface ToolInfo {
  id: string; label: string; hint: string; command: string; kind: ToolKind; available: boolean; installable?: boolean;
  docs?: string; download?: string; mokiExtension?: '' | 'supported' | 'unverified'; // install instructions; editors: download page, Moki extension
  effort?: boolean; // takes an activity's effort level
}
// Settings › My AIs: where a tool is, its version and, in an editor, the Moki extension's version ('' = unknown or none).
export interface AiToolStatus { id: string; available: boolean; path: string; version: string; extension: string }
// An activity (scripts/lib/activities.ts): the app's own (moki), one that comes with Moki (builtin) or the person's (library).
export type ActivityTarget =
  | { kind: 'prompt' }
  | { kind: 'skills'; names: string[] }
  | { kind: 'moki' | 'skill' | 'agent' | 'workflow' | 'operation'; name: string };
export interface ActivityInfo {
  id: string; label: string; hint: string; skill: string; skills: string[]; needsFiles: boolean; available: boolean; status: string;
  category: string; source: 'moki' | 'builtin' | 'library'; target: ActivityTarget; files: 'required' | 'optional' | 'none'; note: string; tags: string[]; favorite: boolean;
  effort: '' | 'low' | 'medium' | 'high' | 'max'; // '' = the AI tool's default
}
export interface ActivityDetail extends ActivityInfo { template: string; path: string }
export type FavoriteKind = 'activities' | 'agents' | 'operations' | 'templates' | 'skills';
export interface ActivityDraft { id?: string; label: string; description: string; category: string; kind: string; target: string; skills?: string[]; files: string; note: string; tags: string[]; template: string; effort?: string }
// The activity's chosen role or procedures, for badges and search in the renderer.
export const activityTargetLabel = (target: ActivityTarget): string => target.kind === 'prompt' ? t('Text only')
  : target.kind === 'skills' ? target.names.join(', ') : target.name;
// "Open with" (Excel, Word and PDF files): the programs the system offers; dialog = the system shows its own list instead (Windows).
export interface OpenWithApps { dialog: boolean; apps: { id: string; name: string; isDefault: boolean }[] }
// PDF comments and page edits, written by PdfCraft (desktop/pdfcraft.ts). Quads: 8 numbers, points from the page's top-left.
export interface PdfComment { id: string; page: number; type: string; author: string | null; contents: string | null; color: string | null; rect: number[] | null; replies: PdfComment[] }
export interface PdfMark { page: number; quads: number[][] }
// What merging a project into another changes (desktop/project-merge.ts).
export interface MergePlan {
  files: number; runs: number; identical: number; dropped: number; appended: string[];
  renamed: { from: string; to: string }[]; context: { from: string; to: string }[];
}
export interface PdfNote { id: string; after: number; note: { path: string } | { loose: string }; height?: number; color?: string }
export type PdfChange =
  | { op: 'highlight'; page: number; find: string; all: boolean; contents?: string; color: string }
  | { op: 'highlight'; marks: PdfMark[]; contents?: string; color: string; area?: boolean }
  | { op: 'reply'; id: string; text: string }
  | { op: 'edit'; id: string; contents: string }
  | { op: 'delete'; id: string }
  | { op: 'rotate-pages'; pages: number[]; degrees: 90 | 180 | 270 }
  | { op: 'delete-pages'; pages: number[] }
  | { op: 'move-page'; page: number; to: number }
  | { op: 'insert-blank'; at: number }
  | { op: 'set-info'; title: string; author: string }
  | { op: 'draw'; shapes: PdfShape[] };
// A drawing on a page (desktop/pdfcraft.ts): points from the page's top-left as displayed, in PDF points.
export type PdfDrawKind = 'pen' | 'marker' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'text';
export interface PdfShape { kind: PdfDrawKind; page: number; points: number[][]; color: string; width: 1 | 2 | 3; text?: string }
export interface CraftOption { file: string; size: number; url: string }
export interface CraftDownloadInfo { id: string; label: string; tag: string; page: string; options: CraftOption[] } // options[0] is the recommended file
export interface InboxFile { name: string; size: number; modified: string }
export interface OpenRun { id: string; status: string; currentStep: string }
// activity: the activity the request came from (null: a request made directly to the AI); scenario: the words of its slug.
export interface RunOrigin { activity: { id: string; label: string } | null; scenario: string }
export interface ActivityRun extends OpenRun, RunOrigin { skill: string; workflow: string }

export interface TreeNode {
  name: string; path: string; type: 'dir' | 'file'; size?: number; mtime?: number; children?: TreeNode[];
  files?: number; // a large folder: how many files it has (opened as a folder view, not listed in the tree)
  partial?: boolean; // the tree's size limit was reached before this folder's content
  run?: { status: string; skill: string; currentStep: string; title?: string } & RunOrigin;
  mcp?: string; // MCP server row: where it is configured
  linked?: string; // a linked folder (path "@folder" for the main one, "@<name>" for the others, shown live): its full path
  away?: string; // a linked folder not on this computer: the computer it was linked on ('' when unknown)
  mainFolder?: boolean; // the main linked folder: the AI starts there
}

export type FileContent =
  | { kind: 'markdown'; path: string; text: string; html: string; editable: boolean }
  | { kind: 'diagram'; path: string; text: string; diagram: DiagramKind; editable: false; version: string }
  | { kind: 'drawing'; path: string; text: string }
  | { kind: 'text'; path: string; text: string; editable: boolean }
  | { kind: 'code'; path: string; text: string; language: string } // source code: read-only, with its colors; changed in the IDE
  | { kind: 'json'; path: string; text: string }
  | { kind: 'html'; path: string; text: string; url?: string } // shown rendered, read-only
  | { kind: 'docx'; path: string; html: string; version?: string; document?: WordDocument }
  | { kind: 'xlsx'; path: string; version?: string; workbook?: WorkbookInfo; sheets: {
    name: string; hidden: boolean; drawing: boolean; rows: (string | { n: string })[][]; truncated: boolean;
    merges: number[][]; widths: number[]; hiddenRows: number[]; hiddenCols: number[]; align: Record<string, { h?: string; v?: string; wrap?: boolean }>;
  }[] }
  // No bytes: the view loads `url` (moki-file://<token>/, granted to this window by the main process). size and mtime
  // (last change, ms) come from one stat and are what the tree's are compared with.
  | { kind: 'image'; path: string; url: string; size: number; mtime: number }
  | { kind: 'video'; path: string; url: string; size: number; mtime: number }
  | { kind: 'pdf'; path: string; url: string; size: number; mtime: number }
  | { kind: 'slides'; path: string; url: string; size: number; mtime: number } // drawn slide by slide by SlidesView
  | { kind: 'binary'; path: string; size: number; openable: boolean; reason?: string; legacy?: 'doc' | 'xls' };

export interface RunState {
  id: string; status: string; currentStep?: string; skill?: string; workflow?: string; createdAt?: string; updatedAt?: string;
  operation?: { id: string; name: string };
  completedSteps?: string[];
  pending?: { id: string; description: string; owner?: string }[];
  approvals?: { step: string; decision: string; by?: string; at: string; notes?: string }[];
  inputs?: { path: string; description?: string }[];
  artifacts?: string[];
}

// What an agent needs and delivers, the MCP servers it uses and its default AI tool (multi-agent operations chain agents through it).
export interface AgentMcp { name: string; mode: 'read' | 'execute' | string }
export interface AgentContract { inputs: string[]; outputs: string[]; outcomes?: string[]; mcps: AgentMcp[]; ai: string }
export const emptyContract = (): AgentContract => ({ inputs: [], outputs: [], outcomes: [], mcps: [], ai: '' });

// Multi-agent operations (scripts/lib/operations.ts): agents in one line, linked by arrows.
export type Gate = 'auto' | 'approval';
export interface OperationStep { id: string; agent: string; x: number; y: number; role?: string } // role: what it does here ("" = the lane under it)
// when: the result of the step before that leads here ('' = always, or otherwise when other arrows hold results).
export interface OperationLink { from: string; to: string; gate: Gate | string; map: Record<string, string>; when?: string }
export interface CheckMessage { text: string; params: Record<string, string> } // English with {placeholders}, translated with t()
export interface OperationCheck {
  errors: CheckMessage[]; warnings: CheckMessage[]; start: string; order: string[];
  initialInputs: { step: string; agent: string; input: string }[]; approvals: string[];
}
export interface OperationLane { id: string; name: string; color: string; width: number } // a coloured band of the board (visual only)
export interface OperationDraft { id?: string; name: string; description: string; start?: string; maxRounds?: number; lanes: OperationLane[]; steps: OperationStep[]; links: OperationLink[] }
export interface Operation extends OperationDraft { id: string; check: OperationCheck }
export interface OperationAgent extends AgentContract { key: string; name: string; source: 'library' | 'global'; description: string; access: string }

// An operation in a project: started from its plan, then run step by step (scripts/lib/operation-runs.ts).
export interface OperationPlanStep { id: string; agent: string; role: string; description: string; ai: string; mcps: AgentMcp[]; gate: string; outputs: string[] }
export interface OperationPlan { operation: Operation; steps: OperationPlanStep[]; mcpsByTool: Record<string, string[] | null>; inbox: string[] }
export interface OperationAnswer { step: string; input: string; text: string; files: string[] }
// A run: its steps (agents), and each time one ran (a visit: "s2", then "s2-2" when a loop brought it back).
// x, y and the run's lanes: the board as it was when the run started (older runs have none).
export interface OperationRunStep { id: string; agent: string; name: string; inputs: string[]; outputs: string[]; outcomes: string[]; executes: string[]; lane: string; ai: string; x?: number; y?: number; role?: string }
export type VisitStatus = 'awaiting-approval' | 'ready' | 'running' | 'done' | 'failed' | 'cancelled';
export interface OperationVisit {
  slot: string; step: string; round: number; from: string; gate: string; map: Record<string, string>; status: VisitStatus;
  outcome?: string; question?: string; terminal?: string; startedAt?: string; finishedAt?: string; handoff?: boolean; missing?: string[];
  error?: string; attempts?: number; notes?: string;
  live?: boolean; // running, with its terminal open in this session
  activityAt?: number; // running: when it last showed life (its terminal printed, or it wrote a file), in ms
}
export type OperationChatKind = 'started' | 'question' | 'answer' | 'done' | 'waiting' | 'approved' | 'arrived' | 'rejected' | 'decision' | 'decided'
  | 'failed' | 'retried' | 'reopened' | 'accepted' | 'paused' | 'resumed' | 'ended' | 'cancelled' | 'log';
export interface OperationChatMessage { at: string; kind: OperationChatKind; slot?: string; text?: string; files?: string[] }
export interface OperationDecision { kind: 'path' | 'limit'; from: string; outcome?: string; options: { to: string; when: string }[] }
export interface OperationRun {
  id: string; project: string; operation: { id: string; name: string }; status: string; currentStep: string;
  createdAt: string; updatedAt: string; paused: boolean; ended: boolean; maxRounds: number;
  steps: OperationRunStep[]; visits: OperationVisit[]; decision: OperationDecision | null; artifacts: string[];
  links: OperationLink[]; lanes?: OperationLane[];
  approvals: { step: string; decision: string; at: string; notes?: string }[];
  canRedo?: boolean; events?: string[]; // whether rejecting can send the work back; the last lines of its log
  chat?: OperationChatMessage[]; // its conversation: what happened, what the agent asked, what you answered or decided
  files?: { slot: string; path: string }[]; // every file it delivered (runs/<id>/outputs/<slot>/<file>), to pick the final one
}

export interface AgentInfo extends AgentContract {
  name: string; description: string; category: string; skills: string[]; access: string; version: string; status: string;
  basedOn: string; source: 'builtin' | 'custom'; path: string; usable: boolean;
}
export interface AgentDetail extends AgentInfo { text: string; html: string; body: string }
/** What the page of one of your agents saves at once. */
export interface AgentProfile { description: string; body: string; skills: string[]; contract: AgentContract }
export interface Category { id: string; label: string; description: string; source: 'builtin' | 'custom' }

// How generated PDF, Word and Excel files look (scripts/lib/doc-style.mjs). Texts may use
// {project}, {title}, {date}, {page}, {pages}.
// Tags say which projects an item applies to (scripts/lib/tags.mjs): none = every project,
// "project:<id>" = that project, any other = the projects that carry it.
// How a workspace item reaches one project (scripts/lib/tags.mjs reachOf): no tag, a tag the project carries (named), its own tag, or not at all.
export interface Reach { state: 'all' | 'shared' | 'own' | 'off'; via?: string }
export interface ProjectLinks {
  agents: Record<string, Reach>;
  activities: (Reach & { id: string; name: string })[];
  templates: (Reach & { id: string; name: string; inUse: boolean; chosen: boolean })[];
  mcp: { id: string; name: string; state: 'all' | 'own' | 'off' }[];
}
export interface TagCatalog { tags: Tag[]; projects: { id: string; project: string; name: string; tags: string[] }[] }
// A template (Settings › Templates): a named document style and the projects it applies to.
export interface DocumentTemplate {
  id: string; name: string; tags: string[]; style: DocumentStyle;
  model: { file: string; name: string; format: string; size: number; uploadedAt: string } | null; // a base file the AI follows
  guidance: string; // what the AI should keep from the base file
  appliesTo: string[]; usedBy: string[]; defaultOf: string[]; // project ids
}
export interface DocumentStyle {
  font: { family: string; size: number; color: string; align: 'left' | 'justify' };
  accent: string;
  table: { header: string; headerText: string; border: string };
  background: string;
  header: { left: string; center: string; right: string; logo: string; logoSide: 'left' | 'right' };
  footer: { left: string; center: string; right: string };
  watermark: { text: string; color: string; opacity: number };
}
export const DOCUMENT_FONTS = ['Calibri', 'Arial', 'Segoe UI', 'Helvetica', 'Verdana', 'Tahoma', 'Georgia', 'Times New Roman', 'Cambria', 'Garamond', 'Consolas'];

export interface LaunchRequest { project: string; activity: string; tool: string; files: string[]; note: string; language: string; run?: string; agent?: string; skill?: string; exclude?: string[]; trackingId?: string; context?: string[] }
export interface LaunchResult { opened: boolean; message?: string; copied?: boolean; prompt: string; upload?: string[]; bundleReady?: boolean; terminal?: TerminalRef }
export interface TerminalRef { id: string; title: string; tool?: string }
export interface ChatMessage { role: 'user' | 'assistant'; text: string; at: string; tools?: { name: string; summary: string; ok?: boolean }[]; error?: string; label?: string; attachments?: string[]; labs?: string[] }
// A file named in a chat (desktop/chat-files.ts): its path in the project and whether it can be opened.
export interface ChatFile { ref: string; path: string; name: string; status: 'ok' | 'missing' | 'other-project' | 'outside'; image: boolean }
// queue: messages written while an answer was coming (desktop/chat-conversations.ts); queuePaused: waiting for Continue.
export interface QueuedMessage { id: string; text: string; at: string; label?: string; attachments?: string[] }
export interface ChatRecord { id: string; tool: string; model?: string; sessionId?: string; title: string; created: string; updated: string; messages: ChatMessage[]; queue?: QueuedMessage[]; queuePaused?: boolean }
export interface ChatState { record: ChatRecord; busy: boolean; error?: string }
export interface ArtifactStatus { url: string; loading: boolean; error: string }
export type Invocation = { kind: 'activity' | 'agent' | 'skill' | 'operation'; id: string; label: string };
export interface LaunchPreset { activity?: string; run?: string; skipActivity?: boolean; tool?: string; agent?: string; skill?: string; startAtTool?: boolean; terminal?: TerminalRef }

// Skills & agents dialog: skills installed from the SkillMD registry and Claude Code agents, per project or for all projects.
export interface RegistrySkill {
  slug: string; title: string; description: string; category: string; verified: boolean; verdict: string | null; rating: number; installs: number;
}
export interface SkillSearchPage { items: RegistrySkill[]; page: number; pages: number; total: number; capped: boolean }
export interface InstallResult { name: string; files: number; folders: string[]; unverified: string[]; backup?: string }
export type SkillScope = 'project' | 'global';
// Where an upload goes: a scope, or 'bring' (a project's settings: into the workspace, linked to the project).
export type UploadTarget = SkillScope | 'bring';
// Upload of skills, agents and activities from a .claude folder, a .zip or a .md (desktop/claude-import.ts). reason: why an item cannot be installed.
export type UploadBlock = 'invalid-name' | 'no-skill-md' | 'no-description' | 'secret' | 'moki-name' | 'installed' | 'invalid-activity' | 'duplicate';
export interface UploadItem {
  kind: 'skill' | 'agent' | 'activity'; name: string; from?: string; description: string; files: number; bytes: number; discarded: string[];
  blocked?: { reason: UploadBlock; detail?: string; file?: string };
}
export interface UploadPreview {
  items: UploadItem[]; ignored: { path: string; reason: 'config' | 'symlink' | 'other' }[];
  skillsFolders: string[]; agentsFolder: string; linked: string;
}
export interface ScopeAgents { skills: string[]; builtin: { name: string; description: string }[]; agents: string[]; folder: string; agentsFolder: string }
export interface ScopeAgentRequest { name: string; description: string; skills: string[]; scope: SkillScope; contract?: AgentContract }
export interface ProjectItems {
  skillsFolder: string; agentsFolder: string;
  skills: { name: string; description: string }[];
  agents: { name: string; description: string; contract?: AgentContract }[];
}
// The skills and agents a project uses (the project panel's section): its own, the global ones it links and Moki's tagged for it.
export interface UsedItem {
  kind: 'skill' | 'agent'; name: string; scope: 'project' | 'global' | 'moki'; description: string;
  default?: boolean; missing?: boolean; open?: string; // open: the file, in the project's own tree, when it is inside the project
}
// What ▶ and "Use in the terminal" send: a skill or agent by name, or files of Context and Notes by path; the service writes the request.
export type InvokeTarget = { kind: 'skill' | 'agent'; name: string } | { kind: 'file'; paths: string[] };
export interface GlobalItems {
  skills: { name: string; description: string; folders: string[]; linkedBy: string[] }[];
  agents: { name: string; description: string; file: string; contract?: AgentContract }[];
}
export interface GlobalAgentDetail { name: string; description: string; file: string; text: string; html: string; contract?: AgentContract }
// Status bar (desktop/usage.ts): plan usage of the AI tools and memory of the computer, of Moki and, apart, of each project's terminals.
export interface PlanUsage { tool: 'claude' | 'codex'; label: string; windows: { label: string; percent: number; resetsAt: number | null }[]; state: 'ok' | 'signed-out' | 'expired' | 'unavailable'; error?: string }
export interface Usage {
  plans: PlanUsage[];
  // bytes is the figure of the bar (kind: 'pss' on Linux, 'private' on Windows, 'rss' elsewhere); rssBytes / appRss are always the RSS.
  // app: Moki itself (appGroups: by role); tools: the terminal tabs (shells and AI tools), listed in projects. A session is one terminal tab.
  memory: {
    total: number; used: number; app: number; appRss: number; kind: 'pss' | 'private' | 'rss';
    appGroups: { kind: 'main' | 'window' | 'notes' | 'search' | 'gpu' | 'other'; bytes: number; count: number }[];
    tools: number;
    projects: { project: string; bytes: number; rssBytes: number; sessions: { id: string; bytes: number; rssBytes: number }[] }[];
  };
}

// MCP Manager (scripts/lib/mcp.ts): one catalog per workspace; each server is global (projects: []) or for the projects listed.
export interface McpServer {
  id: string; name: string; description: string; transport: 'stdio' | 'http';
  command: string; args: string[]; url: string; env: Record<string, string>; headers: Record<string, string>;
  oauth?: { clientId: string; callbackPort?: number }; // http: the OAuth client Claude Code signs in with
  access: 'read' | 'execute'; enabled: boolean; projects: string[];
}
export interface McpProbe { at: string; ok: boolean; tools: { name: string; description: string }[]; server?: string; error?: string; ms: number }
export interface McpEntry extends McpServer { status: McpProbe | null; usedBy: string[] } // usedBy: the projects it is given to now

// window.qa: desktop/preload.ts in the desktop app.
export interface Bridge {
  query?: string; // the page parameters, when the host cannot put them in the URL (VS Code webview)
  call(method: string, ...args: unknown[]): Promise<{ ok: true; value: unknown } | { ok: false; error: string }>;
  onChatShortcut?: (callback: (key: 'chat' | 'call') => void) => () => void;
  onChatChanged?: (callback: (project: string, id: string) => void) => () => void;
  onNotice?: (callback: (notice: unknown) => void) => () => void; // app/src/notices.ts
  showMain?: () => void; // a notice was clicked: the main window comes to the front
  // app/src/voice.ts: a Whisper model for the microphone, ready or downloaded once the person agreed (desktop/voice-models.ts).
  voiceModel?: (action: 'status' | 'download', model: string) => Promise<{ ok: true; value: { ready: boolean; size: number } } | { ok: false; error: string }>;
  onVoiceProgress?: (callback: (p: { model: string; done: number; total: number }) => void) => () => void;
  filePath(file: File): string;
  watch(project: string | null): Promise<boolean>;
  onChanged(callback: (project: string) => void): () => void;
  openLink(url: string): Promise<void>;
  setZoom?(factor: number): void; // the zoom of this window
  noteAssist?(request: { id: string; helper: NoteHelper; text: string; prefer: string; language: string }): Promise<NoteAssistResult>;
  noteAssistCancel?(id: string): Promise<void>;
  hudsonPlan?(request: { id: string; project: string; prefer: string; language: string }): Promise<HudsonPlan>;
  configPlan?(request: { id: string; project: string | null; request: string; prefer: string; language: string }): Promise<ConfigPlanAnswer>;
  usage?(refresh: boolean): Promise<Usage | null>;
  openNoteWindow(target: { project?: string | null; path?: string | null; loose?: string | null; theme?: string }): Promise<boolean>;
  emojiPanel?: () => Promise<boolean>; // the system's emoji picker for the focused field (false where there is none)
  openSearchWindow?(): Promise<boolean>;
  closeSearchWindow?(): void;
  searchOpen?(project: string, path: string): void;
  notesChanged(): void;
  onNotesChanged(callback: () => void): () => void;
  noteMax(): void;
  onNotebookOpen?(callback: (target: { project: string | null; path: string | null; loose: string | null }) => void): () => void;
  showTerminal?(project: string, terminal: TerminalRef): void;
  openInMain?(project: string, path: string): void;
  onShowTerminal?(callback: (project: string, terminal: TerminalRef) => void): () => void;
  onOpenInMain?(callback: (project: string, path: string) => void): () => void;
  onOpenRoutine?(callback: (target: RoutineTarget) => void): () => void;
  onOpenFolder?(callback: () => void): () => void;
  term?: { // absent in VS Code, where the AI tools open in VS Code's own terminals
    // tool '' = the user's shell; a project brings its plugins and, unless plain, its defaults (start: what the tab names).
    create(tool: string, project?: string, options?: { plain?: boolean; language?: string; invoke?: InvokeTarget }): Promise<{ terminal?: TerminalRef; error?: string; start?: { label: string; several: boolean }; notice?: string }>;
    start(id: string, cols: number, rows: number, project: string): Promise<string>;
    input(id: string, data: string): void;
    resize(id: string, cols: number, rows: number): void;
    kill(id: string): void;
    list?(project: string): Promise<TerminalRef[]>; // the terminals still running for a project (they outlive its tabs)
    attach?(id: string): Promise<string | null>; // what a running terminal printed; null when it is not running
    ack?(id: string, bytes: number): void; // output drawn (flow control: the process pauses when too much is unconfirmed)
    detach?(id: string): void; // the tab left the screen: output is no longer confirmed
    on(event: 'data' | 'exit', callback: (id: string, payload: string | number) => void): () => void;
  };
}

declare global { interface Window { qa?: Bridge } }

export const hasBridge = (): boolean => Boolean(window.qa);
export const pageParams = (): URLSearchParams => new URLSearchParams(window.qa?.query ?? window.location.search);

// writeFile refused: the file no longer holds the text the tab started from (the same text as CHANGED_OUTSIDE in desktop/service.ts).
export const CHANGED_OUTSIDE = 'This file changed outside Moki.';

export interface RoutineSchedule { kind: string; intervalMinutes: number; time: string; daysOfWeek: number[]; dayOfMonth: number; timezone: string; missed: string }
export interface RoutineResource {
  kind: 'query' | 'files' | 'folder'; serverId: string; tool: string; arguments: Record<string, unknown>;
  recordsPath: string; idPath: string; pagination: { cursorArgument: string; nextCursorPath: string } | null;
  paths: string[]; path: string; recursive: boolean;
}
export interface RoutineInfo {
  id: string; name: string; description: string; projectId: string; projectName?: string; operationId: string;
  instructions: string; enabled: boolean; archived: boolean; schedule: RoutineSchedule; executionPolicy: string; tool: string;
  agents: string[]; resources: RoutineResource[]; nextRunAt: string;
  notifyInternal: boolean; notifySystem: boolean;
  conditions: { runWhenChanges: boolean; notifyWhenRelevant: boolean; proposeWhenImpact: boolean; overlap: string; stopWhenResourceMissing: boolean };
}
export interface RoutineProposal { id: string; projectId: string; routineId: string; executionId: string; status: string; summary: string; justification: string; createdAt: string; findings?: { statement: string; kind: 'analysis' }[]; proposedChanges: { path: string; baseHash: string; nextText: string; note: string }[]; sourceSnapshot: { resourceId: string; version: string; hash: string } }
export interface RoutineExecution { id: string; status: string; startedAt: string; finishedAt: string; triggerType: string; resultSummary: string; error: string; warnings: string[]; reportItems?: number }
// The update report of one check: each item that changed, field by field, before and after.
export interface RoutineReport { id: string; projectId: string; routineId: string; routineName: string; createdAt: string; items: { sourceId: string; resourceId: string; title: string; change: 'changed' | 'added' | 'removed'; fields: { name: string; before: string; after: string }[]; binary?: boolean; bookkeeping?: boolean }[] }
export interface RoutineNote {
  id: string; category: string; title: string; message: string; projectId: string; routineId: string; proposalId: string;
  readAt: string; createdAt: string; navigationTarget: { projectId: string; routineId: string; proposalId: string; executionId?: string };
  executionId?: string; changes?: number; // the check it sums up, and how many updates it found (0: none)
}
export interface RoutineSettings { schedulerPaused: boolean; background: boolean; openAtLogin: boolean; maxAiCalls: number; retention: number }

export const ROUTINE_FOCUS = 'qa-routine-focus';
export interface RoutineTarget { projectId: string; routineId: string; proposalId?: string; executionId?: string } // executionId: that check's update report
export interface RoutineActivity {
  executions: (RoutineExecution & { projectId: string; routineId: string; routineName: string; projectName: string })[];
  proposals: (RoutineProposal & { routineName: string; projectName: string })[];
}
export function focusRoutine(target: RoutineTarget): void {
  try { sessionStorage.setItem(ROUTINE_FOCUS, JSON.stringify(target)); } catch { /* optional persistence */ }
  window.dispatchEvent(new CustomEvent<RoutineTarget>(ROUTINE_FOCUS, { detail: target }));
}

async function call<T>(method: string, ...args: unknown[]): Promise<T> {
  if (!window.qa) throw new Error(t('Moki must be opened with the qa command.'));
  const res = await window.qa.call(method, ...args);
  if (!res.ok) throw new Error(res.error);
  return res.value as T;
}

// An account of an AI tool (desktop/ai-accounts.ts): a profile folder; the active one is used by everything Moki starts.
// Mirrors scripts/lib/preferences.ts and desktop/app-update.ts.
export const NOTIFY_SOUNDS = ['off', 'silent', 'chime', 'bell', 'pop', 'double'] as const;
export type NotifySound = typeof NOTIFY_SOUNDS[number];
export interface Preferences { imagesFolder: string; exportFolder: string; markdownOpens: 'edit' | 'preview'; deliverableLanguage: string;
  notifyChat: NotifySound; notifyActivities: NotifySound; notifyOperations: NotifySound; voiceModel: 'base' | 'small'; voiceName: string; voiceRate: number }
export const DELIVERABLE_LANGUAGES = ['English', 'Portuguese (pt-BR)', 'Spanish'] as const;
export interface UpdateInfo { current: string; latest: string; newer: boolean; page: string; installable: boolean }
export interface AiAccount { id: string; name: string; email: string; signedIn: boolean; active: boolean; hidden: boolean }
export interface AiAccounts { tool: string; label: string; accounts: AiAccount[] }
// desktop/ai-accounts.ts: asked to the tool itself; login is there while a sign-in runs (url: the sign-in page, once known).
export type AuthState = 'signed-in' | 'signed-out' | 'expired' | 'unavailable';
export interface AuthStatus { state: AuthState; checkedAt: number; login?: { url: string } }

// Evolution (Mycroft, scripts/lib/evolution.ts): an item's versions, the change waiting for the person, what they taught it.
export type EvolutionKind = 'agent' | 'skill' | 'activity';
export interface DiffLine { kind: 'same' | 'added' | 'removed'; text: string }
export interface VersionEntry { version: number; at: string; event: 'version' | 'revert' | 'restore'; reason: string; proposedBy: 'mycroft' | 'person'; learnings: string[]; from?: number }
export interface Teaching { id: string; at: string; text: string; scope: 'workspace' | 'project'; project?: string; status: string }
export interface Evolution {
  kind: EvolutionKind; name: string; builtin: boolean; active: number; entries: VersionEntry[]; originalChanged: boolean;
  proposal: { id: string; at: string; reason: string; proposedBy: string; learnings: string[]; diff: DiffLine[] } | null;
  learnings: Teaching[];
}

// The AI tools with a chat (desktop/chat.ts, CHAT_TOOLS).
export const CHAT_TOOLS: string[] = ['claude', 'codex'];
export const CHAT_NAMES: Record<string, string> = { claude: 'Claude', codex: 'ChatGPT (Codex)' };

export const api = {
  evolution: (kind: EvolutionKind, name: string, project?: string) => call<Evolution>('evolution', kind, name, project),
  evolutionDiff: (kind: EvolutionKind, name: string, from: number, to: number) => call<DiffLine[]>('evolutionDiff', kind, name, from, to),
  evolutionWaiting: () => call<{ id: string; kind: EvolutionKind; name: string; reason: string; at: string }[]>('evolutionWaiting'),
  approveVersion: (kind: EvolutionKind, name: string, id: string, project?: string) => call<Evolution>('approveVersion', kind, name, id, project),
  declineVersion: (kind: EvolutionKind, name: string, id: string) => call<Evolution>('declineVersion', kind, name, id),
  revertVersion: (kind: EvolutionKind, name: string, version: number, project?: string) => call<Evolution>('revertVersion', kind, name, version, project),
  teach: (kind: EvolutionKind, name: string, text: string, project?: string, source?: string) => call<Evolution>('teach', kind, name, text, project, source),
  dismissTeaching: (kind: EvolutionKind, name: string, id: string, project?: string) => call<Evolution>('dismissTeaching', kind, name, id, project),
  aiAccounts: () => call<AiAccounts[]>('aiAccounts'),
  useAiAccount: (tool: string, id: string) => call<AiAccounts[]>('useAiAccount', tool, id),
  hideAiAccount: (tool: string, id: string, on: boolean) => call<AiAccounts[]>('hideAiAccount', tool, id, on),
  addAiAccount: (tool: string, name: string) => call<AiAccounts[]>('addAiAccount', tool, name),
  aiAccountStatus: (tool: string, id: string, refresh = false) => call<AuthStatus>('aiAccountStatus', tool, id, refresh),
  aiAccountLogin: (tool: string, id: string) => call<{ url: string }>('aiAccountLogin', tool, id),
  aiAccountLoginCode: (tool: string, id: string, code: string) => call<void>('aiAccountLoginCode', tool, id, code),
  aiAccountLoginCancel: (tool: string, id: string) => call<void>('aiAccountLoginCancel', tool, id),
  onChatShortcut: (callback: (key: 'chat' | 'call') => void) => window.qa?.onChatShortcut?.(callback) ?? (() => {}),
  chats: (project: string) => call<{ id: string; tool: string; title: string; updated: string }[]>('chats', project),
  chatState: (project: string, id: string) => call<ChatState>('chatState', project, id),
  labOpen: (project: string, id: string) => call<LabOpen>('labOpen', project, id),
  labSave: (project: string, id: string, model: LabModel, expectedVersion: number, note?: string) => call<LabManifest>('labSave', project, id, model, expectedVersion, note),
  labRestore: (project: string, id: string, version: number, expectedVersion: number) => call<LabManifest>('labRestore', project, id, version, expectedVersion),
  labSetState: (project: string, id: string, state: Record<string, unknown>) => call<boolean>('labSetState', project, id, state),
  chatSend: (project: string, id: string | undefined, tool: string, text: string, language: string, label?: string, attachments?: string[], model?: string) => call<ChatState>('chatSend', project, id, tool, text, language, label, attachments, model),
  chatModels: (tool: string) => call<{ id: string; label: string }[]>('chatModels', tool),
  chatModel: (project: string, id: string, model: string) => call<ChatState>('chatModel', project, id, model),
  chatAnswerFiles: (project: string, text: string, id?: string) => call<ChatFile[]>('chatAnswerFiles', project, text, id),
  chatSaveImage: (project: string, id: string, path: string) => call<string>('chatSaveImage', project, id, path),
  chatFiles: (project: string, refs: string[], id?: string) => call<ChatFile[]>('chatFiles', project, refs, id),
  saveAttachment: (project: string, name: string, data: Uint8Array) => call<string>('saveAttachment', project, name, data),
  chatStop: (project: string, id: string) => call<boolean>('chatStop', project, id),
  chatQueueEdit: (project: string, id: string, item: string, text: string) => call<ChatState>('chatQueueEdit', project, id, item, text),
  chatQueueRemove: (project: string, id: string, item: string) => call<ChatState>('chatQueueRemove', project, id, item),
  chatQueueResume: (project: string, id: string, language: string) => call<ChatState>('chatQueueResume', project, id, language),
  removeChat: (project: string, id: string) => call<boolean>('removeChat', project, id),
  chatRequest: (req: LaunchRequest) => call<{ prompt: string }>('chatRequest', req),
  onChatChanged: (callback: (project: string, id: string) => void) => window.qa?.onChatChanged?.(callback) ?? (() => {}),
  showArtifact: (project: string, url: string, bounds: { x: number; y: number; width: number; height: number }) => call<ArtifactStatus>('showArtifact', project, url, bounds),
  hideArtifact: (project: string) => call<boolean>('hideArtifact', project),
  reloadArtifact: (project: string) => call<boolean>('reloadArtifact', project),
  session: () => call<{ version: string; platform: string }>('session'),
  projects: () => call<ProjectSummary[]>('projects'),
  workspaces: () => call<{ list: WorkspaceInfo[]; active: string }>('workspaces'),
  selectWorkspace: (id: string) => call<WorkspaceInfo>('selectWorkspace', id),
  chooseWorkspaceLocation: () => call<string | null>('chooseWorkspaceLocation'),
  createWorkspace: (name: string, location?: string | null) => call<WorkspaceInfo>('createWorkspace', name, location ?? null),
  openWorkspaceFolder: () => call<WorkspaceInfo | null>('openWorkspaceFolder'),
  driveLocation: () => call<{ parent: string | null; mode: 'mirror' | 'stream' | null; drive: string | null }>('driveLocation'),
  createWorkspaceInDrive: (name: string) => call<WorkspaceInfo>('createWorkspaceInDrive', name),
  workspacePresence: () => call<{ machine: string; at: string } | null>('workspacePresence'),
  claimWorkspace: () => call<boolean>('claimWorkspace'),
  workspaceConflicts: () => call<SyncConflict[]>('workspaceConflicts'),
  resolveConflict: (copy: string, keep: 'file' | 'copy') => call<boolean>('resolveConflict', copy, keep),
  renameWorkspace: (id: string, name: string) => call<WorkspaceInfo>('renameWorkspace', id, name),
  forgetWorkspace: (id: string) => call<boolean>('forgetWorkspace', id),
  createProject: (name: string, starter: Starter, folder?: string, tags: string[] = []) => call<ProjectSummary & { backup?: string }>('createProject', name, starter, folder ?? null, tags),
  setProjectName: (project: string, name: string) => call<ProjectSummary>('setProjectName', project, name),
  setProjectDescription: (project: string, description: string) => call<ProjectSummary>('setProjectDescription', project, description),
  deleteProject: (project: string, confirm: string) => call<boolean>('deleteProject', project, confirm),
  suspendProject: (project: string) => call<boolean>('suspendProject', project),
  mergePlan: (source: string, target: string) => call<MergePlan>('mergePlan', source, target),
  mergeProject: (source: string, target: string, confirm: string) => call<MergePlan & { suspended: boolean }>('mergeProject', source, target, confirm),
  resumeProject: (id: string) => call<ProjectSummary>('resumeProject', id),
  suspendedProjects: () => call<{ id: string; name: string }[]>('suspendedProjects'),
  deleteNote: (project: string, path: string) => call<boolean>('deleteNote', project, path),
  moveNotePlan: (project: string, path: string, target: string) => call<{ pdf: number; code: number; links: number }>('moveNotePlan', project, path, target),
  moveNote: (project: string, path: string, target: string) => call<string>('moveNote', project, path, target),
  tags: () => call<Tag[]>('tags'),
  saveTag: (tag: { id?: string; name: string; color?: string; description?: string }) => call<Tag>('saveTag', tag),
  removeTag: (id: string) => call<boolean>('removeTag', id),
  setProjectTags: (project: string, ids: string[]) => call<ProjectSummary>('setProjectTags', project, ids),
  setProjectPlugins: (project: string, names: string[]) => call<ProjectSummary>('setProjectPlugins', project, names),
  fileTags: (project: string) => call<Record<string, string[]>>('fileTags', project),
  setFileTags: (project: string, path: string, ids: string[]) => call<string[]>('setFileTags', project, path, ids),
  search: (query: string, tags: string[]) => call<SearchResult>('search', query, tags),
  searchExpanded: (query: string, tags: string[], project?: string) => call<SearchResult>('searchExpanded', query, tags, project),
  contextChoice: (project: string) => call<ContextChoice>('contextChoice', project),
  // Open a project from a folder: the project already linked to it, or the folder and a suggested name (null: cancelled).
  pickFolder: () => call<FolderOffer | null>('pickFolder'),
  openedFolder: () => call<FolderOffer | null>('openedFolder'),
  openInEditor: (project: string, tool: string, folder = '@folder') => call<boolean>('openInEditor', project, tool, folder),
  openFileInIde: (project: string, path: string, line: number, tool?: string) => call<string>('openFileInIde', project, path, line, tool),
  skills: () => call<SkillInfo[]>('skills'),
  // Favorites first (a stable sort keeps the order of the rest).
  activities: (project?: string) => call<{ activities: ActivityInfo[]; languages: string[] }>('activities', project)
    .then((r) => ({ ...r, activities: [...r.activities].sort((a, b) => Number(b.favorite) - Number(a.favorite)) })),
  activity: (id: string) => call<ActivityDetail>('activity', id),
  favorites: () => call<Record<FavoriteKind, string[]>>('favorites'),
  setFavorite: (kind: FavoriteKind, id: string, on: boolean) => call<string[]>('setFavorite', kind, id, on),
  activityTargets: () => call<{ skills: string[]; agents: string[]; workflows: string[]; operations: { id: string; name: string }[] }>('activityTargets'),
  saveActivity: (draft: ActivityDraft) => call<ActivityInfo>('saveActivity', draft),
  duplicateActivity: (id: string) => call<ActivityInfo>('duplicateActivity', id),
  deleteActivity: (id: string) => call<boolean>('deleteActivity', id),
  setActivityFavorite: (id: string, on: boolean) => call<string[]>('setActivityFavorite', id, on),
  markers: (defaults?: Marker[]) => call<Marker[]>('markers', defaults),
  saveMarkers: (markers: Marker[]) => call<Marker[]>('saveMarkers', markers),
  setActivityPin: (project: string, id: string, on: boolean) => call<string[]>('setActivityPin', project, id, on),
  integrations: (fresh = false) => call<ToolInfo[]>('integrations', fresh),
  toolDiagnostic: () => call<string>('toolDiagnostic'),
  aiTools: () => call<AiToolStatus[]>('aiTools'),
  openMokiInEditor: (tool: string, project?: string) => call<{ version: string; folder: string; installed: boolean }>('openMokiInEditor', tool, project),
  installMokiExtension: (tool: string, project?: string) => call<{ version: string; folder: string; installed: boolean }>('installMokiExtension', tool, project),
  tree: (project: string) => call<TreeNode[]>('tree', project),
  readFile: (project: string, path: string) => call<FileContent>('readFile', project, path),
  // base: the text the tab started from; the save is refused (CHANGED_OUTSIDE) if the file no longer holds it.
  writeFile: (project: string, path: string, text: string, base?: string) => call<FileContent>('writeFile', project, path, text, base),
  saveDrawing: (project: string, path: string, text: string) => call<FileContent>('saveDrawing', project, path, text),
  editOffice: (project: string, path: string, version: string, change: WordChange | SheetChange) => call<FileContent>('editOffice', project, path, version, change),
  // A presentation's speaker notes and comments; version: the file's hash, a change against another one is refused.
  slideNotes: (project: string, path: string) => call<DeckNotes & { version: string }>('slideNotes', project, path),
  editSlides: (project: string, path: string, version: string, change: SlideChange) => call<DeckNotes & { version: string }>('editSlides', project, path, version, change),
  htmlComments: (project: string, path: string) => call<HtmlComment[]>('htmlComments', project, path),
  codeComments: (project: string, path: string) => call<CodeComment[]>('codeComments', project, path),
  addCodeComment: (project: string, path: string, anchor: CodeAnchor, text: string, color?: string) => call<CodeComment[]>('addCodeComment', project, path, anchor, text, color),
  changeCodeComment: (project: string, path: string, change: CodeCommentChange) => call<CodeComment[]>('changeCodeComment', project, path, change),
  removeCodeComment: (project: string, path: string, id: string) => call<CodeComment[]>('removeCodeComment', project, path, id),
  codeNotes: (project: string, path: string) => call<CodeNote[]>('codeNotes', project, path),
  addCodeNote: (project: string, path: string, anchor: CodeAnchor, note: string) => call<CodeNote[]>('addCodeNote', project, path, anchor, note),
  removeCodeNote: (project: string, path: string, id: string) => call<CodeNote[]>('removeCodeNote', project, path, id),
  addHtmlComment: (project: string, path: string, anchor: HtmlAnchor, text: string, color?: string) => call<HtmlComment[]>('addHtmlComment', project, path, anchor, text, color),
  changeHtmlComment: (project: string, path: string, change: HtmlCommentChange) => call<HtmlComment[]>('changeHtmlComment', project, path, change),
  removeHtmlComment: (project: string, path: string, id: string) => call<HtmlComment[]>('removeHtmlComment', project, path, id),
  diagramSettings: (project: string) => call<DiagramSettings>('diagramSettings', project),
  saveDiagramSettings: (project: string, settings: DiagramSettings) => call<DiagramSettings>('saveDiagramSettings', project, settings),
  renderDiagram: (project: string, path: string) => call<DiagramRenderResult>('renderDiagram', project, path),
  diagramComments: (project: string, path: string) => call<DiagramComment[]>('diagramComments', project, path),
  addDiagramComment: (project: string, path: string, anchor: DiagramAnchor, text: string, color?: string) => call<DiagramComment[]>('addDiagramComment', project, path, anchor, text, color),
  changeDiagramComment: (project: string, path: string, change: DiagramCommentChange) => call<DiagramComment[]>('changeDiagramComment', project, path, change),
  removeDiagramComment: (project: string, path: string, id: string) => call<DiagramComment[]>('removeDiagramComment', project, path, id),
  diagramView: (project: string, path: string) => call<DiagramViewState | null>('diagramView', project, path),
  saveDiagramView: (project: string, path: string, view: DiagramViewState) => call<DiagramViewState>('saveDiagramView', project, path, view),
  exportDiagram: (project: string, path: string, format: 'svg' | 'png', data: string) => call<{ saved: boolean }>('exportDiagram', project, path, format, data),
  exportFile: (project: string, path: string) => call<string | null>('exportFile', project, path),
  copyDiagramImage: (project: string, path: string, data: string) => call<boolean>('copyDiagramImage', project, path, data),
  copyImageFile: (project: string, path: string) => call<boolean>('copyImageFile', project, path),
  convertOffice: (project: string, path: string) => call<{ path: string; created: boolean }>('convertOffice', project, path),
  renderMarkdown: (text: string, project?: string, path?: string) => call<string>('renderMarkdown', text, project, path),
  userName: () => call<string>('userName'),
  templates: () => call<DocumentTemplate[]>('templates'),
  saveTemplate: (template: Partial<DocumentTemplate> & { name: string; style: DocumentStyle }) => call<DocumentTemplate>('saveTemplate', template),
  removeTemplate: (id: string) => call<boolean>('removeTemplate', id),
  uploadTemplateModel: (template: { id?: string; name?: string; tags?: string[]; guidance?: string }, fileName: string, data: Uint8Array) => call<DocumentTemplate>('uploadTemplateModel', template, fileName, data),
  openTemplateModel: (id: string) => call<boolean>('openTemplateModel', id),
  setProjectTemplate: (project: string, id: string | null) => call<boolean>('setProjectTemplate', project, id),
  projectLinks: (project: string) => call<ProjectLinks>('projectLinks', project),
  setProjectLinks: (project: string, req: { activities?: Record<string, boolean>; templates?: Record<string, boolean>; template?: string | null }) => call<boolean>('setProjectLinks', project, req),
  tagCatalog: () => call<TagCatalog>('tagCatalog'),
  agentTags: () => call<Record<string, string[]>>('agentTags'),
  setAgentTags: (name: string, tags: string[]) => call<string[]>('setAgentTags', name, tags),
  saveAgentProfile: (name: string, profile: AgentProfile) => call<boolean>('saveAgentProfile', name, profile),
  createNote: (project: string, title: string, text: string) => call<string>('createNote', project, title, text),
  noteTitles: (project: string) => call<{ path: string; title: string }[]>('noteTitles', project),
  setNoteTitle: (project: string, path: string, title: string) => call<boolean>('setNoteTitle', project, path, title),
  writeNoteIfUnchanged: (project: string, path: string, text: string, expected: string) => call<boolean>('writeNoteIfUnchanged', project, path, text, expected),
  exportNote: (project: string, path: string, format: 'pdf' | 'md' | 'txt') => call<string | null>('exportNote', project, path, format),
  run: (project: string, runId: string) => call<RunState>('run', project, runId),
  runLeftovers: (project: string, runId: string) => call<string[]>('runLeftovers', project, runId),
  terminalDeliverables: (project: string) => call<Record<string, string[]>>('terminalDeliverables', project),
  cleanRun: (project: string, runId: string, paths: string[]) => call<number>('cleanRun', project, runId, paths),
  inbox: (project: string) => call<InboxFile[]>('inbox', project),
  importFiles: (project: string, paths: string[], into?: string) => call<{ saved: string[]; skipped: string[] }>('importFiles', project, paths, into),
  moveEntry: (project: string, from: string, toDir: string) => call<string>('moveEntry', project, from, toDir),
  moveEntries: (project: string, from: string[], toDir: string) => call<{ moved: { from: string; to: string }[]; error: string }>('moveEntries', project, from, toDir),
  renameEntry: (project: string, path: string, name: string) => call<string>('renameEntry', project, path, name),
  openRuns: (project: string) => call<OpenRun[]>('openRuns', project),
  activityRuns: (project: string) => call<ActivityRun[]>('activityRuns', project),
  openFolder: (project: string, path = '') => call<boolean>('openFolder', project, path),
  openExternal: (project: string, path: string) => call<boolean>('openExternal', project, path),
  createEntry: (project: string, parent: string, name: string, kind: 'file' | 'folder') => call<string>('createEntry', project, parent, name, kind),
  deleteEntry: (project: string, path: string) => call<boolean>('deleteEntry', project, path),
  revealPath: (project: string, path: string) => call<boolean>('revealPath', project, path),
  folderEntries: (project: string, path: string) => call<{ entries: TreeNode[]; more: number }>('folderEntries', project, path),
  copyPath: (project: string, path: string) => call<string>('copyPath', project, path),
  fullPath: (project: string, path: string) => call<string>('fullPath', project, path),
  savePastedImage: (project: string, data: Uint8Array, type: string) => call<string>('savePastedImage', project, data, type),
  // Settings › General (the workspace's preferences.json) and Moki's own updates (desktop/app-update.ts).
  preferences: () => call<Preferences>('preferences'),
  setPreference: <K extends keyof Preferences>(key: K, value: Preferences[K]) => call<Preferences>('setPreference', key, value),
  choosePreferenceFolder: () => call<Preferences | null>('choosePreferenceFolder'),
  checkUpdate: (now = false) => call<UpdateInfo>('checkUpdate', now),
  installUpdate: () => call<{ version: string }>('installUpdate'),
  // Pictures of a Markdown document: pasted into images/ beside it (the relative path for its ![](…)), their moki-file://
  // URLs by ref (app/src/doc-images.ts), and the pictures an older document holds inside it taken out to files.
  saveDocImage: (project: string, path: string, data: Uint8Array, type: string) => call<string>('saveDocImage', project, path, data, type),
  docImages: (project: string, refs: string[]) => call<{ urls?: Record<string, string> }>('docImages', project, refs),
  extractDocImages: (project: string, path: string) => call<{ extracted: number }>('extractDocImages', project, path),
  copyText: (text: string) => call<boolean>('copyText', text),
  openWithApps: (project: string, path: string) => call<OpenWithApps>('openWithApps', project, path),
  openWith: (project: string, path: string, app: string) => call<boolean>('openWith', project, path, app),
  pdfcraftStatus: () => call<{ available: boolean; platform: string }>('pdfcraftStatus'),
  pdfComments: (project: string, path: string) => call<PdfComment[]>('pdfComments', project, path),
  pdfNotes: (project: string, path: string) => call<PdfNote[]>('pdfNotes', project, path),
  setPdfNotes: (project: string, path: string, notes: PdfNote[]) => call<PdfNote[]>('setPdfNotes', project, path, notes),
  // path: where the change was saved (a "-edited" copy for files in inbox/ and for page edits).
  pdfChange: (project: string, path: string, change: PdfChange) => call<{ path: string; comments: PdfComment[] }>('pdfChange', project, path, change),
  linkRepository: (project: string, folder?: string) => call<(ProjectSummary & { backup?: string }) | null>('linkRepository', project, folder ?? null),
  unlinkFolder: (project: string, folder: string) => call<ProjectSummary>('unlinkFolder', project, folder),
  makeMainFolder: (project: string, folder: string) => call<ProjectSummary>('makeMainFolder', project, folder),
  openLinkedFolder: (project: string) => call<boolean>('openLinkedFolder', project),
  appearanceFiles: () => call<{ themes: string[]; snippets: string[] }>('appearanceFiles'),
  appearanceCss: (kind: 'themes' | 'snippets', name: string) => call<string>('appearanceCss', kind, name),
  openAppearanceFolder: (kind: 'themes' | 'snippets') => call<boolean>('openAppearanceFolder', kind),
  launch: (req: LaunchRequest) => call<LaunchResult>('launch', req),
  invokeInTerminal: (req: LaunchRequest, terminalId: string) => call<{ prepared: boolean; prompt: string }>('invokeInTerminal', req, terminalId),
  categories: () => call<Category[]>('categories'),
  agents: () => call<AgentInfo[]>('agents'),
  agent: (name: string) => call<AgentDetail>('agent', name),
  duplicateAgent: (name: string) => call<AgentInfo>('duplicateAgent', name),
  saveAgent: (name: string, text: string) => call<boolean>('saveAgent', name, text),
  deleteAgent: (name: string) => call<boolean>('deleteAgent', name),
  saveAgentContract: (name: string, contract: AgentContract) => call<boolean>('saveAgentContract', name, contract),
  knownMcps: (project?: string | null) => call<string[]>('knownMcps', project ?? null),
  mcpCatalog: () => call<{ servers: McpEntry[]; projects: { id: string; name: string }[] }>('mcpCatalog'),
  saveMcpServer: (server: Partial<McpServer>) => call<McpServer>('saveMcpServer', server),
  removeMcpServer: (id: string) => call<boolean>('removeMcpServer', id),
  testMcpServer: (id: string) => call<McpProbe>('testMcpServer', id),
  importMcpServers: (text: string, projects: string[]) => call<{ saved: McpServer[]; replaced: string[]; problems: string[] }>('importMcpServers', text, projects),
  foundMcpServers: (project?: string | null) => call<{ source: string; name: string; config: unknown }[]>('foundMcpServers', project ?? null),
  copyMcpConfig: (project: string, tool: 'claude' | 'cursor') => call<{ text: string; copied: boolean }>('copyMcpConfig', project, tool),
  syncCursorMcp: (project: string, allow: boolean) => call<{ file: string; changed: boolean; backup?: string }>('syncCursorMcp', project, allow),
  operationAgents: () => call<OperationAgent[]>('operationAgents'),
  operations: () => call<Operation[]>('operations', lang), // the first time, an example in the app's language
  checkOperation: (op: OperationDraft) => call<OperationCheck>('checkOperation', op),
  suggestLink: (from: string, to: string) => call<Record<string, string>>('suggestLink', from, to),
  saveOperation: (op: OperationDraft) => call<Operation>('saveOperation', op),
  deleteOperation: (id: string) => call<boolean>('deleteOperation', id),
  projectOperations: (project: string) => call<Operation[]>('projectOperations', project),
  setProjectOperations: (project: string, ids: string[]) => call<string[]>('setProjectOperations', project, ids),
  exportOperation: (id: string) => call<{ path: string; agents: number } | null>('exportOperation', id),
  importOperationPick: () => call<{ id: string; name: string; exists: boolean; agents: { name: string; status: 'new' | 'same' | 'different' }[] } | null>('importOperationPick'),
  importOperationApply: (mode: 'replace' | 'copy') => call<{ id: string; kept: string[] }>('importOperationApply', mode),
  operationPlan: (project: string, id: string) => call<OperationPlan>('operationPlan', project, id),
  startOperation: (project: string, id: string, req: { tools: Record<string, string>; answers: OperationAnswer[]; context: string; background?: string }) => call<OperationRun>('startOperation', project, id, req),
  operationRuns: (project: string) => call<OperationRun[]>('operationRuns', project),
  operationRun: (project: string, run: string) => call<OperationRun>('operationRun', project, run),
  operationOutputs: (project: string, run: string, slot: string, source = false) => call<{ path: string; name: string; size: number }[]>('operationOutputs', project, run, slot, source),
  // Moves the project's operations on: steps start out of sight, done steps close their terminal.
  driveOperations: (project: string, language: string) => call<{ run: string; step: string }[]>('driveOperations', project, language),
  acceptOperationStep: (project: string, run: string, outcome = '') => call<OperationRun>('acceptOperationStep', project, run, outcome),
  finishOperation: (project: string, run: string, final = '') => call<OperationRun>('finishOperation', project, run, final),
  startOperationStep: (project: string, run: string, step: string, language: string) => call<LaunchResult>('startOperationStep', project, run, step, language),
  approveOperationStep: (project: string, run: string) => call<string>('approveOperationStep', project, run),
  chooseOperationPath: (project: string, run: string, to: string) => call<OperationRun>('chooseOperationPath', project, run, to),
  pauseOperation: (project: string, run: string, paused: boolean) => call<OperationRun>('pauseOperation', project, run, paused),
  cancelOperation: (project: string, run: string) => call<OperationRun>('cancelOperation', project, run),
  rejectOperationStep: (project: string, run: string, notes: string, redo: boolean, files: string[] = []) => call<OperationRun>('rejectOperationStep', project, run, notes, redo, files),
  operationReviewComments: (project: string, run: string) => call<{ file: string; page?: number; quote?: string; text: string; replies: string[] }[]>('operationReviewComments', project, run),
  rejectWithComments: (project: string, run: string, notes: string, files: string[] = []) => call<OperationRun>('rejectWithComments', project, run, notes, files),
  retryOperationStep: (project: string, run: string, ai = '') => call<string>('retryOperationStep', project, run, ai),
  answerOperationStep: (project: string, run: string, text: string, files: string[] = []) => call<{ sent: 'terminal' | 'reopened' }>('answerOperationStep', project, run, text, files),
  reopenOperationStep: (project: string, run: string) => call<string>('reopenOperationStep', project, run),
  projectAgents: (project: string) => call<string[]>('projectAgents', project),
  setProjectAgents: (project: string, names: string[]) => call<string[]>('setProjectAgents', project, names),
  searchSkills: (query: string, category = '', page = 1) => call<SkillSearchPage>('searchSkills', query, category, page),
  installedSkills: (project: string) => call<{ project: string[]; global: string[]; artcraft: string[] }>('installedSkills', project),
  installSkill: (project: string, slug: string, scope: SkillScope, allowClaudeWrite = false) => call<InstallResult>('installSkill', project, slug, scope, allowClaudeWrite),
  craftApps: () => call<{ id: string; label: string }[]>('craftApps'),
  craftDownloadInfo: (id: string) => call<CraftDownloadInfo>('craftDownloadInfo', id),
  craftDownload: (id: string, tag: string, file: string) => call<{ path: string; sha256: string } | null>('craftDownload', id, tag, file),
  claudeUploadPick: (source: 'folder' | 'zip' | 'file', project: string, scope: UploadTarget) => call<UploadPreview | null>('claudeUploadPick', source, project, scope),
  claudeUploadPath: (path: string, project: string, scope: UploadTarget) => call<UploadPreview>('claudeUploadPath', path, project, scope),
  claudeUploadPreview: (project: string, scope: UploadTarget) => call<UploadPreview>('claudeUploadPreview', project, scope),
  uploads: () => call<Record<string, { project: string; projectName: string; at: string }>>('uploads'),
  claudeUploadApply: (project: string, scope: UploadTarget, selected: string[], allowClaudeWrite = false) =>
    call<{ installed: { kind: string; name: string; folders: string[] }[]; backup?: string }>('claudeUploadApply', project, scope, selected, allowClaudeWrite),
  proposeSkill: (project: string, req: { name: string; prompt: string; tool: string; language: string }) => call<LaunchResult>('proposeSkill', project, req),
  skillProposals: (project: string) => call<{ name: string; description: string }[]>('skillProposals', project),
  installProposal: (project: string, name: string, scope: SkillScope, allowClaudeWrite = false) => call<{ name: string; folders: string[]; backup?: string }>('installProposal', project, name, scope, allowClaudeWrite),
  scopeAgents: (project: string, scope: SkillScope) => call<ScopeAgents>('scopeAgents', project, scope),
  createScopeAgent: (project: string, req: ScopeAgentRequest, allowClaudeWrite = false) => call<{ name: string; file: string; backup?: string }>('createScopeAgent', project, req, allowClaudeWrite),
  projectItems: (project: string) => call<ProjectItems>('projectItems', project),
  usedItems: (project: string) => call<UsedItem[]>('usedItems', project),
  // Pasted into a running AI terminal of the project, never submitted.
  invokeItem: (project: string, target: InvokeTarget, language: string, terminalId: string) => call<{ prepared: boolean; prompt: string }>('invokeItem', project, target, language, terminalId),
  removeProjectItem: (project: string, kind: 'skill' | 'agent', name: string, allowClaudeWrite = false) => call<{ backup?: string }>('removeProjectItem', project, kind, name, allowClaudeWrite),
  globalItems: () => call<GlobalItems>('globalItems'),
  // name, defaults and startInstructions are written only when given.
  setupProject: (project: string, req: { name?: string; description: string; linkedSkills: string[]; agents?: string[]; contextFiles?: string[]; folders?: string[]; defaults?: ProjectDefault[]; startInstructions?: string; cleanOutputsAfterContext?: boolean; notify?: boolean }) => call<ProjectSummary>('setupProject', project, req),
  readPlan: (project: string) => call<Plan | null>('readPlan', project),
  globalAgent: (name: string) => call<GlobalAgentDetail>('globalAgent', name),
  saveGlobalAgent: (name: string, text: string) => call<boolean>('saveGlobalAgent', name, text),
  editGlobalAgent: (name: string, req: { prompt: string; tool: string; language: string }) => call<LaunchResult>('editGlobalAgent', name, req),
  openGlobal: (kind: 'skill' | 'agent', name: string) => call<boolean>('openGlobal', kind, name),
  removeGlobal: (kind: 'skill' | 'agent', name: string) => call<boolean>('removeGlobal', kind, name),
  watch: (project: string | null) => window.qa?.watch(project ?? '') ?? Promise.resolve(false),
  onChanged: (cb: (project: string) => void) => window.qa?.onChanged(cb) ?? (() => {}),
  openLink: (url: string) => window.qa?.openLink(url),
  noteAssist: (request: { id: string; helper: NoteHelper; text: string; prefer: string; language: string }): Promise<NoteAssistResult> => window.qa?.noteAssist?.(request) ?? Promise.resolve({ error: 'no-app' }),
  noteAssistCancel: (id: string) => window.qa?.noteAssistCancel?.(id) ?? Promise.resolve(),
  hudsonPlan: (request: { id: string; project: string; prefer: string; language: string }): Promise<HudsonPlan> => window.qa?.hudsonPlan?.(request) ?? Promise.resolve({ error: 'no-app' }),
  configPlan: (request: { id: string; project: string | null; request: string; prefer: string; language: string }): Promise<ConfigPlanAnswer> => window.qa?.configPlan?.(request) ?? Promise.resolve({ error: 'no-app' }),
  configApply: (project: string | null, steps: ConfigStep[]) => call<{ title: string; ok: boolean; message: string }[]>('configApply', project, steps),
  organizeApply: (project: string, steps: OrganizeStep[]) => call<{ done: string[]; failed: string[] }>('organizeApply', project, steps),
  usage: (refresh = false) => window.qa?.usage?.(refresh) ?? Promise.resolve(null),
  listRoutines: () => call<(RoutineInfo & { projectName: string })[]>('listRoutines'),
  routineActivity: () => call<RoutineActivity>('routineActivity'),
  routine: (project: string, id: string) => call<{ routine: RoutineInfo; executions: RoutineExecution[]; proposals: RoutineProposal[] }>('routine', project, id),
  saveRoutine: (project: string, raw: unknown) => call<{ routine: RoutineInfo; rebuilt: boolean }>('saveRoutine', project, raw),
  setRoutineEnabled: (project: string, id: string, enabled: boolean) => call<RoutineInfo>('setRoutineEnabled', project, id, enabled),
  duplicateRoutine: (project: string, id: string) => call<RoutineInfo>('duplicateRoutine', project, id),
  archiveRoutine: (project: string, id: string) => call<RoutineInfo>('archiveRoutine', project, id),
  deleteRoutine: (project: string, id: string) => call<boolean>('deleteRoutine', project, id),
  runRoutine: (project: string, id: string) => call<RoutineExecution>('runRoutine', project, id),
  decideProposal: (project: string, routineId: string, proposalId: string, result: 'approved' | 'rejected' | 'deferred') => call<RoutineProposal>('decideProposal', project, routineId, proposalId, result),
  routineSettings: () => call<RoutineSettings>('routineSettings'),
  routineReport: (project: string, routineId: string, executionId: string) => call<RoutineReport>('routineReport', project, routineId, executionId),
  routineReportFile: (project: string, routineId: string, executionId: string) => call<string>('routineReportFile', project, routineId, executionId),
  saveRoutineSettings: (raw: RoutineSettings) => call<RoutineSettings>('saveRoutineSettings', raw),
  notifications: () => call<RoutineNote[]>('notifications'),
  onOpenRoutine: (callback: (target: RoutineTarget) => void) => window.qa?.onOpenRoutine?.(callback) ?? (() => {}),
  onOpenFolder: (callback: () => void) => window.qa?.onOpenFolder?.(callback) ?? (() => {}),
  readNotifications: (ids: string[] | 'all') => call<RoutineNote[]>('readNotifications', ids),
  dismissNotifications: (ids: string[] | 'all') => call<RoutineNote[]>('dismissNotifications', ids),
  emojiPanel: (): Promise<boolean> => window.qa?.emojiPanel?.() ?? Promise.resolve(false),
  openNoteWindow: (target: { project?: string | null; path?: string | null; loose?: string | null }) => window.qa?.openNoteWindow({ ...target, theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark' }) ?? Promise.resolve(false),
  onNotesChanged: (cb: () => void) => window.qa?.onNotesChanged(cb) ?? (() => {}),
  // Embedded terminals (desktop/terminals.ts); only available inside the app.
  term: () => window.qa?.term ?? null,
};

// Run folders are named YYYYMMDD-HHMM-<skill or workflow>-<slug>.
export function describeRun(id: string): { date: string; title: string } {
  const m = id.match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})-(.+)$/);
  if (!m) return { date: '', title: id };
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  return { date: date.toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }), title: m[6] };
}

export const statusLabel = (status: string): string => ({
  'in-progress': t('In progress'), 'awaiting-approval': t('Waiting for your approval'), 'awaiting-input': t('Waiting for input'),
  blocked: t('Blocked'), paused: t('Paused'), completed: t('Completed'), cancelled: t('Cancelled'), unreadable: t('Unreadable'),
} as Record<string, string>)[status] ?? status;

export type { WordDocument, WordChange, WorkbookInfo, SheetChange, DeckNotes, SlideChange };
