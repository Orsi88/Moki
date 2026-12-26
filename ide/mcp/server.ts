// Moki's MCP server (stdio): the AI of an IDE reads one project's context, agents
// and skills through read-only tools. Three tools write, and only to Moki's evolution registry
// (scripts/lib/evolution.ts): what the person taught an agent, skill or activity, and the change
// Mycroft proposes from it. None applies a change: the person approves it in the Moki app. The project is fixed when the server starts
// (--project, or the folder linked to it: --folder or the current folder) and no
// tool can change it. The IDE starts the server when its AI needs it and stops it
// with the session; the Moki desktop app does not have to be open.
// Usage: node ide/mcp/server.ts [--project <id>] [--folder <path>] [--chat <conversation>]
// Three more tools write Interactive Labs to the project's .labs/ folder (scripts/lib/lab), and one changes a Word
// document of the project that the person has open in Word, live (scripts/lib/word-live.ts: Windows, one undo per call).
// (QA_ROOT and QA_WORKSPACE choose the framework and the workspace, as for the qa command.)

import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { isMain } from '../../scripts/lib/is-main.mjs';
import { ROOT, parseArgs, readJson, setWorkspaceDir } from '../../scripts/lib/repo.mjs';
import { readFileSync } from 'node:fs';
import { linkedFolders, listProjects, projectsDir } from '../../scripts/lib/core.ts';
import { wordDocuments, wordEdit, wordRead, WordLiveError, type WordBases } from '../../scripts/lib/word-live.ts';
import { currentText, itemHistory, learn, listLearnings, originalChanged, pendingProposals, propose } from '../../scripts/lib/evolution.ts';
import { evolutionItem, versionProblems } from '../../scripts/lib/evolution-check.ts';
import { activeWorkspace } from '../../desktop/workspaces.ts';
import { matrixOf, summaryOf, validateLab } from '../../scripts/lib/lab/engine.ts';
import { errorsOf, LabError, type LabModel } from '../../scripts/lib/lab/model.ts';
import { applyPatch } from '../../scripts/lib/lab/patch.ts';
import { createLab, listLabs, readLab, saveLab } from '../../scripts/lib/lab/store.ts';
import { TEMPLATES } from '../../scripts/lib/lab/templates.ts';
import { CompanionError, openCompanion, projectsForFolder, type Companion, type ResourceKind } from '../../desktop/companion.ts';

const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const KINDS: ResourceKind[] = ['context', 'note', 'file', 'shared', 'agent', 'skill'];

// write: the tool records something (the evolution registry, a lab, an open Word document); the others only read.
// session.chat: the Moki conversation that started this server (--chat), so the labs it makes show in that chat.
// logged: what the activity log keeps of the arguments (a lab model is too large to log whole).
interface Session { chat?: string }
interface Tool { name: string; description: string; inputSchema: Record<string, unknown>; run: (c: Companion, args: Record<string, unknown>, session: Session) => unknown; write?: boolean; logged?: (args: Record<string, unknown>) => unknown }

const object = (properties: Record<string, unknown> = {}, required: string[] = []) => ({ type: 'object', properties, required, additionalProperties: false });

const TOOLS: Tool[] = [
  {
    name: 'moki_get_project',
    description: 'The Moki project this folder belongs to: name, description, deliverable language, tags, and the agents and skills it offers. Call it first.',
    inputSchema: object(),
    run: (c) => c.summary(),
  },
  {
    name: 'moki_list_resources',
    description: 'References (id, title, short description, mode) to the project\'s files: context first, then notes, inbox, runs, temporary and the other folders, plus context shared by tags, agents and skills. Content is not included: read it with moki_get_resource. A PDF comes back as its text. Mode "ask" means the person must select it in the Moki panel first.',
    inputSchema: object({ kind: { type: 'string', enum: KINDS, description: 'Only this kind of resource.' } }),
    run: (c, a) => c.resources(a.kind),
  },
  {
    name: 'moki_search_knowledge',
    description: 'Plain-text search (case-insensitive) in the files the project may share: context first, then the other folders, notes, shared context, agents and skills. A PDF is searched by its text. Returns lines with the resource id.',
    inputSchema: object({ query: { type: 'string', description: 'Words or a phrase to find.' } }, ['query']),
    run: (c, a) => c.search(a.query),
  },
  {
    name: 'moki_get_resource',
    description: 'The full text of one resource, by the id from moki_list_resources, moki_search_knowledge or moki_get_context.',
    inputSchema: object({ id: { type: 'string' } }, ['id']),
    run: (c, a) => c.getResource(a.id),
  },
  {
    name: 'moki_get_context',
    description: 'The context pack for a task: the resources the person selected, with their text (within the budget), then references to the most related resources. Use it before working on a task of this project.',
    inputSchema: object({
      task: { type: 'string', description: 'What you are about to do, in a sentence.' },
      budget: { type: 'number', description: 'Maximum characters of selected text (default 24000, at most 100000).' },
    }, ['task']),
    run: (c, a) => c.contextPack(a.task, a.budget),
  },
  {
    name: 'moki_get_agent',
    description: 'A Moki agent\'s instructions (role, how to work, boundaries, skills). Reading them does not run the agent: follow them yourself, or ask the person to run it in Moki.',
    inputSchema: object({ name: { type: 'string' } }, ['name']),
    run: (c, a) => c.getResource(`agent:${String(a.name ?? '')}`),
  },
  {
    name: 'moki_record_learning',
    description: 'Record what the person said about how a Moki agent, skill or activity should work from now on ("next time do it like this"), in their own words. Do not change the item yourself: Mycroft turns learnings into a proposal the person approves in Moki. scope "project" when it is only about this project.',
    inputSchema: object({ kind: { type: 'string', enum: ['agent', 'skill', 'activity'] }, name: { type: 'string' }, text: { type: 'string' }, scope: { type: 'string', enum: ['workspace', 'project'] }, source: { type: 'string' } }, ['kind', 'name', 'text']),
    write: true,
    run: (c, a) => evolution(() => learn({ kind: a.kind, name: a.name, text: a.text, scope: a.scope, source: a.source }, c.root, { id: c.project, dir: join(projectsDir(c.root), c.project) })),
  },
  {
    name: 'moki_list_learnings',
    description: 'What the person taught Moki\'s agents, skills and activities: the whole workspace\'s and this project\'s (open ones unless status says otherwise), with the proposals waiting for them.',
    inputSchema: object({ status: { type: 'string', enum: ['open', 'used', 'dismissed', 'all'] } }),
    run: (c, a) => {
      const status = typeof a.status === 'string' ? a.status : 'open';
      const learnings = listLearnings(c.root, join(projectsDir(c.root), c.project)).filter((l) => status === 'all' || l.status === status);
      return { learnings, waiting: pendingProposals(c.root).map(({ id, kind, name, reason, at }) => ({ id, kind, name, reason, at })) };
    },
  },
  {
    name: 'moki_get_evolution',
    description: 'An agent, skill or activity as it is used now (its current text), its versions and, when Moki shipped a newer original of an item the person evolved, that original, to carry the learnings over to it.',
    inputSchema: object({ kind: { type: 'string', enum: ['agent', 'skill', 'activity'] }, name: { type: 'string' } }, ['kind', 'name']),
    run: (c, a) => evolution(() => {
      const item = evolutionItem(a.kind, a.name, c.root);
      const changed = originalChanged(item, c.root);
      return { text: currentText(item, c.root), history: itemHistory(item.kind, item.name, c.root), originalChanged: changed, ...(changed ? { newOriginal: readText(item.file) } : {}) };
    }),
  },
  {
    name: 'moki_propose_version',
    description: 'Propose a new version of an agent, skill or activity: its whole new text, why it helps the person, and the learnings it answers. Keep its structure, approval points and rules; the smallest change that does it. Moki checks it, then it waits for the person to approve it in Moki (Settings, the item\'s page); it is never applied by this call.',
    inputSchema: object({ kind: { type: 'string', enum: ['agent', 'skill', 'activity'] }, name: { type: 'string' }, text: { type: 'string' }, reason: { type: 'string' }, learnings: { type: 'array', items: { type: 'string' } } }, ['kind', 'name', 'text', 'reason']),
    write: true,
    run: (c, a) => evolution(() => {
      const item = evolutionItem(a.kind, a.name, c.root);
      const text = typeof a.text === 'string' ? a.text : '';
      const proposal = propose(item, { text, reason: a.reason, learnings: a.learnings, proposedBy: 'mycroft' }, versionProblems(item, text, c.root), c.root);
      return { id: proposal.id, waiting: 'The person reviews it in Moki: Settings, the item\'s page. It is not applied until they approve it.' };
    }),
  },
  {
    name: 'moki_lab_create',
    description: 'Create an Interactive Lab in this project: a declarative model (entity types, relation types, entities, relations, rules, views) that Moki validates and evaluates, shown in the chat as a graph and a matrix the person can explore and edit. Start from a template (fga: permission inheritance with users, groups, folders and documents; state-machine: states, events and guards) or send a whole model. Never compute results yourself: Moki\'s engine does, and returns them. Adapters: authorization (rules.types.<type>.<relation> = "direct" | {computed} | {from, relation} | {union} | {intersection} | {exclusion: [base, subtract]}; relations source→target, sourceRelation "member" for group sets; give each relation type a color (#hex) and style dashed when it means membership; a matrix view names every metric in labels, in the person\'s language, e.g. {"can_edit": "Editor"}), state-machine (rules.context flags; transitions with props.event and props.guard). An invalid model is refused with its issues.',
    inputSchema: object({ template: { type: 'string', enum: Object.keys(TEMPLATES) }, model: { type: 'object', description: 'The whole model (schemaVersion 1) when not using a template.' }, title: { type: 'string', description: 'A title instead of the template\'s.' } }),
    write: true,
    logged: (a) => ({ template: a.template, title: a.title, model: a.model ? 'given' : undefined }),
    run: (c, a, session) => lab(() => {
      const template = typeof a.template === 'string' ? TEMPLATES[a.template] : undefined;
      if (a.template !== undefined && !template) throw new LabError(`Unknown template. Use ${Object.keys(TEMPLATES).join(', ')}.`);
      if (!template && !a.model) throw new LabError('Send a template or a model.');
      const model = (template ? template.model() : a.model) as LabModel;
      if (typeof a.title === 'string' && a.title.trim()) model.title = a.title.trim();
      const manifest = createLab(projectDir(c), model, session.chat);
      return { ...labAnswer(projectDir(c), manifest.id), shown: 'The lab appears in the chat under your answer.' };
    }),
  },
  {
    name: 'moki_lab_get',
    description: 'Without id: the labs of this project (id, title, adapter, version). With id: the lab\'s model, its version (send it back as expectedVersion to change it), its issues and the results Moki computed for each matrix view (counts, and the cells when cells is true).',
    inputSchema: object({ id: { type: 'string' }, cells: { type: 'boolean' } }),
    run: (c, a) => lab(() => typeof a.id === 'string' ? { ...labAnswer(projectDir(c), a.id, a.cells === true), model: readLab(projectDir(c), a.id).model } : { labs: listLabs(projectDir(c)) }),
  },
  {
    name: 'moki_lab_patch',
    description: 'Change a lab with operations, without rebuilding it: {op:"add", kind, value} | {op:"update", kind, id, value} | {op:"remove", kind, id, cascade?} | {op:"setRules", value} | {op:"set", field:"title"|"description", value}; kind is entity, relation, entityType, relationType or view. expectedVersion is the version you read (moki_lab_get); a newer one is a conflict: read again. Removing something others depend on needs cascade: true. All operations apply together or none; the result is validated and saved as a new version (the person can go back to any version).',
    inputSchema: object({ id: { type: 'string' }, expectedVersion: { type: 'number' }, operations: { type: 'array', items: { type: 'object' } }, note: { type: 'string', description: 'What changed, in a few words (shown in the history).' } }, ['id', 'expectedVersion', 'operations']),
    write: true,
    logged: (a) => ({ id: a.id, expectedVersion: a.expectedVersion, operations: Array.isArray(a.operations) ? a.operations.length : 0, note: a.note }),
    run: (c, a) => lab(() => {
      const dir = projectDir(c), id = String(a.id);
      const next = applyPatch(readLab(dir, id).model, a.operations);
      saveLab(dir, id, next, Number(a.expectedVersion), typeof a.note === 'string' && a.note.trim() ? a.note : 'changed by the AI');
      return labAnswer(dir, id);
    }),
  },
  {
    name: 'moki_word_open',
    description: 'The Word documents of this project that the person has open in Microsoft Word right now (Windows), with their paths. Use it before reading or changing one; a document outside the project\'s folders is not listed.',
    inputSchema: object(),
    run: (c) => word(async () => ({ documents: await wordDocuments(wordBases(c)) })),
  },
  {
    name: 'moki_word_read',
    description: 'Read paragraphs of a Word document open in Word: number (from 1; each table cell and row end counts as one), style name as Word shows it, text ([picture] for a picture), table and pictures. Read the part you will change, right before changing it.',
    inputSchema: object({ document: { type: 'string', description: 'Its path, as moki_word_open lists it.' }, from: { type: 'number', description: 'First paragraph, default 1.' }, count: { type: 'number', description: 'How many, default 120, at most 400.' } }, ['document']),
    run: (c, a) => word(() => wordRead(wordBases(c), a.document, a.from, a.count)),
  },
  {
    name: 'moki_word_edit',
    description: 'Change a Word document open in Word while the person watches: operations in order, each one\'s paragraph numbers counted in the document as the operations before it left it. {op:"insertParagraph", after, text, style?} | {op:"replaceText", paragraph, text} | {op:"setStyle", paragraph, style} | {op:"deleteParagraph", paragraph} | {op:"insertImage", after, file (a picture of this project, path from the project folder), width? (px)} | {op:"insertTable", after, rows: [[cell, …], …], style?}. after 0 is the start of the document. Every operation on an existing paragraph, and every after > 0, sends expect: the first words of that paragraph as you read it; if it changed, nothing is applied and you read again. Style names exactly as moki_word_read shows them (Word\'s language). All the operations apply together or none, as one step the person undoes with Ctrl+Z.',
    inputSchema: object({ document: { type: 'string' }, operations: { type: 'array', items: { type: 'object' } } }, ['document', 'operations']),
    write: true,
    logged: (a) => ({ document: a.document, operations: Array.isArray(a.operations) ? a.operations.map((o) => (o && typeof o === 'object' ? (o as Record<string, unknown>).op : o)) : 0 }),
    run: (c, a) => word(() => wordEdit(wordBases(c), a.document, a.operations, projectDir(c))),
  },
];

const projectDir = (c: Companion) => join(projectsDir(c.root), c.project);
// The folders a project's Word documents and pictures may live in on this computer; writing skips a blocked one.
function wordBases(c: Companion): WordBases {
  const folders = linkedFolders(c.project, c.root).filter((f) => f.here && f.path);
  return { read: [projectDir(c), ...folders.map((f) => f.path)], write: [projectDir(c), ...folders.filter((f) => !f.writeBlocked).map((f) => f.path)] };
}
// Word's refusals reach the AI as they are: what to ask the person, or to read again.
async function word<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (e) { throw e instanceof WordLiveError ? new CompanionError(e.message) : e; }
}
// What the AI gets back: version, issues and the computed results (counts; the cells when asked).
function labAnswer(dir: string, id: string, cells = false) {
  const { manifest, model } = readLab(dir, id);
  const issues = validateLab(model).issues;
  const results = model.views.filter((v) => v.kind === 'matrix').map((v) => {
    const r = matrixOf(model, v.id);
    return { ...summaryOf(r), ...(cells ? { cells: Object.fromEntries(r.rows.map((row) => [row.id, Object.fromEntries(r.columns.map((col) => [col.id, r.cells[row.id][col.id]]))])) } : {}) };
  });
  return { id, title: manifest.title, adapter: manifest.adapter, version: manifest.version, issues, results };
}
// A lab refusal reaches the AI with its issues (what to fix).
function lab<T>(work: () => T): T {
  try { return work(); } catch (e) {
    if (e instanceof LabError) {
      const list = errorsOf(e.issues).slice(0, 20).map((i) => `- ${i.path}: ${i.message}`).join('\n');
      throw new CompanionError(list ? `${e.message}\n${list}` : e.message);
    }
    throw e;
  }
}

// The evolution registry's refusals reach the AI as they are (what to fix), not as "could not read".
function evolution<T>(work: () => T): T {
  try { return work(); } catch (e) { throw new CompanionError(e instanceof Error ? e.message : String(e)); }
}
const readText = (file: string) => readFileSync(file, 'utf8');

type Message = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

// One JSON-RPC message in, its reply out (null for notifications).
export function createHandler(companion: Companion | null, unbound: string, session: Session = {}) {
  return async (msg: Message): Promise<Record<string, unknown> | null> => {
    const reply = (result: unknown) => ({ jsonrpc: '2.0', id: msg.id ?? null, result });
    const error = (code: number, message: string) => ({ jsonrpc: '2.0', id: msg.id ?? null, error: { code, message } });
    if (msg.id === undefined || msg.id === null) return null; // notifications (initialized, cancelled)
    switch (msg.method) {
      case 'initialize': {
        const asked = String(msg.params?.protocolVersion ?? '');
        return reply({
          protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
          capabilities: { tools: {} },
          serverInfo: { name: 'moki', version: (() => { try { return String((readJson(join(ROOT, 'package.json')) as { version: string }).version); } catch { return '0'; } })() },
          instructions: companion
            ? `Moki project "${companion.project}". Call moki_get_context with the task before working, and read only the resources you need. context/ prevails when it disagrees with another folder; the project's other folders stay readable.`
            : unbound,
        });
      }
      case 'ping': return reply({});
      case 'tools/list':
        return reply({ tools: TOOLS.map(({ name, description, inputSchema, write }) => ({ name, description, inputSchema, annotations: { readOnlyHint: !write, openWorldHint: false } })) });
      case 'tools/call': {
        const name = String(msg.params?.name ?? '');
        const tool = TOOLS.find((t) => t.name === name);
        if (!tool) return error(-32602, `Unknown tool: ${name}`);
        const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
        const text = (t: string, isError = false) => reply({ content: [{ type: 'text', text: t }], isError });
        if (!companion) return text(unbound, true);
        try {
          const value = await tool.run(companion, args, session);
          companion.log(name, { args: tool.logged ? tool.logged(args) : args });
          return text(JSON.stringify(value, null, 2));
        } catch (e) {
          companion.log(name, { args: tool.logged ? tool.logged(args) : args, error: e instanceof Error ? e.message : String(e) });
          if (e instanceof CompanionError) return text(e.message, true);
          return text('Moki could not read this.', true);
        }
      }
      default: return error(-32601, `Method not found: ${msg.method}`);
    }
  };
}

// The project for this session, or why there is none.
export function bindProject(root: string, args: { project?: unknown; folder?: unknown }, cwd: string): { project: string | null; reason: string } {
  if (typeof args.project === 'string') {
    return listProjects(root).includes(args.project) ? { project: args.project, reason: '' } : { project: null, reason: `Moki has no project "${args.project}" in the active workspace.` };
  }
  const folder = typeof args.folder === 'string' ? args.folder : cwd;
  const found = projectsForFolder(root, folder);
  if (found.length === 1) return { project: found[0], reason: '' };
  return {
    project: null,
    reason: found.length
      ? `This folder is linked to more than one Moki project (${found.join(', ')}). Choose one in the Moki panel of the IDE.`
      : 'This folder is not linked to a Moki project. Link it in the Moki desktop app (project → Choose my folder) or choose a project in the Moki panel of the IDE.',
  };
}

function main(): void {
  const args = parseArgs(process.argv.slice(2)) as { project?: unknown; folder?: unknown; chat?: unknown };
  if (!process.env.QA_WORKSPACE) setWorkspaceDir(ROOT, activeWorkspace(ROOT).path);
  const { project, reason } = bindProject(ROOT, args, process.cwd());
  const handle = createHandler(project ? openCompanion(ROOT, project) : null, reason, typeof args.chat === 'string' && /^[\w.-]{1,120}$/.test(args.chat) ? { chat: args.chat } : {});
  // stdout carries only protocol messages: one JSON object per line.
  const rl = createInterface({ input: process.stdin });
  let chain = Promise.resolve();
  rl.on('line', (line) => {
    chain = chain.then(async () => {
      if (!line.trim()) return;
      let msg: Message;
      try { msg = JSON.parse(line) as Message; } catch {
        process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })}\n`);
        return;
      }
      const out = await handle(msg);
      if (out) process.stdout.write(`${JSON.stringify(out)}\n`);
    }).catch(() => { /* a broken line already got its error; keep reading */ });
  });
  rl.on('close', () => { void chain.then(() => process.exit(0)); });
}

if (isMain(import.meta.url, ['server.ts', 'mcp.cjs', 'mcp.mjs'])) main();
