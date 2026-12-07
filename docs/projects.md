# Projects and workspaces

## Workspaces

A **workspace** is a folder with its own projects, tags and settings — one per company, client or area, for example. The first screen lists them; the last one opened is marked.

- **Create a workspace** — in `workspaces/<name>/` inside the Moki folder, or in a folder you choose.
- **Open a folder as a workspace** — Moki adds a `projects/` folder inside it.
- **Switch** at the bottom of the project list, or go back to the list with *Manage workspaces…*. Work in progress keeps running: an AI still answering in a chat, AI terminals and operation steps go on in their own workspace, and the workspace menus mark it **● running**. Its chats and terminals are there when you come back. Only closing Moki stops them.

Projects of one workspace never see another one.

### Using a workspace on several computers

A workspace is a plain folder, so a sync app carries it between computers, as with an Obsidian vault. Use one computer at a time.

1. Install the sync app (Google Drive for desktop, OneDrive...) on each computer. In Google Drive, choose **Mirror files**, not **Stream files**: streamed files are only downloaded when opened, so Moki and the AIs may not see them.
2. For a new workspace, choose **In Google Drive** when creating it: Moki finds the Drive folder and creates it in `My Drive/Moki/<name>`. For an existing one, with Moki closed, move the workspace folder into the synced folder and wait for it to upload.
3. On the other computer, wait for it to download, then open the folder as a workspace in Moki.

What travels: projects, context, inbox, notes, runs, chats and your library. What stays on each computer: the AI logins, the app settings and MCP connections.

- **Linked folders.** Each computer keeps its own path to a project's linked folder. On a computer where it is not linked yet, the project says where it was linked and offers **Choose the folder on this computer**; the other computer's path stays.
- **Open on another computer.** Moki marks the workspace as open (`.moki-open.json`, refreshed every minute). Opening it while another computer has it open asks first, and a bar stays while both do. It is a warning, never a lock.
- **Conflicting copies.** When both computers changed a file, the sync app keeps both (`state (1).json`). Moki lists them when the workspace opens; choose the version that stays and the other goes to the trash.
- **Size.** Big files (videos, datasets, `.venv`) slow the first sync and use the storage of the account: keep them outside the workspace when you can.

## Projects

A project is one body of work. Its id is short and lowercase (`billing-portal`) and its folder is `workspace/projects/<id>/`.

**Create one** with the **+** of the project list:

| You press | What happens |
|---|---|
| **Enter** (*Create project*) | It opens right away with its standard folders and nothing to set up. Context files appear as activities need them. |
| **Create and customize…** | Name, optional tags, and how the context starts: **Empty**, or **Planned with the AI** — the AI asks what it needs and writes a plan; context files appear only after you approve it. |

**Open a folder** you already have (the system's code, its documentation): a folder already linked opens its project; a new one asks a name, creates the project and links it. The linked folder shows first in the tree, live — its files are the originals, `.md` and `.txt` are edited in place, and `.git`, `node_modules`, build folders and hidden files are left out. AI settings found in the folder are copied to `.moki-backup/` inside it; nothing else changes.

**More folders in a project.** In a project you already have, the 🔗 button (top of the file tree or the bar on the left) links another folder — code to build on, documents. The first folder linked is the **main** one: the AI starts there and its `.claude` holds the project's agents and skills. The others show in the tree the same way, with **Open in the IDE**, and the AI is told where they are. Right-click a linked folder to **Make it the main folder** or **Unlink the folder** (the folder and its files stay).

On the start screen, **pin** a project to keep it on top, or **hide** one (its files stay; it moves under *Hidden*). **Deleting a project for good** asks you to type a word, and does not use the trash.

**Suspend** a project you are not using (right click on it) to save machine resources: its folder moves to `workspace/suspended/`, so routines, search, the AI tools and the IDE extension stop reading it, and nothing in it changes. A project with a terminal or a routine still running is not suspended. It shows under *Suspended*; a click resumes it as it was.

**Merge** a project into another (right click › *Merge into another project…*) when two projects turn out to be one. Everything is copied into the project you choose, and nothing there is overwritten: a note or file whose name is taken gets a number (`ideias-2.md`) and keeps its title, and the PDF notes, comments, code notes, tags and links between notes follow the new names. A confirmed context file both projects have stays beside the other one (`glossary-<project>.md`) with an entry in `proposed-updates.md` to consolidate it; the activity log and proposed updates are added to the other project's. The preview shows all of this before you type the receiving project's name to confirm. The merged project is then suspended, with its own copy of everything, so you can resume it if something is not right. If anything fails midway, the receiving project is left as it was.

### Inside a project folder

```text
workspace/projects/billing-portal/
├── project.json          # name, language, linked folder, tags, defaults
├── context/              # confirmed knowledge only
├── proposed-updates.md   # what the AI noticed, waiting for you
├── activity-log.md
├── inbox/                # files you hand to the AI
├── notes/
├── temporary/            # scratch files, deleted once used
└── runs/<run-id>/        # one folder per piece of work that delivered something
```

## Skills and agents in the project panel

The **Skills and agents** card lists this project’s own items, linked global skills and enabled/default agents. Click an item to use it with the AI, or drag it onto an open AI terminal to paste its request without sending it. An AI opened in the project is also told which project items are available. Context files and saved notes have **Use in the terminal** in their menu; a saved note also has that icon in its header.

## Context: what is known

`context/` holds only what is **confirmed** about the system — business rules, glossary, flows, permissions, environments. It is the only text the AI treats as known.

- When you confirm a definition in the conversation, the AI asks in one line: *Save this to the project context?* — answer yes and it is written there.
- Something the AI noticed but you did not confirm goes to **proposed updates** (under *Tracking*) and waits for your decision.
- [Hudson](runs.md#hudson-organizes-what-runs-leave-behind) can also bring documents from runs into the context.

## Tags: sharing between projects

Tags connect projects of the same workspace. Give a project or a single file a tag (under the project name, or in the bar above an open file); type a new name to create one.

A project with a tag can use, in its activities:

- the **confirmed context** of every other project with that tag — never their inbox, runs or evidence;
- every **file** tagged with it, in any project.

When you start an activity, a step *Which context should the AI consider?* lists those files, all checked; uncheck what this activity should not use. The AI reads them only, writes nothing in the other projects, and says which project each piece came from.

## Language

The conversation follows the language you write in. Deliverables are in **English** unless the project sets `"deliverableLanguage": "pt-BR"` in `project.json` or you ask for another language. Quoted messages stay in their original language.

## Coming back later

Close the app whenever you want. A run that stops at an approval or a question records where it is; ask the AI to continue it — in the same tool or another — and it reads that, tells you where you stopped, and goes on. The AI tools do not share a memory: **the files are the memory**.

## Sharing a project with a team

Put **that project folder** in its own private Git repository. It already ignores `runs/`, `inbox/` and `temporary/`. Project data never goes in Moki's public repository.

## Where things live

| What | Where |
|---|---|
| The app and your projects, after the installer | `Documents/Moki` |
| Other workspaces | `workspaces/<name>/` in the Moki folder, or the folder you chose |
| One project | `workspace/projects/<id>/` |
| One piece of work | `.../runs/<run-id>/` — deliverables in `outputs/` |
| Skills and agents of one project | `workspace/projects/<id>/skills` and `agents`, or `<linked folder>/.claude/` |
| Skills and agents of every project | `~/.claude/skills`, `~/.agents/skills`, `~/.claude/agents` |
| Your copies of built-in agents | `workspace/library/agents/` |
| Tags | `workspace/tags.json`, `project.json` → `tags`, and `tags.json` inside a project |

## See also

- [Privacy and isolation](privacy-and-isolation.md) — what the AI can and cannot read.
- [Runs and deliverables](runs.md) — what happens in `runs/`.
