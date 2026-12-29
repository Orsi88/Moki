// Writes docs/test-catalog.md (and docs/pt-BR/test-catalog.md): one row per automated test scenario, read from the test files
// themselves (the test titles say the behaviour), with its kind, its area and where it is.
// The rules below classify each test; a test no rule classifies stops the script, so a new
// test is never put in a wrong area silently. Run it after adding or renaming tests.
//
// Usage: node scripts/catalog-tests.mjs   (npm run test-catalog)
// (Not named test-*.mjs: node --test runs files with that name as tests, and would rewrite the catalogs on every test run.)

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TITLE = /^\s*test(\.skip)?\((['"`])((?:\\.|(?!\2).)*)\2(.*)$/;
const DESCRIBE = /^\s*test\.describe(?:\.serial)?\((['"`])((?:\\.|(?!\1).)*)\1/;

// [file, area, kind] rules, first match wins: area and kind of the tests whose title matches.
const U = 'Unit';
const I = 'Integration';
// tests/desktop-*.test.ts: the service tests, split by area; the titles decide the area.
const DESKTOP = [
    [/^notices:/, 'Notifications', I],
    [/^projects and project creation|^project name and description|^deleting a project|^tree lists|^project settings|^an AI opened in the project starts/, 'Projects', I],
    [/^fs-guard/, 'Files and confinement', U],
    [/^project ids:/, 'Files and confinement', U],
    [/^readFile|^file access|^a file moves|^delete sends a file|^editing is limited|^a save from the text|^files dropped|^open folder|^new files and folders|^where an item is|^a file or folder is renamed/, 'Files and confinement', I],
    [/^gio mime/, 'Open with', U],
    [/^"open with"/, 'Open with', I],
    [/^pdfcraft-cli|^a selection on drawn pages|^the comment cards beside a PDF/, 'PDF (PdfCraft)', U],
    [/^PdfCraft|^PDF/, 'PDF (PdfCraft)', I],
    [/^notes:|^note windows/, 'Notes', I],
    [/^MCPs:/, 'MCP servers', I],
    [/^run details|^activity tracking|^a run records the activity|^a run shows its title|^npm run new-run|^leftovers|^cleanup after context/, 'Activities and runs', I],
    [/^launcher keeps user text/, 'Launching AI tools', U],
    [/^launch |^install plans|^a missing installable|^run-tool:|^non-ASCII|^app plugins|^plugins per project|^terminal tabs|^calling into a terminal/, 'Launching AI tools', I],
    [/^tags /, 'Tags', I],
    [/^operations|^operation recipe|^an operation keeps|^Moriarty declares/, 'Multi-agent operations', I],
    [/^tree:|^a video reads|^a pasted picture/, 'Files and confinement', I],
    [/^Settings › General/, 'Settings', I],
    [/^agent library|^agents in operations|^agents per project|^agents created/, 'Agents', I],
    [/^skill registry|^create skill|^global tab|^set up:|^blank project|^upload of skills and agents|^upload from a zip|^bring to a project/, 'Skills and set up', I],
    [/^linked folder|^open a folder|^repository tab/, 'Linked folder', I],
    [/^markdown|^docx extraction|^spreadsheet number/, 'Rendering', U],
    [/^installer|^installed copies/, 'Installer', I],
    [/^UI requests/, 'App bridge (IPC)', I],
    [/^workspaces/, 'Workspaces', I],
    [/^search|^expanded search/, 'Search', I],
    [/^craft apps:/, 'ArtCraft apps download', U],
    [/^craft download:/, 'ArtCraft apps download', I],
    [/^IDE shortcut/, 'Finding the AI tools', I],
    [/^my AIs:/, 'Finding the AI tools', I],
    [/^suspending moves|^"Open in Moki"/, 'Projects', I],
    [/^files: exported/, 'Files and confinement', I],
    [/^markers:|^source code opens|^code comments:/, 'Rendering', I],
    [/^an activity pinned/, 'Activities', I],
    [/^Deliveries:/, 'Activities and runs', I],
    [/^workspace scratch files|^an activity effort level|^files mentioned with @/, 'Launching AI tools', I],
  ];

const RULES = {
  'hudson.test.ts': [[/./, 'Activities and runs', I]],
  'md-raw.test.ts': [[/./, 'Rendering', U]],
  'note-assist.test.ts': [[/./, 'Notes', U]],
  'terminal-drop.test.ts': [[/./, 'Launching AI tools', U]],
  'desktop-files.test.ts': DESKTOP,
  'desktop-install.test.ts': DESKTOP,
  'desktop-launch.test.ts': DESKTOP,
  'desktop-operations.test.ts': DESKTOP,
  'desktop-projects.test.ts': DESKTOP,
  'desktop-skills.test.ts': DESKTOP,
  'html-comments.test.ts': [[/^HTML comment service/, 'Files and confinement', I], [/./, 'Rendering', U]],
  'html-preview.test.ts': [[/./, 'Files and confinement', U]],
  'office-editor.test.ts': [[/^Office service|^legacy conversion/, 'Rendering', I], [/./, 'Rendering', U]],
  'office-native.test.ts': [[/./, 'Rendering', I]],
  'project-watch.test.ts': [[/./, 'Files and confinement', U]],
  'framework.test.mjs': [
    [/^real repository|^fixture passes|^qa assistant/, 'Framework', I],
    [/./, 'Framework', U],
  ],
  'mcp.test.ts': [
    [/^Claude Code started|^Cursor started|^sync with Cursor|^service:|^an operation run|^the IDE Companion|^probe/, 'MCP servers', I],
    [/./, 'MCP servers', U],
  ],
  'companion.test.ts': [[/./, 'IDE: context and MCP server', I]],
  'companion-api.test.ts': [[/./, 'IDE: panel API', I]],
  'dialogs.test.ts': [[/./, 'Dialogs', U]],
  'doc-check.test.mjs': [[/./, 'Rendering', U]],
  'doc-render.test.mjs': [[/./, 'Rendering', U]],
  'excalidraw-spec.test.mjs': [[/./, 'Rendering', U]],
  'heading-anchors.test.ts': [[/./, 'Rendering', U]],
  'internal-links.test.ts': [[/./, 'Rendering', U]],
  'project-defaults.test.ts': [[/./, 'Projects', U]],
  'run-origin.test.ts': [[/./, 'Activities and runs', U]],
  'specialists.test.ts': [[/./, 'Agents', I]],
  'tab-groups.test.ts': [[/./, 'Tabs and views', U]],
  'workspace-view-state.test.ts': [[/./, 'Tabs and views', U]],
  'terminal-links.test.ts': [[/./, 'Launching AI tools', U]],
  'theme.test.ts': [[/./, 'Theme', U]],
  'tags.test.ts': [[/./, 'Tags', U]],
  'tool-path.test.ts': [[/./, 'Finding the AI tools', U]],
  'md-comments.test.ts': [[/./, 'Rendering', U]],
  'code-comments.test.ts': [[/./, 'Rendering', U]],
  'markers.test.ts': [[/./, 'Rendering', U]],
  'note-move.test.ts': [[/./, 'Notes', I]],
  'project-merge.test.ts': [[/./, 'Projects', I]],
  'tree-move.test.ts': [[/./, 'Files and confinement', I]],
  'md-preserve.test.ts': [[/./, 'Rendering', U]],
  'diagram-source.test.ts': [[/./, 'Rendering', U]],
  'diagrams.test.ts': [[/./, 'Rendering', U]],
  'slash-apply.test.ts': [[/./, 'Notes', U]],
  'home-sections.test.ts': [[/./, 'Projects', U]],
  'code-highlight.test.ts': [[/./, 'Rendering', U]],
  'pdf-local.test.ts': [[/./, 'PDF (PdfCraft)', U]],
  'usage.test.ts': [[/./, 'Status bar usage', U]],
  'terminals.test.ts': [[/./, 'Launching AI tools', U]],
  'search.test.ts': [[/./, 'Search', I]],
  'search-cache.test.ts': [[/./, 'Search', U]],
  'debounce.test.ts': [[/./, 'Rendering', U]],
  'diagram-cache.test.ts': [[/./, 'Rendering', U]],
  'diagram-comments.test.ts': [[/./, 'Diagrams', I]],
  'diagram-render.test.ts': [[/./, 'Diagrams', I]],
  'diagram-viewport.test.ts': [[/./, 'Diagrams', U]],
  'routines.test.ts': [[/^the next daily|^a missed slot|^weekly days|^the first snapshot/, 'Routines', U], [/./, 'Routines', I]],
  'configurator.test.ts': [[/^the plan keeps/, 'Configurador', U], [/./, 'Configurador', I]],
  'parse-worker.test.ts': [[/./, 'Rendering', U]],
  'file-protocol.test.ts': [[/./, 'Files and confinement', U]],
  'electron-args.test.ts': [[/./, 'Launching AI tools', U]],
  'chromium-switches.test.ts': [[/./, 'Launching AI tools', U]],
  'lazy-module.test.ts': [[/./, 'Rendering', U]],
  'perf-proc-stats.test.ts': [[/./, 'Framework', U]],
  'tab-refresh.test.ts': [[/./, 'Workspaces', U]],
  'activity-launches.test.ts': [[/./, 'Activities', U]],
  'i18n.test.ts': [[/./, 'Translations', U]],
  'icon-font.test.mjs': [[/./, 'IDE icon', U]],
  'wiki.test.mjs': [[/./, 'Documentation', U]],
  'favorites.test.ts': [[/^only the known/, 'Favorites', I], [/./, 'Favorites', U]],
  'activities.test.ts': [[/^service:|^launching:/, 'Activities', I], [/./, 'Activities', U]],
  'ai-accounts.test.ts': [[/./, 'AI accounts', U]],
  'app-update.test.ts': [[/./, 'Installer', U]],
  'chat-actions.test.ts': [[/./, 'Chat', U]],
  'chat-charts.test.ts': [[/./, 'Chat', U]],
  'chat.test.ts': [[/^chat service|^chat conversations|^chat queue|^chat model/, 'Chat', I], [/./, 'Chat', U]],
  'configure-bundle.test.ts': [[/./, 'Configurador', I]],
  'doc-images.test.ts': [[/./, 'Rendering', U]],
  'evolution.test.ts': [[/./, 'Agents', I]],
  'ide-chat.test.ts': [[/./, 'Chat', U]],
  'is-main.test.mjs': [[/./, 'Framework', U]],
  'lab.test.ts': [[/./, 'Rendering', U]],
  'math-formulas.test.ts': [[/./, 'Math graphs', U]],
  'math.test.ts': [[/./, 'Math graphs', U]],
  'math3d.test.ts': [[/./, 'Math graphs', U]],
  'mcp-bundle.test.mjs': [[/./, 'MCP servers', I]],
  'operations-ui.test.ts': [[/./, 'Multi-agent operations', U]],
  'preferences.test.ts': [[/./, 'Settings', U]],
  'notify.test.ts': [[/./, 'Notifications', U]],
  'voice.test.ts': [[/./, 'Chat', U]],
  'review-comments.test.ts': [[/./, 'Multi-agent operations', U]],
  'slide-notes.test.ts': [[/./, 'Rendering', U]],
  'slides.test.ts': [[/./, 'Rendering', U]],
  'word-live.test.ts': [[/./, 'Word open outside Moki', U]],
  'workspace-sync.test.ts': [[/./, 'Workspaces', U]],
};

const unescape = (s) => s.replace(/\\(['"`\\])/g, '$1');
const cell = (s) => s.replace(/\|/g, '\\|');

function scan(rel) {
  const lines = readFileSync(join(root, rel), 'utf8').split(/\r?\n/); // a checkout or an editor on Windows may leave CRLF
  const out = [];
  let block = '';
  lines.forEach((line, i) => {
    const d = line.match(DESCRIBE);
    if (d) { block = unescape(d[2]); return; }
    const m = line.match(TITLE);
    if (!m) return;
    const skip = m[1] ? 'skipped' : /skip:\s*process\.platform === 'win32'/.test(m[4]) ? 'skipped on Windows' : '';
    out.push({ title: unescape(m[3]), line: i + 1, block, skip });
  });
  return out;
}

const rows = [];
for (const file of readdirSync(join(root, 'tests')).filter((f) => /\.test\.(ts|mjs)$/.test(f)).sort()) {
  const rules = RULES[file];
  if (!rules) throw new Error(`tests/${file}: add its rules to scripts/catalog-tests.mjs`);
  for (const t of scan(`tests/${file}`)) {
    const rule = rules.find(([re]) => re.test(t.title));
    if (!rule) throw new Error(`tests/${file}:${t.line}: no rule classifies "${t.title}"`);
    rows.push({ ...t, file: `tests/${file}`, area: rule[1], kind: rule[2] });
  }
}
// Interface tests: their area is their describe block ("Moki settings" -> "Settings (UI)"), so it never shares a name with a code area.
const blockName = (b) => { const n = b.replace(/^Moki /, ''); return `${n.charAt(0).toUpperCase()}${n.slice(1)} (UI)`; };
for (const t of scan('tests/ui/app.spec.ts')) rows.push({ ...t, file: 'tests/ui/app.spec.ts', area: blockName(t.block), kind: 'Interface' });

for (const [file, area] of [['diagrams.spec.ts', 'Rendering (UI)'], ['hudson.spec.ts', 'Activities and runs (UI)'], ['internal-links.spec.ts', 'Rendering (UI)'], ['md-edit.spec.ts', 'Rendering (UI)'], ['note-assist.spec.ts', 'Notes (UI)'], ['notes-layout.spec.ts', 'Projects (UI)'], ['terminal-images.spec.ts', 'Launching AI tools (UI)'], ['wiki-shots.spec.ts', 'Documentation (UI)'], ['voice.spec.ts', 'Voice in the chat (UI)']]) {
  for (const t of scan('tests/ui/' + file)) rows.push({ ...t, file: 'tests/ui/' + file, area, kind: 'Interface' });
}
for (const t of scan('tests/ui/workspace-features.spec.ts')) rows.push({ ...t, file: 'tests/ui/workspace-features.spec.ts', area: 'Document editors (UI)', kind: 'Interface' });

// Areas in reading order: the app's main objects first, then the IDE, then the framework and tooling.
const ORDER = ['Projects', 'Files and confinement', 'Open with', 'PDF (PdfCraft)', 'Notes', 'Rendering', 'Search', 'Workspaces', 'Tabs and views', 'Theme', 'Dialogs', 'Tags', 'Launching AI tools', 'Finding the AI tools', 'Activities', 'Favorites', 'Activities and runs', 'Agents', 'Multi-agent operations', 'Skills and set up', 'Linked folder', 'MCP servers', 'App bridge (IPC)', 'Installer', 'Status bar usage', 'Translations', 'IDE: panel API', 'IDE: context and MCP server', 'IDE icon', 'Framework', 'Documentation'];
const rank = (a) => { const i = ORDER.indexOf(a); return i < 0 ? ORDER.length : i; };

// The texts of the page in each language; the scenarios stay as the test titles (English, as in the code).
const TEXT = {
  en: {
    out: 'docs/test-catalog.md', up: '../', title: 'Test catalog',
    intro: (n) => `Every automated test scenario of Moki, one row each: ${n} scenarios. The scenario is the test's title, which says the behaviour it checks. How the suites run and how tests are written: [Automated tests](testing.md).`,
    generated: '> Generated by `npm run test-catalog` from the test files; do not edit by hand. Run it again after adding or renaming a test.',
    totals: 'Totals', kind: 'Kind', scenarios: 'Scenarios', area: 'Area', scenario: 'Scenario', where: 'Where',
    kinds: { Unit: 'Unit', Integration: 'Integration', Interface: 'Interface' },
    code: 'Unit and integration tests', codeRun: 'Run with `npm test`.',
    ui: 'Interface tests', uiRun: 'Run with `npm run test:ui`. Each area is a block of `tests/ui/app.spec.ts`; its scenarios run in order on the same window.',
    skip: { skipped: 'skipped', 'skipped on Windows': 'skipped on Windows' },
    areas: {},
  },
  pt: {
    out: 'docs/pt-BR/test-catalog.md', up: '../../', title: 'Catálogo de testes',
    intro: (n) => `Todos os cenários de teste automatizado do Moki, um por linha: ${n} cenários. O cenário é o título do teste, que diz o comportamento verificado; os títulos vêm de \`docs/pt-BR/test-scenarios.json\` (o original, em inglês, está no código). Como as suítes rodam e como os testes são escritos: [Testes automatizados](testing.md).`,
    generated: '> Gerado pelo `npm run test-catalog` a partir dos arquivos de teste; não edite à mão. Rode de novo depois de criar ou renomear um teste.',
    totals: 'Totais', kind: 'Tipo', scenarios: 'Cenários', area: 'Área', scenario: 'Cenário', where: 'Onde',
    kinds: { Unit: 'Unidade', Integration: 'Integração', Interface: 'Interface' },
    code: 'Testes de unidade e de integração', codeRun: 'Rodam com `npm test`.',
    ui: 'Testes de interface', uiRun: 'Rodam com `npm run test:ui`. Cada área é um bloco de `tests/ui/app.spec.ts`; os cenários dela rodam em ordem, na mesma janela.',
    skip: { skipped: 'pulado', 'skipped on Windows': 'pulado no Windows' },
    areas: {
      Projects: 'Projetos', 'Files and confinement': 'Arquivos e confinamento', 'Open with': 'Abrir com', 'PDF (PdfCraft)': 'PDF (PdfCraft)',
      Notes: 'Notas', Rendering: 'Renderização', Search: 'Busca', Workspaces: 'Workspaces', Tags: 'Tags', 'Launching AI tools': 'Abrir as ferramentas de IA',
      'Activities and runs': 'Atividades e execuções', Agents: 'Agentes', 'Multi-agent operations': 'Operações multiagente', 'Skills and set up': 'Skills e configuração',
      'Linked folder': 'Pasta vinculada', 'MCP servers': 'Servidores MCP', 'App bridge (IPC)': 'Ponte do app (IPC)', Installer: 'Instalador',
      'Status bar usage': 'Uso na barra de status', Translations: 'Traduções', 'IDE: panel API': 'IDE: API do painel', 'IDE: context and MCP server': 'IDE: contexto e servidor MCP',
      'Tabs and views': 'Abas e visões', Theme: 'Tema', Dialogs: 'Diálogos', Notifications: 'Notificações',
      'IDE icon': 'Ícone da IDE', Framework: 'Framework', Documentation: 'Documentação',
      'Rendering (UI)': 'Renderização (UI)', 'Activities and runs (UI)': 'Atividades e execuções (UI)', 'Notes (UI)': 'Notas (UI)', 'Projects (UI)': 'Projetos (UI)', 'Launching AI tools (UI)': 'Abrir ferramentas de IA (UI)', 'Documentation (UI)': 'Documentação (UI)', 'Document editors (UI)': 'Editores de documentos (UI)', 'Settings (UI)': 'Configurações (UI)', 'Voice in the chat (UI)': 'Voz no chat (UI)', 'Tags (UI)': 'Tags (UI)', 'Workspaces (UI)': 'Workspaces (UI)', 'Project tree (UI)': 'Árvore do projeto (UI)',
      'Operations in a project (UI)': 'Operações num projeto (UI)', 'Terminals outlive the project screen (UI)': 'Terminais que continuam fora do projeto (UI)',
      'MCP servers list (UI)': 'Lista de servidores MCP (UI)', 'PDF comments (UI)': 'Comentários em PDF (UI)',
      'Finding the AI tools': 'Encontrar as ferramentas de IA', Activities: 'Atividades', 'Activities (UI)': 'Atividades (UI)', Favorites: 'Favoritos', 'Favorites (UI)': 'Favoritos (UI)', 'Settings without a project (UI)': 'Configurações sem projeto (UI)',
      'My AIs and the project panel (UI)': 'Minhas IAs e o painel do projeto (UI)',
      'Run details panel (UI)': 'Painel de detalhes da execução (UI)', 'Tree rename (UI)': 'Renomear na árvore (UI)', 'Start screen rename (UI)': 'Renomear na tela inicial (UI)',
      'Markdown selection (UI)': 'Seleção no Markdown (UI)', 'Comments in the editor (UI)': 'Comentários no editor (UI)', 'One view for Markdown (UI)': 'Uma visão para o Markdown (UI)',
      'Tables in the editor (UI)': 'Tabelas no editor (UI)', 'Requests (UI)': 'Pedidos (UI)', 'Project defaults (UI)': 'Padrões do projeto (UI)',
      'Tab groups and split views (UI)': 'Grupos de abas e visões divididas (UI)', 'ArtCraft apps download': 'Download dos apps ArtCraft',
    },
  },
};

// The Portuguese titles of the scenarios (title in the code -> translation); one missing shows in English, with a warning.
const PT = JSON.parse(readFileSync(join(root, 'docs', 'pt-BR', 'test-scenarios.json'), 'utf8'));
const missing = rows.filter((r) => !PT[r.title]).map((r) => r.title);

// GitHub's heading anchors: lower case, letters (accented too), digits, spaces as hyphens.
const anchor = (a) => a.toLowerCase().replace(/[^\p{L}\p{N} -]/gu, '').replace(/ /g, '-');
const areasOf = (ui) => [...new Set(rows.filter((r) => (r.kind === 'Interface') === ui).map((r) => r.area))].sort((a, b) => rank(a) - rank(b));
const areas = [...areasOf(false), ...areasOf(true)];

function render(lang) {
  const tx = TEXT[lang];
  const name = (a) => tx.areas[a] ?? a;
  const scenario = (title) => (lang === 'pt' ? PT[title] ?? title : title);
  const link = (r) => `[${r.file.replace('tests/', '')}:${r.line}](${tx.up}${r.file}#L${r.line})`;
  const table = (list) => [`| # | ${tx.scenario} | ${tx.kind} | ${tx.where} |`, '|---|---|---|---|',
    ...list.map((r, i) => `| ${i + 1} | ${cell(scenario(r.title))}${r.skip ? ` *(${tx.skip[r.skip] ?? r.skip})*` : ''} | ${tx.kinds[r.kind]} | ${link(r)} |`)].join('\n');
  const section = (a) => [`### ${name(a)}`, '', table(rows.filter((r) => r.area === a)), ''];
  const kinds = ['Unit', 'Integration', 'Interface'];
  return [
    `# ${tx.title}`, '',
    tx.intro(rows.length), '',
    tx.generated, '',
    `## ${tx.totals}`, '',
    `| ${tx.kind} | ${tx.scenarios} |`, '|---|---|', ...kinds.map((k) => `| ${tx.kinds[k]} | ${rows.filter((r) => r.kind === k).length} |`), '',
    `| ${tx.area} | ${kinds.map((k) => tx.kinds[k]).join(' | ')} |`, '|---|---|---|---|',
    ...areas.map((a) => `| [${name(a)}](#${anchor(name(a))}) | ${kinds.map((k) => rows.filter((r) => r.area === a && r.kind === k).length || '').join(' | ')} |`), '',
    `## ${tx.code}`, '', tx.codeRun, '',
    ...areasOf(false).flatMap(section),
    `## ${tx.ui}`, '', tx.uiRun, '',
    ...areasOf(true).flatMap(section),
  ].join('\n');
}

if (missing.length) console.warn(`Translate in docs/pt-BR/test-scenarios.json (shown in English meanwhile):\n${missing.map((t) => `  ${t}`).join('\n')}`);
for (const lang of Object.keys(TEXT)) writeFileSync(join(root, TEXT[lang].out), render(lang));
console.log(`docs/test-catalog.md and docs/pt-BR/test-catalog.md: ${rows.length} scenarios in ${areas.length} areas`);
