import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// An agent of the person's library with a plain contract (no results to branch on), so the operation tests do not
// depend on how Moki's own agents evolve.
export function writeStoryReviewer(root: string): void {
  mkdirSync(join(root, 'workspace', 'library', 'agents', 'quality'), { recursive: true });
  writeFileSync(join(root, 'workspace', 'library', 'agents', 'quality', 'story-reviewer.md'), [
    '---', 'name: story-reviewer', 'description: Reviews user stories before development.', 'category: quality',
    'skills: requirements-review, project-context', 'access: project-write', 'inputs: User stories', 'outputs: review-matrix.json, *.xlsx, *.pdf',
    'metadata:', '  version: "1.0.0"', '  status: draft', '---', '', '# Story Reviewer', '', '## Role', '', 'Reviews stories.', '',
    '## When to use', '', '- A story needs review.', '', '## How to work', '', '1. Follow the requirements-review skill.', '', '## Boundaries', '', '- Never writes test cases.', '',
  ].join('\n'));
}
