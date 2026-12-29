import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mdReview, pdfReview, reviewRequest } from '../scripts/lib/review-comments.ts';

test('review comments: Markdown marks and PDF notes become one list the author fixes, each where it was left', () => {
  const md = mdReview('runs/r/outputs/s1/a.md', 'Texto <!--c:k1-->marcado\naqui<!--/c:k1-->.\n\n<!-- moki-comments\n[{"id":"k1","author":"a","at":"x","text":"Trocar","replies":[{"author":"b","at":"y","text":"ok"}]},{"id":"k2","author":"a","at":"x","text":"  ","replies":[]}]\n-->\n');
  assert.deepEqual(md, [{ file: 'runs/r/outputs/s1/a.md', quote: 'marcado aqui', text: 'Trocar', replies: ['ok'] }], 'an empty comment is left out');
  const pdf = pdfReview('runs/r/outputs/s1/b.pdf', [
    { page: 3, contents: 'Fonte errada', replies: [] }, { page: 1, contents: 'Título', replies: [{ page: 1, contents: 'sim', replies: [] }] }, { page: 2, contents: null, replies: [] },
  ]);
  assert.deepEqual(pdf.map((c) => [c.page, c.text]), [[1, 'Título'], [3, 'Fonte errada']], 'in page order; a highlight without a note is left out');
  assert.equal(reviewRequest([...md, ...pdf], 'Revise tudo'), 'Revise tudo\n\nComments I left in what you delivered (fix each one where it is):\n- a.md "marcado aqui": Trocar (replies: ok)\n- b.pdf, page 1: Título (replies: sim)\n- b.pdf, page 3: Fonte errada');
});
