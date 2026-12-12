// The matrix of a lab view, from the engine worker. A slow or broken evaluation becomes "error" with its reason,
// never an empty or denied matrix (spec CA20).
import { useEffect, useRef, useState } from 'react';
import EngineWorker from './engine.worker.ts?worker&inline';
import type { MatrixResult } from '../../../scripts/lib/lab/engine.ts';
import type { LabModel } from '../../../scripts/lib/lab/model.ts';

const TIMEOUT = 5000;
let worker: Worker | null = null, seq = 0;
const waiting = new Map<number, (r: { result?: MatrixResult; error?: string }) => void>();
function engine(): Worker {
  if (worker) return worker;
  worker = new EngineWorker();
  worker.onmessage = (e: MessageEvent<{ seq: number; result?: MatrixResult; error?: string }>) => { waiting.get(e.data.seq)?.(e.data); waiting.delete(e.data.seq); };
  return worker;
}

export function computeMatrix(model: LabModel, view?: string): Promise<MatrixResult> {
  const id = ++seq;
  return new Promise((resolve) => {
    const fail = (error: string): MatrixResult => ({ view: view ?? '', rows: [], columns: [], cells: {}, error });
    const timer = window.setTimeout(() => {
      waiting.delete(id); worker?.terminate(); worker = null;
      for (const [, done] of waiting) done({ error: 'The engine was restarted.' });
      waiting.clear();
      resolve(fail(`The evaluation took longer than ${TIMEOUT / 1000} s and was stopped.`));
    }, TIMEOUT);
    waiting.set(id, (r) => { window.clearTimeout(timer); resolve(r.result ?? fail(r.error ?? 'The engine failed.')); });
    engine().postMessage({ seq: id, model, view });
  });
}

export function useMatrix(model: LabModel | null, view?: string): MatrixResult | null {
  const [result, setResult] = useState<MatrixResult | null>(null);
  const latest = useRef(0);
  useEffect(() => {
    if (!model) return;
    const mine = ++latest.current;
    void computeMatrix(model, view).then((r) => { if (latest.current === mine) setResult(r); });
  }, [model, view]);
  return result;
}
