# Operation recipes

Ready-made designs for **Settings › Operations**. Build one by following its tables: add the steps, draw the arrows with the gate, the map and the result shown, then link the operation to a project. How operations work: [agents.md › Multi-agent operations](agents.md#multi-agent-operations).

The agents below already declare what they need (inputs), what they deliver (outputs) and the results they end with (outcomes), so the arrows can branch on them. Inside an operation they use the operation's run folder and keep their own approval points ([persistence protocol](../core/persistence-protocol.md#inside-a-multi-agent-operation)).

## Pente-fino — MF review with the team

The round reviewer reviews the MF, Wiggins posts each round of questions on it, the analyst reads the answers (returned matrix or comments) until everything is defined, and Wiggins posts the final report.

```mermaid
flowchart LR
  S1["s1 · irene · review"] -->|"matrix-ready or pending · Approval"| S2["s2 · wiggins · publish round"]
  S2 -->|"published · Approval: the team answered"| S1
  S1 -->|"report-ready · Approval"| S3["s3 · wiggins · publish report"]
```

| Step | Agent | What happens |
|---|---|---|
| s1 (start) | `irene` | First visit: reads the MF (number or URL), static review, interview (one question at a time, in its terminal), cross-validation, G1, matrix; prepares `publication-round-1.md`; ends `matrix-ready`. Later visits: reads the answers (returned matrix and the MF's comments), GC; either prepares the next round (`publication-round-<n>.md`, ends `pending`) or asks G3, generates the PDF and prepares `publication-report.md` (ends `report-ready`). |
| s2 | `wiggins` | Shows the exact comment, attachment and item; publishes after your OK; writes `publication-report.md`; ends `published`, `partly-published` or `not-published`. |
| s3 | `wiggins` | Same, for the final report. |

| Arrow | Gate | Map ("input" ← output) | Result |
|---|---|---|---|
| s1 → s2 | Approval | "Publication to make" ← `publication-*.md` | `matrix-ready` |
| s1 → s2 | Approval | "Publication to make" ← `publication-*.md` | `pending` |
| s2 → s1 | **Approval** — approve when the team has answered (the run waits for you meanwhile) | — | `published` |
| s1 → s3 | Approval | "Publication to make" ← `publication-*.md` | `report-ready` |

- Start form: "MF number or URL".
- Every visit of s1 delivers the current matrix and one publication file (`publication-round-<n>.md` or `publication-report.md`), so the map is the same on every arrow.
- For a review in one conversation, without an operation, use the activity "Review an MF from the tracker" (`irene` outside an operation).
- Times a step may run: 4 (the first review plus up to three rounds of answers).
- `partly-published` and `not-published` have no arrow: the run stops and asks you how to go on (retry the step, or continue).
- Tracker connection: [trackers.md](trackers.md). Without it, Wiggins hands over the comment and the files for you to post, and you continue the run when the team answers.

## Investigation with critique — fix it inside the operation

Sherlock investigates, Moriarty attacks the dossier, and the findings you choose go back to Sherlock until the verdict is *Solid*.

```mermaid
flowchart LR
  S1["s1 · sherlock · investigation"] -->|"Approval"| S2["s2 · moriarty · critique"]
  S2 -->|"adjustments"| S1
```

| Step | Agent | What happens |
|---|---|---|
| s1 (start) | `sherlock` | Agrees the plan, investigates and delivers the dossier. On a later visit it reads the critique and fixes the findings listed in it. |
| s2 | `moriarty` | Critique with a verdict; asks you which findings go back to the author; ends `approved` (verdict *Solid*) or `adjustments` (any other verdict, with the chosen findings in its handoff). |

| Arrow | Gate | Map ("input" ← output) | Result |
|---|---|---|---|
| s1 → s2 | Approval | "The deliverable to examine" ← `dossier-*.md` | — |
| s2 → s1 | — | — | `adjustments` |

- Start form: "Topic" and "Purpose of the research". What only helps the agents understand (clients, deadlines) goes in **Context for the agents**: it never reaches the dossier.
- `approved` has no arrow: the run asks you how to go on, and you end it naming the dossier as the final deliverable. To format it, link `approved` to `watson` instead.
- Times a step may run: 3 (the first dossier plus up to two corrections).
- The same loop works for any author: put `test-designer`, `irene` or `watson` in s1.
- In the operation's conversation, the memory icon beside an answer or a request for changes teaches it to that step's agent for next time; Mycroft turns it into a new version for your approval.
