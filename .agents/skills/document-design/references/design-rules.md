# Design rules

Editorial design for documents: the reader sees the structure before reading a word.

## Hierarchy

- One title. Sections (level 2) for the big parts, subsections (level 3) only when a section has several parts; a fourth level is a sign to split or use a table.
- Headings say what the section holds ("Tokens are not single use"), not just a topic ("Tokens").
- Captions and notes are smaller and quieter than body text (the template's styles in Word/PDF; italics or a "Figure n —" line in Markdown).

## Rhythm and spacing

- Short paragraphs (up to about four lines on screen); a blank line between blocks.
- Group what belongs together; separate what does not with space or a heading, not with lines everywhere.
- Lists for parallel items only; no list of one item; no deep nesting (two levels at most).

## Alignment and balance

- Body text as the template sets it: left-aligned by default, justified when the template says so (PDF and Word; Moki's Markdown viewer always shows it left-aligned). Numbers right-aligned in tables; centered for figures, short captions and what the model centers (a title page, a header).
- Equivalent elements look the same (every finding block, every risk row, every step).
- Avoid walls: break a long section with a table, a figure or a subsection when it carries different kinds of information.

## Tables

- A table only when items are compared across two or more attributes; a list of things, one fact each, is a list or prose. Many tables in a row make a document look like a draft: in a report, about one table per section, the rest in prose, a ```` ```kpi ```` block or an appendix.
- Light borders: the template's thin lines, no heavy rules between every row.
- A sentence before the table says what it shows and how it is ordered.
- Header row; the key column first; one fact per cell; units in the header, not in every cell.
- Up to about seven columns on screen and A4 portrait (`npm run doc-check` warns above that); wider → split into two tables, transpose, or move secondary columns to an appendix.
- Long text does not belong in cells: keep cells short and put the explanation below.

## Emphasis

- Bold for the few words the reader must not miss; not for whole sentences.
- At most one or two callouts per section (`> **Note:** …`, `> **Warning:** …`).
- Key figures read at a glance as a ```` ```kpi ```` block (four to six at most); a procedure or use-case flow as a ```` ```steps ```` block, its title before it and exceptions after it. Either one replaces the sentence or table that would say the same, never doubles it.
- Colour comes from the template; a colour or symbol keeps one meaning in the whole document (e.g. red = blocking) and is always paired with a word or icon, so readers who do not distinguish colours get it too.

## Charts

A chart earns its place when it shows something faster than a sentence or a table. Choose it by the question it answers, not for variety:

| Question | Chart |
|---|---|
| Which is bigger? Ranking, comparison of categories | Horizontal bars, sorted from largest to smallest |
| How did it change over time? | Line (several series: at most about four lines) |
| How is a whole divided? | Pie or donut with at most five slices; more → sorted bars |
| How do parts change inside totals? | Stacked bars |
| How are values spread? | Histogram or box plot |
| Do two measures move together? | Scatter |
| Where does it concentrate (two dimensions)? | Heat map |

- The title states the conclusion ("Bugs reopened doubled after the migration"), not the topic ("Bugs reopened").
- Values labeled on the marks when there are few; axis with unit and zero for bars; the series that matters highlighted, the others muted; one colour per meaning in the whole document.
- Never a chart that only repeats the table next to it; never a pie for a comparison or a 3D effect.
- Form: in Markdown for Moki, a ```` ```chart ```` block (bar, line, pie). Any other form, or a richer chart the block cannot draw, is a PNG picture made from data (its source kept in the run's `source/`), never SVG (Moki's viewer does not show it).
- Illustrations (drawings, scenes, icons) only when they explain something, with the detail needed to read them; a vague picture confuses more than none.

## Figures

- Every figure has a number and a caption ("Figure 2 — Renewal flow, staff portal (F1, F3)") and is mentioned in the text before it appears.
- Figures sit next to the text that explains them, never in a pile at the end (unless the document type puts them in an appendix).

## Navigation

- Long documents (more than about five sections): a short contents list at the top and numbered sections ("3.2"); refer to sections by number.
- Ids (F1, S3, R2, REV-004) are consistent and resolve inside the document.

## Fit to the reader

- Executive readers: fewer sections, a summary that stands alone, tables over prose, details in appendices.
- Technical readers: complete steps, exact values, references at hand.
