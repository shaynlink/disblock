/**
 * The formulas of a canvas: `400 * progress(xp, goal)`.
 *
 * The bot evaluates the same language (`crates/program/src/canvas/formula.rs`); both are
 * tested against `crates/program/fixtures/canvas_formulas.json`.
 */

export const MAX_FORMULA_LENGTH = 300;
const MAX_DEPTH = 32;

/** What a formula works with. Yes and no are 1 and 0. */
export type FormulaValue = number | string;

export type FormulaProblem =
  | { kind: "empty" }
  | { kind: "tooLong" }
  | { kind: "tooDeep" }
  | { kind: "unexpected"; what: string }
  | { kind: "unexpectedEnd" }
  | { kind: "unknownName"; what: string }
  | { kind: "unknownFunction"; what: string }
  | { kind: "wrongArity"; what: string; count: number };

export class FormulaError extends Error {
  readonly problem: FormulaProblem;

  constructor(problem: FormulaProblem) {
    super(describeProblem(problem));
    this.problem = problem;
  }
}

/** The problem in English, as the bot words it. */
export function describeProblem(problem: FormulaProblem): string {
  switch (problem.kind) {
    case "empty":
      return "the formula is empty";
    case "tooLong":
      return `formulas can have at most ${MAX_FORMULA_LENGTH} characters`;
    case "tooDeep":
      return "the formula nests too many parentheses";
    case "unexpected":
      return `unexpected \`${problem.what}\``;
    case "unexpectedEnd":
      return "the formula stops too early";
    case "unknownName":
      return `\`${problem.what}\` is not an argument of this image`;
    case "unknownFunction":
      return `\`${problem.what}\` is not a function`;
    case "wrongArity":
      return `\`${problem.what}\` does not take ${problem.count} values`;
  }
}

/** The functions, with how many values each takes: from, to. */
export const FORMULA_FUNCTIONS = {
  progress: [2, 2],
  if: [3, 3],
  min: [1, Infinity],
  max: [1, Infinity],
  clamp: [3, 3],
  round: [1, 2],
  floor: [1, 1],
  ceil: [1, 1],
  abs: [1, 1],
  sqrt: [1, 1],
  pow: [2, 2],
  sin: [1, 1],
  cos: [1, 1],
  length: [1, 1],
  upper: [1, 1],
  lower: [1, 1],
} as const satisfies Record<string, readonly [number, number]>;

type FunctionName = keyof typeof FORMULA_FUNCTIONS;

type Node =
  | { kind: "constant"; value: FormulaValue }
  | { kind: "name"; name: string }
  | { kind: "negate" | "not"; inner: Node }
  | { kind: "binary"; operator: string; left: Node; right: Node }
  | { kind: "call"; name: FunctionName; args: Node[] };

type Token =
  | { kind: "number"; value: number }
  | { kind: "text" | "name" | "symbol"; value: string };

const WORDS: Readonly<Record<string, string>> = { and: "&&", or: "||", not: "!" };
const SYMBOLS: Readonly<Record<string, string>> = { "=": "==", "×": "*" };
const TOKEN =
  /\s*(?:(?<number>[\d.]+)|(?<name>[A-Za-z_]\w*)|(?<quote>['"])|(?<symbol><=|>=|==|!=|&&|\|\||[-+*/%<>=!(),?:×]))/y;

function readTokens(source: string): Token[] {
  const tokens: Token[] = [];
  const end = source.trimEnd().length;
  let at = 0;
  while (at < end) {
    TOKEN.lastIndex = at;
    const found = TOKEN.exec(source)?.groups;
    if (!found) {
      const [what] = source.slice(at).trimStart();
      throw new FormulaError({ kind: "unexpected", what });
    }
    at = TOKEN.lastIndex;
    if (found.number) {
      if (!/^(\d+\.?\d*|\.\d+)$/.test(found.number)) {
        throw new FormulaError({ kind: "unexpected", what: found.number });
      }
      tokens.push({ kind: "number", value: Number(found.number) });
    } else if (found.name) {
      const symbol = Object.hasOwn(WORDS, found.name) ? WORDS[found.name] : null;
      tokens.push(symbol ? { kind: "symbol", value: symbol } : { kind: "name", value: found.name });
    } else if (found.quote) {
      const close = source.indexOf(found.quote, at);
      if (close < 0) {
        throw new FormulaError({ kind: "unexpectedEnd" });
      }
      tokens.push({ kind: "text", value: source.slice(at, close) });
      at = close + 1;
    } else {
      tokens.push({ kind: "symbol", value: SYMBOLS[found.symbol] ?? found.symbol });
    }
  }
  return tokens;
}

/** Binary operators, from those evaluated last to those evaluated first. */
const LEVELS: readonly (readonly string[])[] = [
  ["||"],
  ["&&"],
  ["<=", ">=", "<", ">", "==", "!="],
  ["+", "-"],
  ["*", "/", "%"],
];

class Parser {
  private readonly tokens: Token[];
  private at = 0;
  private depth = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  parse(): Node {
    const node = this.choice();
    if (this.at < this.tokens.length) {
      throw this.unexpected();
    }
    return node;
  }

  private take(...symbols: readonly string[]): string | null {
    const next = this.tokens.at(this.at);
    if (next?.kind !== "symbol" || !symbols.includes(next.value)) {
      return null;
    }
    this.at += 1;
    return next.value;
  }

  private expect(symbol: string): void {
    if (!this.take(symbol)) {
      throw this.unexpected();
    }
  }

  private unexpected(): FormulaError {
    const next = this.tokens[this.at];
    return new FormulaError(
      next
        ? {
            kind: "unexpected",
            what: next.kind === "number" ? formatNumber(next.value) : next.value,
          }
        : { kind: "unexpectedEnd" },
    );
  }

  private nest<T>(read: () => T): T {
    this.depth += 1;
    if (this.depth > MAX_DEPTH) {
      throw new FormulaError({ kind: "tooDeep" });
    }
    const result = read();
    this.depth -= 1;
    return result;
  }

  /** `condition ? one : other`, or any simpler formula. */
  private choice(): Node {
    return this.nest(() => {
      const condition = this.binary(0);
      if (!this.take("?")) {
        return condition;
      }
      const one = this.choice();
      this.expect(":");
      return { kind: "call", name: "if", args: [condition, one, this.choice()] };
    });
  }

  private binary(level: number): Node {
    if (level === LEVELS.length) {
      return this.unary();
    }
    let left = this.binary(level + 1);
    let operator = this.take(...LEVELS[level]);
    while (operator) {
      left = { kind: "binary", operator, left, right: this.binary(level + 1) };
      operator = this.take(...LEVELS[level]);
    }
    return left;
  }

  private unary(): Node {
    return this.nest(() => {
      if (this.take("-")) {
        return { kind: "negate", inner: this.unary() };
      }
      if (this.take("!")) {
        return { kind: "not", inner: this.unary() };
      }
      return this.primary();
    });
  }

  private primary(): Node {
    if (this.take("(")) {
      const node = this.choice();
      this.expect(")");
      return node;
    }
    const next = this.tokens[this.at];
    if (!next || next.kind === "symbol") {
      throw this.unexpected();
    }
    this.at += 1;
    if (next.kind !== "name") {
      return { kind: "constant", value: next.value };
    }
    return this.take("(") ? this.call(next.value) : { kind: "name", name: next.value };
  }

  private call(name: string): Node {
    if (!isFunctionName(name)) {
      throw new FormulaError({ kind: "unknownFunction", what: name });
    }
    const args: Node[] = [];
    if (!this.take(")")) {
      do {
        args.push(this.choice());
      } while (this.take(","));
      this.expect(")");
    }
    const [from, to] = FORMULA_FUNCTIONS[name];
    if (args.length < from || args.length > to) {
      throw new FormulaError({ kind: "wrongArity", what: name, count: args.length });
    }
    return { kind: "call", name, args };
  }
}

function isFunctionName(name: string): name is FunctionName {
  return Object.hasOwn(FORMULA_FUNCTIONS, name);
}

export interface Formula {
  /** The names it reads. */
  names: ReadonlySet<string>;
  evaluate(values: ReadonlyMap<string, FormulaValue>): FormulaValue;
}

const parsed = new Map<string, Formula | FormulaError>();
const MAX_PARSED = 2_000;

function readFormula(source: string): Formula | FormulaError {
  try {
    if (Array.from(source).length > MAX_FORMULA_LENGTH) {
      throw new FormulaError({ kind: "tooLong" });
    }
    const tokens = readTokens(source);
    if (tokens.length === 0) {
      throw new FormulaError({ kind: "empty" });
    }
    const node = new Parser(tokens).parse();
    const names = new Set<string>();
    collectNames(node, names);
    return { names, evaluate: (values) => evaluate(node, values) };
  } catch (error) {
    if (error instanceof FormulaError) {
      return error;
    }
    throw error;
  }
}

/** Reads a formula. Throws a [`FormulaError`] when it cannot be read. */
export function parseFormula(source: string): Formula {
  let formula = parsed.get(source);
  if (!formula) {
    formula = readFormula(source);
    if (parsed.size >= MAX_PARSED) {
      parsed.clear();
    }
    parsed.set(source, formula);
  }
  if (formula instanceof FormulaError) {
    throw formula;
  }
  return formula;
}

/** What is wrong with a formula that may read `names`, or null. */
export function formulaProblem(source: string, names: ReadonlySet<string>): FormulaProblem | null {
  try {
    for (const name of parseFormula(source).names) {
      if (!names.has(name)) {
        return { kind: "unknownName", what: name };
      }
    }
    return null;
  } catch (error) {
    if (error instanceof FormulaError) {
      return error.problem;
    }
    throw error;
  }
}

function collectNames(node: Node, names: Set<string>): void {
  switch (node.kind) {
    case "constant":
      return;
    case "name":
      names.add(node.name);
      return;
    case "negate":
    case "not":
      collectNames(node.inner, names);
      return;
    case "binary":
      collectNames(node.left, names);
      collectNames(node.right, names);
      return;
    case "call":
      node.args.forEach((arg) => collectNames(arg, names));
  }
}

/** The number a value stands for, or null. */
function numeric(value: FormulaValue): number | null {
  if (typeof value === "number") {
    return value;
  }
  const text = value.trim();
  return /^[-+]?\d+(\.\d+)?$/.test(text) ? Number(text) : null;
}

/** The value as a number: 0 for a text that is none. */
export function valueNumber(value: FormulaValue): number {
  return numeric(value) ?? 0;
}

/** The value as it reads in a text. */
export function valueText(value: FormulaValue): string {
  return typeof value === "number" ? formatNumber(value) : value;
}

export function isTrue(value: FormulaValue): boolean {
  return typeof value === "number"
    ? value !== 0
    : !["", "0", "false", "no"].includes(value.trim().toLowerCase());
}

/** Rounds halves up, as the bot does. */
function roundTo(number: number, digits: number): number {
  const scale = 10 ** Math.trunc(Math.min(Math.max(digits, 0), 6));
  return Math.floor(number * scale + 0.5) / scale;
}

/** A number with at most two decimals. */
function formatNumber(number: number): string {
  const text = roundTo(number, 2)
    .toFixed(2)
    .replace(/\.?0+$/, "");
  return text === "-0" ? "0" : text;
}

function finite(number: number): number {
  return Number.isFinite(number) ? number : 0;
}

function same(left: FormulaValue, right: FormulaValue): boolean {
  const a = numeric(left);
  const b = numeric(right);
  return a !== null && b !== null ? a === b : valueText(left) === valueText(right);
}

function applyOperator(operator: string, left: FormulaValue, right: FormulaValue): FormulaValue {
  const a = valueNumber(left);
  const b = valueNumber(right);
  switch (operator) {
    case "+":
      return numeric(left) !== null && numeric(right) !== null
        ? finite(a + b)
        : valueText(left) + valueText(right);
    case "-":
      return finite(a - b);
    case "*":
      return finite(a * b);
    case "/":
      return finite(a / b);
    case "%":
      return finite(a % b);
    case "<":
      return Number(a < b);
    case "<=":
      return Number(a <= b);
    case ">":
      return Number(a > b);
    case ">=":
      return Number(a >= b);
    case "==":
      return Number(same(left, right));
    case "!=":
      return Number(!same(left, right));
    case "&&":
      return Number(isTrue(left) && isTrue(right));
    default:
      return Number(isTrue(left) || isTrue(right));
  }
}

const DEGREE = Math.PI / 180;

function callFunction(name: FunctionName, values: FormulaValue[]): FormulaValue {
  const at = (index: number) => valueNumber(values[index] ?? 0);
  const numbers = values.map(valueNumber);
  const text = valueText(values[0]);
  switch (name) {
    case "if":
      return isTrue(values[0]) ? values[1] : values[2];
    case "upper":
      return text.toUpperCase();
    case "lower":
      return text.toLowerCase();
    case "length":
      return Array.from(text).length;
    case "progress":
      return Math.min(Math.max(finite(at(0) / at(1)), 0), 1);
    case "min":
      return finite(Math.min(...numbers));
    case "max":
      return finite(Math.max(...numbers));
    case "clamp":
      return finite(Math.max(Math.min(at(0), at(2)), at(1)));
    case "round":
      return finite(roundTo(at(0), at(1)));
    case "floor":
      return finite(Math.floor(at(0)));
    case "ceil":
      return finite(Math.ceil(at(0)));
    case "abs":
      return finite(Math.abs(at(0)));
    case "sqrt":
      return finite(Math.sqrt(at(0)));
    case "pow":
      return finite(at(0) ** at(1));
    case "sin":
      return finite(Math.sin(at(0) * DEGREE));
    case "cos":
      return finite(Math.cos(at(0) * DEGREE));
  }
}

function evaluate(node: Node, values: ReadonlyMap<string, FormulaValue>): FormulaValue {
  switch (node.kind) {
    case "constant":
      return node.value;
    case "name":
      return values.get(node.name) ?? "";
    case "negate":
      return -valueNumber(evaluate(node.inner, values));
    case "not":
      return Number(!isTrue(evaluate(node.inner, values)));
    case "binary":
      return applyOperator(
        node.operator,
        evaluate(node.left, values),
        evaluate(node.right, values),
      );
    case "call":
      return callFunction(
        node.name,
        node.args.map((arg) => evaluate(arg, values)),
      );
  }
}

export type TemplatePiece = { kind: "text" | "formula"; value: string };

/** Splits a template such as `Level {level}` at its formulas. A brace never closed is text. */
export function templatePieces(template: string): TemplatePiece[] {
  const pieces: TemplatePiece[] = [];
  let rest = 0;
  for (const match of template.matchAll(/\{([^}]*)\}/g)) {
    pieces.push({ kind: "text", value: template.slice(rest, match.index) });
    pieces.push({ kind: "formula", value: match[1] });
    rest = match.index + match[0].length;
  }
  pieces.push({ kind: "text", value: template.slice(rest) });
  return pieces;
}

/** The template with each formula replaced by its result. One that cannot be read gives 0. */
export function renderTemplate(
  template: string,
  values: ReadonlyMap<string, FormulaValue>,
): string {
  return templatePieces(template)
    .map(({ kind, value }) => (kind === "text" ? value : valueText(evaluateOr0(value, values))))
    .join("");
}

export function evaluateOr0(
  source: string,
  values: ReadonlyMap<string, FormulaValue>,
): FormulaValue {
  const formula = formulaProblem(source, new Set(values.keys())) ? null : parseFormula(source);
  return formula ? formula.evaluate(values) : 0;
}

/** Renames an argument in a formula, leaving texts between quotes alone. */
export function renameInFormula(source: string, from: string, to: string): string {
  return source.replace(/'[^']*'|"[^"]*"|[A-Za-z_]\w*(?:\s*\()?/g, (word) =>
    word === from ? to : word,
  );
}

export function renameInTemplate(template: string, from: string, to: string): string {
  return templatePieces(template)
    .map(({ kind, value }) => (kind === "text" ? value : `{${renameInFormula(value, from, to)}}`))
    .join("");
}
