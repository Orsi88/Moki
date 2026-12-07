// Expressions of a ```math block (y = f(x)): parsed into a tree and evaluated by walking it - never executed
// (no eval, no Function), so a block can only ever draw. Also writes the tree back as LaTeX for the formulas panel.
// Accepts + - * / ^, a leading minus, implicit products (2x, 3sin(x), x(x+1)), the functions in FNS, pi and e,
// and the usual typed symbols (· × ÷ − π ² ³ √).

export type Ast =
  | { k: 'num'; v: number }
  | { k: 'var'; name?: 'y' | 't' } // x when no name: the 2D graph's only variable
  | { k: 'const'; name: 'pi' | 'e' }
  | { k: 'neg'; a: Ast }
  | { k: 'bin'; op: '+' | '-' | '*' | '/' | '^'; a: Ast; b: Ast; implicit?: boolean }
  | { k: 'call'; fn: FnName; a: Ast };

export const FNS = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: Math.log10, exp: Math.exp, floor: Math.floor, ceil: Math.ceil,
} as const;
export type FnName = keyof typeof FNS;

export const MAX_EXPR = 300;
const MAX_DEPTH = 60;
const CONSTS = { pi: Math.PI, e: Math.E } as const;
// The Portuguese and Spanish names people type (sen x, tg x, raiz x), read as the function they mean.
const ALIASES: Record<string, FnName> = { sen: 'sin', tg: 'tan', raiz: 'sqrt', arcsen: 'asin', arccos: 'acos', arctg: 'atan', arctan: 'atan' };
// Longest first, so "asin" is not read as "a" + "sin".
const NAMES = [...Object.keys(FNS), ...Object.keys(ALIASES), 'pi', 'x', 'y', 't', 'e'].sort((a, b) => b.length - a.length);
// The variables an expression may use: x for y = f(x), x and y for a surface z = f(x, y), t for a curve in space.
export type Var = 'x' | 'y' | 't';

type Tok = { t: 'num'; v: number } | { t: 'name'; v: string } | { t: 'op'; v: string };
export type ExprResult = { ok: true; ast: Ast } | { ok: false; error: string };

const normalize = (src: string) => src
  .replace(/[·×]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/π/g, 'pi')
  .replace(/²/g, '^2').replace(/³/g, '^3').replace(/√/g, 'sqrt').replace(/,/g, '.');

function tokenize(src: string): Tok[] | string {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    const num = /^(\d+\.?\d*|\.\d+)/.exec(src.slice(i));
    if (num) { out.push({ t: 'num', v: Number(num[1]) }); i += num[1].length; continue; }
    const word = /^[a-zA-Z]+/.exec(src.slice(i));
    if (word) {
      // A run of letters is split into known names: "2xsin(x)" is x times sin(x).
      let w = word[0].toLowerCase();
      while (w) {
        const name = NAMES.find((n) => w.startsWith(n));
        if (!name) return `Unknown name "${word[0]}".`;
        out.push({ t: 'name', v: ALIASES[name] ?? name });
        w = w.slice(name.length);
      }
      i += word[0].length;
      continue;
    }
    if ('+-*/^()|'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    return `Unexpected "${c}".`;
  }
  return out;
}

class Parser {
  i = 0;
  depth = 0;
  toks: Tok[];
  vars: Var[];
  constructor(toks: Tok[], vars: Var[]) { this.toks = toks; this.vars = vars; }
  peek(): Tok | undefined { return this.toks[this.i]; }
  isOp(v: string) { const t = this.peek(); return t?.t === 'op' && t.v === v; }
  expect(v: string) { if (!this.isOp(v)) throw new Error(`Expected "${v}".`); this.i++; }
  deeper<T>(f: () => T): T {
    if (++this.depth > MAX_DEPTH) throw new Error('The expression is nested too deeply.');
    try { return f(); } finally { this.depth--; }
  }
  sum(): Ast {
    let a = this.product();
    while (this.isOp('+') || this.isOp('-')) {
      const op = (this.toks[this.i++] as { v: '+' | '-' }).v;
      a = { k: 'bin', op, a, b: this.product() };
    }
    return a;
  }
  // A primary right after another term is an implicit product: 2x, 2(x+1), x sin(x). Not before "|", which may close.
  startsPrimary() { const t = this.peek(); return !!t && (t.t === 'num' || t.t === 'name' || (t.t === 'op' && t.v === '(')); }
  product(): Ast {
    let a = this.unary();
    for (;;) {
      if (this.isOp('*') || this.isOp('/')) {
        const op = (this.toks[this.i++] as { v: '*' | '/' }).v;
        a = { k: 'bin', op, a, b: this.unary() };
      } else if (this.startsPrimary()) {
        a = { k: 'bin', op: '*', a, b: this.power(), implicit: true };
      } else return a;
    }
  }
  unary(): Ast {
    if (this.isOp('-')) { this.i++; return this.deeper(() => ({ k: 'neg', a: this.unary() })); }
    if (this.isOp('+')) { this.i++; return this.deeper(() => this.unary()); }
    return this.power();
  }
  // Right-associative, and above the minus: -x^2 is -(x^2), 2^3^2 is 2^(3^2), 2^-1 works.
  power(): Ast {
    const base = this.primary();
    if (!this.isOp('^')) return base;
    this.i++;
    return { k: 'bin', op: '^', a: base, b: this.deeper(() => this.unary()) };
  }
  primary(): Ast {
    const t = this.peek();
    if (!t) throw new Error('The expression ends too early.');
    this.i++;
    if (t.t === 'num') return { k: 'num', v: t.v };
    if (t.t === 'op' && t.v === '(') { const a = this.deeper(() => this.sum()); this.expect(')'); return a; }
    if (t.t === 'op' && t.v === '|') { const a = this.deeper(() => this.sum()); this.expect('|'); return { k: 'call', fn: 'abs', a }; }
    if (t.t === 'name') {
      if (t.v === 'x' || t.v === 'y' || t.v === 't') {
        if (!this.vars.includes(t.v)) throw new Error(`Use only ${this.vars.join(', ')} here.`);
        return t.v === 'x' ? { k: 'var' } : { k: 'var', name: t.v };
      }
      if (t.v === 'pi' || t.v === 'e') return { k: 'const', name: t.v };
      const fn = t.v as FnName;
      if (!this.isOp('(')) throw new Error(`Write ${fn}(…) with parentheses.`);
      this.i++;
      const a = this.deeper(() => this.sum());
      this.expect(')');
      return { k: 'call', fn, a };
    }
    throw new Error(`Unexpected "${t.v}".`);
  }
}

export function parseExpr(source: string, vars: Var[] = ['x']): ExprResult {
  const src = normalize(String(source ?? '')).trim();
  if (!src) return { ok: false, error: 'The expression is empty.' };
  if (src.length > MAX_EXPR) return { ok: false, error: `The expression is longer than ${MAX_EXPR} characters.` };
  const toks = tokenize(src);
  if (typeof toks === 'string') return { ok: false, error: toks };
  const p = new Parser(toks, vars);
  try {
    const ast = p.sum();
    if (p.i < toks.length) return { ok: false, error: `Unexpected "${(toks[p.i] as { v: unknown }).v}".` };
    return { ok: true, ast };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}

export function evaluate(n: Ast, x: number, y = 0, t = 0): number {
  switch (n.k) {
    case 'num': return n.v;
    case 'var': return n.name === 'y' ? y : n.name === 't' ? t : x;
    case 'const': return CONSTS[n.name];
    case 'neg': return -evaluate(n.a, x, y, t);
    case 'call': return FNS[n.fn](evaluate(n.a, x, y, t));
    case 'bin': {
      const a = evaluate(n.a, x, y, t);
      const b = evaluate(n.b, x, y, t);
      return n.op === '+' ? a + b : n.op === '-' ? a - b : n.op === '*' ? a * b : n.op === '/' ? a / b : a ** b;
    }
  }
}

export const usesX = (n: Ast): boolean => n.k === 'var' || (n.k === 'neg' || n.k === 'call' ? usesX(n.a) : n.k === 'bin' ? usesX(n.a) || usesX(n.b) : false);

// usesX: whether the expression has any variable (a constant has none).
// A number as people write it: at most 4 decimals, no trailing zeros, never "-0".
export function fmt(v: number): string {
  if (!Number.isFinite(v)) return String(v);
  const r = Number(v.toFixed(4));
  return Object.is(r, -0) || r === 0 ? '0' : String(r);
}

const PREC = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 4 } as const;
const prec = (n: Ast): number => (n.k === 'bin' ? PREC[n.op] : n.k === 'neg' ? 3 : 5);
const TEX_FN: Record<FnName, string> = {
  sin: '\\sin', cos: '\\cos', tan: '\\tan', asin: '\\arcsin', acos: '\\arccos', atan: '\\arctan',
  sqrt: '', abs: '', ln: '\\ln', log: '\\log', exp: '\\exp', floor: '', ceil: '',
};
const paren = (s: string) => `\\left(${s}\\right)`;

export function toLatex(n: Ast): string {
  const wrap = (child: Ast, min: number) => (prec(child) < min ? paren(toLatex(child)) : toLatex(child));
  switch (n.k) {
    case 'num': return fmt(n.v);
    case 'var': return n.name ?? 'x';
    case 'const': return n.name === 'pi' ? '\\pi' : 'e';
    case 'neg': return `-${wrap(n.a, 3)}`;
    case 'call':
      if (n.fn === 'sqrt') return `\\sqrt{${toLatex(n.a)}}`;
      if (n.fn === 'abs') return `\\left|${toLatex(n.a)}\\right|`;
      if (n.fn === 'floor') return `\\lfloor ${toLatex(n.a)} \\rfloor`;
      if (n.fn === 'ceil') return `\\lceil ${toLatex(n.a)} \\rceil`;
      return `${TEX_FN[n.fn]}${paren(toLatex(n.a))}`;
    case 'bin':
      if (n.op === '/') return `\\frac{${toLatex(n.a)}}{${toLatex(n.b)}}`;
      if (n.op === '^') return `${n.a.k === 'call' && n.a.fn !== 'abs' && n.a.fn !== 'sqrt' ? paren(toLatex(n.a)) : wrap(n.a, 5)}^{${toLatex(n.b)}}`;
      if (n.op === '*') {
        const a = wrap(n.a, 2);
        const b = wrap(n.b, 3);
        // 2x, 3\sin(x), x(x+1): no dot when the right side starts with a letter, a function or a parenthesis.
        return n.b.k === 'num' || (n.b.k === 'neg') || /^\d/.test(b) ? `${a} \\cdot ${b}` : `${a}${b}`;
      }
      return `${wrap(n.a, 1)} ${n.op} ${n.op === '-' ? wrap(n.b, 2) : wrap(n.b, 1)}`;
  }
}
