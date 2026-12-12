// The lab engine: validates a model (structure + its adapter) and computes the matrix of a view through the adapter.
// The AI never computes a result: it writes the model, the engine evaluates it. A failure is "error" with its reason,
// never "denied" (a wrong answer that looks like a real one).
import { authorization } from './adapters/authorization.ts';
import { stateMachine } from './adapters/state-machine.ts';
import { checkModel, errorsOf, type Entity, type Issue, type LabModel, type MatrixView } from './model.ts';

export type Value = 'allowed' | 'denied' | 'unknown' | 'error' | 'not-evaluated';
// detail: the value of each metric; paths: relation ids from the subject to the object (alternatives kept);
// blockedBy: the paths of what excluded it.
export interface CellResult { value: Value; label: string; detail?: Record<string, Value>; paths: string[][]; blockedBy?: string[][]; reason?: string }
export interface MatrixResult { view: string; rows: Entity[]; columns: Entity[]; cells: Record<string, Record<string, CellResult>>; error?: string }
export interface Adapter {
  id: string; label: string;
  validate: (model: LabModel) => Issue[];
  matrix: (model: LabModel, view: MatrixView) => Omit<MatrixResult, 'view' | 'error'>;
}

export const ADAPTERS: Record<string, Adapter> = { [authorization.id]: authorization, [stateMachine.id]: stateMachine };

export function validateLab(input: unknown): { model: LabModel; issues: Issue[] } {
  const { model, issues } = checkModel(input);
  const adapter = ADAPTERS[model.adapter];
  if (!adapter) issues.push({ level: 'error', path: 'adapter', message: `Unknown adapter ${JSON.stringify(model.adapter)}: ${Object.keys(ADAPTERS).join(', ')}.` });
  else if (!errorsOf(issues).length) {
    try { issues.push(...adapter.validate(model)); } catch (e) { issues.push({ level: 'error', path: 'rules', message: `The adapter could not read the rules: ${(e as Error).message}` }); }
  }
  return { model, issues };
}

export function matrixOf(model: LabModel, viewId?: string): MatrixResult {
  const view = model.views.find((v): v is MatrixView => v.kind === 'matrix' && (!viewId || v.id === viewId));
  if (!view) return { view: viewId ?? '', rows: [], columns: [], cells: {}, error: 'The lab has no matrix view.' };
  const rows = model.entities.filter((e) => e.type === view.rows), columns = model.entities.filter((e) => e.type === view.columns);
  const failed = (reason: string): MatrixResult => ({ view: view.id, rows, columns, error: reason,
    cells: Object.fromEntries(rows.map((r) => [r.id, Object.fromEntries(columns.map((c) => [c.id, { value: 'error', label: 'erro', paths: [], reason } as CellResult]))])) });
  const issues = errorsOf(validateLab(model).issues);
  if (issues.length) return failed(`The model has ${issues.length} error(s): ${issues[0].message}`);
  try { return { view: view.id, ...ADAPTERS[model.adapter].matrix(model, view) }; } catch (e) { return failed((e as Error).message); }
}

// Counts for the MCP answer and the card header.
export function summaryOf(result: MatrixResult) {
  const count: Record<Value, number> = { allowed: 0, denied: 0, unknown: 0, error: 0, 'not-evaluated': 0 };
  for (const row of Object.values(result.cells)) for (const c of Object.values(row)) count[c.value]++;
  return { view: result.view, rows: result.rows.length, columns: result.columns.length, ...count, ...(result.error ? { error: result.error } : {}) };
}
