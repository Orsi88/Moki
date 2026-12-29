# Settings

## Settings (the ⚙️ of the icon rail)

Settings uses a sidebar grouped into **Your workspace**, **Connections** and **Preferences**. Choose a section with the mouse or the Up/Down keys; Home/End moves to the first/last section. The sidebar becomes an icon rail in a narrow window. Each section keeps its own task-specific search and actions. The ☆ on a card makes it a favorite: favorites come first in their list.

For plain-language setup from a terminal, ask for the `configurador` agent. It reads the existing configuration, shows a plan in the chat and applies the approved steps with `npm run configure`, through the same checks as these screens. It works in the chat of the installed app too: the installer ships the command with everything it needs (Node.js 20 or later on the computer, as for the other commands).

| Tab | What you do there |
|---|---|
| **Agents** | Roles with instructions and optional skills. Duplicate a built-in one, or create your own; tags say which projects it reaches. See [Agents and operations](agents.md). |
| **Activities** | The ready-made requests of **Call…**: Moki's, and your own — what to ask, of which skill, agent, workflow or operation, with which files. See [Activities](activities.md). |
| **My AIs** | The AI tools Moki opens, each with its version. **Make default** sets the one requests start in. **Copy diagnostic** copies where each AI was looked for, to attach to an issue. **Install** a missing terminal AI (it shows the official command and runs it only after you type `y`). For VS Code and Cursor, install the Moki extension — see [Moki in the IDE](ide.md). |
| **Operations** | Agents linked by arrows into a multi-agent operation. See [Agents and operations](agents.md). |
| **Skills** | What is installed, what ships with Moki, and **Add a skill**: search the public [SkillMD](https://skillmd.com) registry, describe one for your AI to draft, or **upload** skills and agents from a `.claude` folder (agents in subfolders included) or a `.zip`. With a project open you choose **all projects** or **this project only**. You choose and confirm before anything is installed. The **Plugins** tab turns the optional plugins on per project. |
| **MCP servers** | The tools the AI gets — browsers, databases, trackers — for every project or for chosen ones. See [MCP servers](mcp-servers.md). |
| **Templates** | Font, alignment of the body text (left or justified), colors, header, footer, logo and watermark of the PDF, Word and Excel files activities generate; tags say which projects use each one. **Upload a base file** (.docx, .xlsx, .md or .pdf; .doc and .xls are converted) and the AI follows its structure and formatting for new documents, like a model attached in a chat, with an optional note on what to keep. |
| **Markers** | The icons you put on comments (⭐ Important, 🔍 To review…), each with a name, a color (the color of the areas it marks) and what it means. The AIs read the meanings in `workspace/markers.json`. See [Files and editor](files-and-editor.md#comments). |
| **Themes** | The look of Moki, like Obsidian's Appearance: palette and mode, an accent colour of your own, terminal and document themes, your own CSS themes and snippets, fonts, text size and zoom. See [Themes](#themes). |
| **General** | Preferences of the workspace, for every project: the folder of pasted pictures, where exports are offered, how a Markdown file opens, the deliverable language of new projects, the notifications, the voice in the chat, and Moki's version. See [General](#general). |
| **Routines and notifications** | Scheduled project checks, completed analyses awaiting review, execution history and workspace preferences. |

### General

Kept in `<workspace>/preferences.json`, so they travel with the workspace and hold for all its projects.

| Setting | What it does |
|---|---|
| **Folder of pasted pictures** | The folder, beside the document, where a pasted or dropped picture is saved (`images` by default). A name, not a path. |
| **A Markdown file opens** | In the formatted editor (**To edit**) or for reading (**To read**). A very large file still opens in the source view. |
| **Export folder** | **Choose…** a folder and the save dialog of exports and copies opens there; **Clear** goes back to where the system last saved. |
| **Deliverable language** | The `deliverableLanguage` of projects created from now on; each project can still change its own. |
| **Notifications** | One line per kind: **An AI answered in a chat** (or stopped with an error), **An activity finished** (or waits for your approval or answer, or is blocked) and **A step of an operation** (delivered, waits for your approval, or failed). Each is **Off**, **On, no sound**, or on with a sound (Chime, Bell, Pop, Double beep); ▶ plays it. |
| **Voice in the chat** | **Speech recognition**: **Fast** (Whisper base) or **Accurate** (Whisper small), downloaded once the first time you use the microphone, after you agree: on a computer with a compatible graphics card (WebGPU) the version that runs on it, about three times faster (about 150 MB or 490 MB); otherwise the one for the processor (about 80 MB or 250 MB). The text appears while you talk, at each pause. **Reading voice** and **Reading speed** of the speaker on each answer (▶ listens to the voice). The audio never leaves your computer. |
| **Version** | The Moki you are running; **Check now** asks GitHub for the latest release. |

**Notifications.** A notice is a system notification with the project's name and what happened; a click brings Moki to the front and opens that chat, activity or operation. It is not shown while Moki has the focus and shows that very chat or run. Windows does not let a notification choose its sound, so the notification is silent and Moki plays the kind's sound itself (tones Moki makes, no audio files). Activities and operations are noticed for projects with a terminal running, checked every few seconds, also with Moki in the background (**Keep Moki in the background**). A project turns its notices off in its settings (**Notifications**).

**Updating Moki.** Moki asks GitHub for its latest release a few seconds after it opens and every six hours. When there is a newer one, the update button of the icon rail (the circle with an arrow) shows a dot. Click it and confirm: Moki saves what is open, downloads the installer, checks its SHA-256 against the release, closes, installs it and opens again. Open terminals are closed. Nothing is downloaded without a published checksum. On macOS and Linux, and in a copy run from the source code, the button opens the release page instead. Without a newer version, a click checks now. The file list's **Refresh** moved to the project folder's ⋯ menu (**Refresh the file list**).

### Themes

Each line is one setting, with its control on the right:

| Setting | What it does |
|---|---|
| **Appearance** | Moki's palette, light/dark/system, and the terminal and document themes. |
| **Accent colour** | One of the palette's colours or any colour you pick; ↺ goes back to the palette's. |
| **Theme** | A `.css` file of `<workspace>/.moki/themes`, applied over Moki. The folder icon opens it, the reload icon reads it again. |
| **CSS snippets** | Each `.css` of `<workspace>/.moki/snippets` with a switch; several can be on. |
| **Fonts** | Interface, text and code fonts (your installed fonts are suggested) and the text size of documents. |
| **Zoom** | The whole window, 80% to 150%; also **Ctrl + Shift + scroll**. |

**Restore default** turns all of it off. Themes and snippets belong to the workspace (like an Obsidian vault); the other choices stay on this computer.

### Routines and notifications

For setup from the first connection to a successful reading, follow [Routines and notifications](routines.md) and [Connect an MCP server](mcp-servers.md#connect-a-server-step-by-step).

**Routines** lists the project, schedule, next check and state. Open a routine to edit its objective, sources, schedule and response mode. A source is a **query in a connection** (called again on every run; every record it returns is followed), **project files** or a **project folder**: each run shows what is new, what changed and what is gone. Weekly schedules show weekdays; monthly schedules show the day; intervals are entered in minutes. **Run now** starts one check; the additional actions pause, resume, duplicate or archive it. Archiving preserves history.

**Approvals** shows completed analyses and the exact proposed file contents. A finding without file changes asks for acknowledgment. A file update requires explicit approval, validates every original file before writing, and recovers interrupted applications through a journal. Analyses still being prepared cannot be approved.

**History** shows execution progress, warnings and errors. A routine waiting on its AI stays waiting until the analysis and operation handoff arrive. **Preferences** controls scheduling, background execution, startup, concurrent analyses (0 pauses AI analysis) and history retention. In-app and system notifications are chosen independently inside each routine. A notification opens its routine or proposal without approving it.

## Project settings

The sliders next to the project's name in the panel (or the ⋯ of the project folder) open the project's own settings — one section per kind:

| Section | What it sets |
|---|---|
| **Project** | The name and the description. |
| **When an AI opens here** | Optional instructions sent to every AI opened without choosing something. |
| **Agents** | The agents the project enables; the ★ makes one a default. |
| **Skills, Activities, Operations** | The defaults of each kind — several if you want. |
| **Your activities, Templates** | Checking one gives it the project's tag (the same tag Settings shows); the template in use styles the deliverables. |
| **MCP servers** | The ones the project gets (read-only here; change them in Settings). |
| **Notifications** | **Notify me about this project**: on by default (`project.json` `notify`); off, the project gives no notices. Which kinds notify, and their sounds, are in [General](#general). |
| **Plugins** | Extras loaded only in the Claude Code and Codex sessions opened from this project: **caveman** (terse replies, fewer tokens), **codegraph** (a code index of the linked folder for the AI; needs the codegraph command and a linked folder, which Moki indexes once; telemetry off) and **superpowers** (development workflow skills: brainstorming, plans, test-driven development, debugging, code review). ponytail (simplest code that works) and rtk (shorter shell output) are always on. Off until you turn them on; a change applies to the next session. |

An AI opened in the project starts with these defaults: with **one activity that needs no files** as the only default it starts right away; otherwise it takes the default agent's role, uses the default skills, says in a line what is set up, and waits. An activity you choose in **Call…** goes without them.

### Bring to this project

At the top of the project settings: drop a `.md`, a skill folder, a whole `.claude` folder (agents in subfolders included) or a `.zip`. Moki sorts what it finds — skills, agents, activities — blocks what is unsafe or already there, and installs only what you confirm. **Select all** and **Clear selection** work per kind and per folder.

Choose where it goes:

- **All projects** (the default) — skills go to your user folder and are linked here; agents and activities go among yours, so every project has them;
- **This project only** — everything goes into this project's own folders.

What the project has then shows in the **Skills and agents** card of its panel.

## See also

- [Calling activities, agents and skills](call.md)
- [AI terminals](ai-terminals.md)
