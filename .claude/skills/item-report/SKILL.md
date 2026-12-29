---
name: item-report
description: Prepares and registers items in Azure DevOps or Jira - bugs and defects, but also tasks, impediments, technical debt, improvements, suggestions, test cases or any type the project's tracker has. Asks which item type to create (no default), loads that type's template, fills it from the material the QA gives (description, test evidence, failure pre-analysis, notes), asks only for what is missing, never fills fields by assumption, applies the extra rules of problem items (expected and obtained results with their origin, reproduction, severity and priority) when the type is a problem, searches for open and resolved duplicates, and publishes through dispatch only after the exact preview is approved. Use when the QA wants to register one or more tracker items.
license: MIT
metadata:
  version: "0.3.0"
  status: draft
  category: quality
  phase: "2"
---

# Item Report

## Purpose

Turn what the QA has — a failure, an impediment, a task, an idea, a piece of technical debt — into tracker items the team can act on at once: the right type, the project's own template, facts with their origin, the right links, and nothing invented.

## Responsibilities

- Deliver the way the person works: the text ready to paste when they open the item themselves (the default), or the publication through `dispatch` when they ask Moki to register it.
- Take the item type the person names; ask only when they did not say it, among the types the project's tracker has; load that type's template.
- Fill the template from the material given; ask only for what is missing.
- For **problem items** (bug, defect, incident or any type the tracker map marks as a problem): the expected result with its origin, the obtained result, reproduction *verified* or *reported*, the pre-analysis as a technical note, severity and priority separately.
- When publishing: search for duplicates (open and resolved) and let the user choose; publish through `dispatch` (preview, approval, journal).
- Link what the template asks for or the person names; no related-items section by habit.

Does **not**: choose the item type, decide that a test failed, invent fields, values or facts, change existing items without a preview and approval, or delete anything.

## When to use

- A problem was found and the QA wants it registered (after `failure-analysis`, `evidence-collection` or from their own description).
- The QA wants to register an impediment, a task, technical debt, an improvement, a suggestion, a test case or any other item type.
- Several items at once (batch).

Do not use to analyze a failure (`failure-analysis`), build evidence (`evidence-collection`) or review requirements (`requirements-review`).

## Inputs

Required:
- **What the item is about**, from at least one source: the QA's description or notes, a run's evidence (`evidence.json`, prints, Jam links), a pre-analysis (`pre-analysis.txt`), a document.
- **The item type** (asked in step `type`).

Optional:
- The MF, story, parent item or test case it relates to (number or URL); environment, version, build, date and time; owner, area or iteration when the template has them.

## Tools

- `dispatch` for metadata, duplicate search and publication; `project-context` for the tracker map and the item templates (`templates/items/<tracker>-<type>.md`, listed in conventions › Deliverable templates).
- Fallback without a usable MCP: the prepared item (file) and manual instructions; the user may send the tracker's types and fields if the map is missing.

## Two ways to deliver

| Way | When | What happens |
|---|---|---|
| **Text to paste** (default) | The person will open the item themselves ("escreve o item que eu crio", "traz aqui para eu colar"), or did not ask Moki to register it | Answered in the conversation, with no run and no file: each item as its title and its body, ready to paste in the tracker's editor (one block per item). Only the missing facts are asked, in one short message. No duplicate search, no preview gate (the person reviews what they paste); offer the search in one line when a tracker MCP is available |
| **Publish through Moki** | The person asks Moki to register, create or comment in the tracker | The procedure below, with a run, duplicates, the exact preview, approval and `dispatch` |

A file only when the person asks for one. When the project keeps a list of its items (its context names it, for example a bug report), a new item goes at the end with the next number; nothing is renumbered, and the list is changed only when the person asks to add the item there. Inside a multi-agent operation the step delivers the prepared items as files, because the next step reads them.

## Procedure

Publishing through Moki. Step ids are used in `state.json`.

1. **`intake`** — Identify the project, create the run, read the material. If an MF, story or parent item is referenced, read it through `dispatch` (freshness check when earlier work used it). List the items to register (one per subject).
2. **`type`** — The type the person named in their words is their choice ("abre um bug", "atividade de produto", "solicitação de divergência"); map it to the tracker's type and say which. Otherwise ask **which item type to create**, offering the types of the project's tracker map (from `dispatch` metadata if the map is missing; never a default). In a batch, ask whether one type applies to all or which type per item. Load the template of each chosen type. A type with no template: follow the structure of the items of that type the project already registered (its item list, or recent items read through `dispatch`), say which one you followed, and offer once to save it as the project's template; with no example either, ask for the model before preparing it.
3. **`draft`** — Fill each template with the [drafting rules](references/drafting-rules.md): the general rules for every item, plus the problem-item rules when the type is a problem. Collect what is missing and ask for it in one short message (only the missing fields). For problem items, suggest severity and priority with the [criteria](references/severity-priority.md); for other types, only the fields their template has (priority, effort, area…), suggested only when the material supports a value.
4. **`duplicates`** — Search open and resolved items with the [duplicate search](references/drafting-rules.md#duplicate-search); present candidates with why they look similar and the limits of the search. For each item the user chooses: create a new one, comment on an existing one (shown in the preview), or cancel.
5. **`review`** — Present each item exactly as it will be created (type, every field and value, full text ending with the signature, attachments, links) together with the actions on existing items; this is the `dispatch` publication preview. **Stop for approval**: all, some, or changes.
6. **`publish`** — Through `dispatch`: journal, execute only the approved actions, record ids and links. Partial failures and uncertain results follow its recovery rules. Report what was created, linked, attached, failed or only prepared.

## Rules and constraints

- **Template first**: the project's template for the type defines structure, fields, sections, title pattern and wording; the drafting rules only fill gaps the template leaves.
- **No assumption**: every field comes from the material or the user. Missing → ask; unknown → the field says so ("not informed") only if the template allows it.
- **Voice and scope**: written as the person who opens the item, the problem at the scope they stated, and the failing system confirmed ([drafting rules](references/drafting-rules.md#every-item)).
- **Problem items**: the expected result cites its origin (requirement, acceptance criterion, test case or confirmed definition); reproduction is *verified* (reproduced, with evidence) or *reported*; the pre-analysis goes into a technical note with its hypotheses labeled; severity (impact) and priority (order of handling) are separate, with reasons, from the project's criteria — a generic scale is only a proposal until the user confirms it.
- **Other items**: keep to what the material says — the need or problem it addresses, the expected outcome or acceptance condition when given, the links; no invented estimates, owners or dates.
- **Duplicates**: no candidate does not prove there is no duplicate — say so. Changing an existing item is a write like any other: preview and approval.
- **Links**: the ones the template has or the person names (an MF, a test case, a parent item); no related-items section added by habit.
- **Learning**: a correction the person makes that should hold next time ("never in the third person", "no related items") is recorded with `moki_record_learning`, in their words; the recorded learnings for this skill and the project are read before drafting.
- **Data protection**: no secrets or personal data in texts or attachments; mask or ask ([isolation](references/core/isolation-policy.md)). A user and password pasted with the request never go into the item: write "usuário de teste com a atribuição X" (or what the template asks) and tell the person.
- Apply [execution principles](references/core/execution-principles.md), [approval](references/core/approval-policy.md) and [traceability](references/core/traceability.md).

## Validation criteria

- The item type was named or chosen by the user; the template of that type was used, or the structure of the project's registered items, named in the answer.
- The text is in the voice of the person who opens the item, at the scope they stated; no credential in it.
- Every field has a value from the material or the user, or is marked as not informed where the template allows; no invented value.
- Problem items: the expected result cites its origin; the reproduction is marked verified or reported; the pre-analysis is in a technical note with hypotheses labeled; severity and priority are separate, each with a reason, using the project's values.
- The duplicate search listed its candidates and limits; the user's choice is recorded.
- Nothing was written before the approved preview; the journal has the result of every action.

## Output format

- Text to paste: in the conversation, each item as its title and body; no file.
- Publishing, or a file the person asked for, or a step of an operation: `workspace/projects/<project-id>/runs/<run-id>/outputs/item-<n>-<slug>.md` (the exact content shown in the preview).
- Published ids and links: `state.json` `results`; journal in `workspace/projects/<project-id>/runs/<run-id>/logs/dispatch-journal.json`.
- Language: the template's language, else the deliverable language.

## Human approval points

At each gate, give the summary the [approval policy](references/core/approval-policy.md) asks for before the closing question.

| Gate | When | Closing question (in the user's language; English and pt-BR shown) |
|---|---|---|
| Type | Step `type` | "Which item type should I create? The project's tracker has: <types>." ["Qual tipo de item devo criar? O tracker do projeto tem: <tipos>."] |
| Duplicates | Step `duplicates`, when candidates exist | "These items look similar. For each one: create new, comment on an existing one, or cancel?" ["Estes itens parecem semelhantes. Para cada um: criar um novo, comentar em um existente ou cancelar?"] |
| Publish | Step `review` | The `dispatch` publish question. |

## Error handling

- No item types known and no MCP → ask the user for the types and fields (or the template) of the tracker.
- Template missing for the chosen type → ask for it; do not fall back to a generic layout without the user's agreement.
- The user cannot provide a required field → keep the item prepared, not published, and list what blocks it.
- Publication failures → `dispatch` recovery (reuse created items; check uncertain ones by signature).

## Completion criteria

Every item ended as text handed over to paste, published (with id and link), prepared for manual registration, merged as a comment on an existing item, or cancelled by the user; when a run was used, `state.json` `completed`.

## Persistence

Follow the [persistence protocol](references/core/persistence-protocol.md). Run in `workspace/projects/<project-id>/runs/<run-id>/` with `state.json` (steps `intake`, `type`, `draft`, `duplicates`, `review`, `publish`; the type choices, duplicate decisions and publish approval in `approvals`; `sources` for the items read), the material in its inputs folder, the prepared items in its outputs folder and the journal in its logs folder.
