import { test } from 'node:test';
import assert from 'node:assert/strict';
import { docImagePath, imageRef } from '../app/src/doc-image-path.ts';

test('a picture of a document is found by its path in the project, and never outside it', () => {
  assert.equal(docImagePath('inbox/ev/evidence.md', 'images/print-1.png'), 'inbox/ev/images/print-1.png');
  assert.equal(docImagePath('inbox/ev/evidence.md', './images/a%20b.png'), 'inbox/ev/images/a b.png');
  assert.equal(docImagePath('inbox/ev/evidence.md', '../shared/x.png'), 'inbox/shared/x.png');
  assert.equal(docImagePath('notes/a.md', 'images\\x.png'), 'notes/images/x.png');
  assert.equal(docImagePath('a.md', '../x.png'), null); // above the project
  for (const src of ['data:image/png;base64,AA==', 'moki-file://abc/', 'https://x/y.png', '/abs.png', '\\abs.png', '', null, '%E0%A4%A']) assert.equal(docImagePath('notes/a.md', src), null);
  // The same ref the service writes (desktop/service.ts imageRef).
  assert.equal(imageRef('acme', 'inbox/img/shot one.png'), Buffer.from('acme\ninbox/img/shot one.png').toString('hex'));
});
