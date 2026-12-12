// The lab engine off the page: the matrix of a view, computed here so a large model never freezes the screen.
import { matrixOf } from '../../../scripts/lib/lab/engine.ts';
import type { LabModel } from '../../../scripts/lib/lab/model.ts';

self.onmessage = (event: MessageEvent<{ seq: number; model: LabModel; view?: string }>) => {
  const { seq, model, view } = event.data;
  try { self.postMessage({ seq, result: matrixOf(model, view) }); } catch (e) { self.postMessage({ seq, error: (e as Error).message }); }
};
