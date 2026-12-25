import type { DerivedFormula, Predicate, Trigger } from "../definition.js";

export type RuleFaultCode =
  | "bad-character"
  | "bad-string"
  | "unterminated-string"
  | "unexpected-token"
  | "unexpected-end"
  | "bad-id"
  | "bad-number"
  | "empty-text"
  | "out-of-range";

/** Why a text is not in the language. at is an offset into the text. */
export interface RuleFault {
  code: RuleFaultCode;
  at: number;
  expected: string;
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; fault: RuleFault };

interface Token {
  kind: "word" | "string" | "punct";
  /** Of a string, the value it stands for. */
  text: string;
  at: number;
}

const PUNCTUATION = [">=", "<=", "(", ")", ",", "*", "|", "+"] as const;
const WORD = /[A-Za-z0-9.-]+/y;
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const NUMBER = /^-?\d+(\.\d+)?(e-?\d+)?$/;

function tokenize(text: string): Token[] | RuleFault {
  const tokens: Token[] = [];
  let at = 0;
  while (at < text.length) {
    const char = text.charAt(at);
    if (/\s/.test(char)) {
      at += 1;
      continue;
    }
    if (char === '"') {
      let end = at + 1;
      while (end < text.length && text.charAt(end) !== '"') end += text.charAt(end) === "\\" ? 2 : 1;
      if (end >= text.length) return { code: "unterminated-string", at, expected: 'a closing "' };
      let value: unknown;
      try {
        value = JSON.parse(text.slice(at, end + 1));
      } catch {
        return { code: "bad-string", at, expected: "a JSON string" };
      }
      tokens.push({ kind: "string", text: value as string, at });
      at = end + 1;
      continue;
    }
    const punct = PUNCTUATION.find((p) => text.startsWith(p, at));
    if (punct) {
      tokens.push({ kind: "punct", text: punct, at });
      at += punct.length;
      continue;
    }
    WORD.lastIndex = at;
    const word = WORD.exec(text)?.[0];
    if (!word) return { code: "bad-character", at, expected: "a word, a number, a string or one of ( ) , * | + >= <=" };
    tokens.push({ kind: "word", text: word, at });
    at += word.length;
  }
  return tokens;
}

/** What an id in the text names. No kind names an ability or another rule. */
export type Refers = "test" | "pool" | "keyword" | "attribute" | "skill" | "field";
export type RuleName = "rule" | "event" | "scope" | "predicate" | "effect" | "formula" | "term";

export type GrammarNode =
  | { kind: "word"; word: string }
  | { kind: "punct"; text: string }
  | { kind: "id"; refers: Refers }
  /** above is an exclusive lower bound. */
  | { kind: "number"; integer: boolean; min?: number; above?: number }
  | { kind: "string" }
  | { kind: "seq"; parts: GrammarNode[] }
  /** The first option that matches is taken. */
  | { kind: "alt"; options: GrammarNode[] }
  | { kind: "opt"; part: GrammarNode }
  /** One item or more. */
  | { kind: "list"; item: GrammarNode; separator: string }
  | { kind: "ref"; name: RuleName };

const word = (text: string): GrammarNode => ({ kind: "word", word: text });
const punct = (text: string): GrammarNode => ({ kind: "punct", text });
const id = (refers: Refers): GrammarNode => ({ kind: "id", refers });
const seq = (...parts: GrammarNode[]): GrammarNode => ({ kind: "seq", parts });
const alt = (...options: GrammarNode[]): GrammarNode => ({ kind: "alt", options });
const opt = (part: GrammarNode): GrammarNode => ({ kind: "opt", part });
const ref = (name: RuleName): GrammarNode => ({ kind: "ref", name });
const integer: GrammarNode = { kind: "number", integer: true };
const text: GrammarNode = { kind: "string" };
const subject = alt(word("owner"), word("actor"));
const group = (name: string) =>
  seq(word(name), punct("("), { kind: "list", item: ref("predicate"), separator: "," }, punct(")"));

/** The whole language. The parser accepts a text exactly when this table derives it. */
export const GRAMMAR: Record<RuleName, GrammarNode> = {
  rule: seq(word("on"), ref("event"), word("for"), ref("scope"), opt(seq(word("when"), ref("predicate"))), ref("effect")),
  event: alt(
    seq(word("test"), id("test"), alt(word("declared"), word("passed"), word("failed"))),
    seq(word("threshold"), id("pool")),
  ),
  scope: alt(
    word("self"),
    word("party"),
    seq(word("allies"), word("within"), { kind: "number", integer: false, above: 0 }, text),
  ),
  predicate: alt(
    group("all"),
    group("any"),
    seq(word("not"), ref("predicate")),
    seq(subject, word("has"), id("keyword")),
    seq(
      opt(subject),
      alt(seq(word("pool"), id("pool")), seq(word("attribute"), id("attribute"))),
      opt(seq(punct(">="), integer)),
      opt(seq(punct("<="), integer)),
    ),
  ),
  effect: alt(
    seq(word("remind"), text),
    seq(word("ask"), text, opt(seq(word("cost"), { kind: "number", integer: true, min: 1 }, id("pool")))),
  ),
  formula: seq(
    { kind: "list", item: ref("term"), separator: "+" },
    opt(seq(punct("+"), integer)),
    opt(seq(punct("|"), word("halve"))),
    opt(seq(punct("|"), word("min"), integer)),
  ),
  term: seq(
    opt(seq(integer, punct("*"))),
    alt(seq(word("attribute"), id("attribute")), seq(word("skill"), id("skill")), seq(word("field"), id("field"))),
  ),
};

interface Furthest {
  index: number;
  code: RuleFaultCode;
  expected: string;
}

/** The index after the node, or -1. */
function match(node: GrammarNode, tokens: readonly Token[], index: number, far: Furthest): number {
  const miss = (code: RuleFaultCode, expected: string): number => {
    if (index > far.index) Object.assign(far, { index, code, expected });
    return -1;
  };
  const token = tokens[index];
  switch (node.kind) {
    case "word":
      return token?.kind === "word" && token.text === node.word ? index + 1 : miss("unexpected-token", node.word);
    case "punct":
      return token?.kind === "punct" && token.text === node.text ? index + 1 : miss("unexpected-token", node.text);
    case "string":
      if (token?.kind !== "string") return miss("unexpected-token", "a string");
      return token.text.length > 0 ? index + 1 : miss("empty-text", "a string with something in it");
    case "id":
      return token?.kind === "word" && ID.test(token.text) ? index + 1 : miss("bad-id", "the id of a " + node.refers);
    case "number": {
      if (token?.kind !== "word" || !NUMBER.test(token.text)) return miss("bad-number", "a number");
      const value = Number(token.text);
      if (node.integer && !Number.isInteger(value)) return miss("bad-number", "a whole number");
      const within =
        Number.isFinite(value) &&
        (node.min === undefined || value >= node.min) &&
        (node.above === undefined || value > node.above);
      return within ? index + 1 : miss("out-of-range", "a number in range");
    }
    case "seq": {
      let next = index;
      for (const part of node.parts) {
        next = match(part, tokens, next, far);
        if (next < 0) return -1;
      }
      return next;
    }
    case "alt": {
      for (const option of node.options) {
        const next = match(option, tokens, index, far);
        if (next >= 0) return next;
      }
      return -1;
    }
    case "opt": {
      const next = match(node.part, tokens, index, far);
      return next < 0 ? index : next;
    }
    case "list": {
      let next = match(node.item, tokens, index, far);
      if (next < 0) return -1;
      for (;;) {
        const separator = tokens[next];
        if (separator?.kind !== "punct" || separator.text !== node.separator) return next;
        const after = match(node.item, tokens, next + 1, far);
        if (after < 0) return next;
        next = after;
      }
    }
    case "ref":
      return match(GRAMMAR[node.name], tokens, index, far);
  }
}

/** Reads tokens the table has already accepted, so it never has to refuse one. */
class Cursor {
  private index = 0;
  constructor(private readonly tokens: readonly Token[]) {}

  take(): string {
    return this.tokens[this.index++]?.text ?? "";
  }
  number(): number {
    return Number(this.take());
  }
  is(kind: Token["kind"], value: string, ahead = 0): boolean {
    const token = this.tokens[this.index + ahead];
    return token?.kind === kind && token.text === value;
  }
  skip(kind: Token["kind"], value: string): boolean {
    if (!this.is(kind, value)) return false;
    this.index += 1;
    return true;
  }
}

function buildPredicate(cursor: Cursor): Predicate {
  let first = cursor.take();
  if (first === "all" || first === "any") {
    cursor.take();
    const items = [buildPredicate(cursor)];
    while (cursor.skip("punct", ",")) items.push(buildPredicate(cursor));
    cursor.take();
    return (first === "all" ? { all: items } : { any: items }) as Predicate;
  }
  if (first === "not") return { not: buildPredicate(cursor) } as Predicate;
  let subject: "owner" | "actor" | undefined;
  if (first === "owner" || first === "actor") {
    subject = first;
    if (cursor.skip("word", "has")) return { keyword: { subject, has: cursor.take() } };
    first = cursor.take();
  }
  const bounds = {
    ...(subject ? { subject } : {}),
    id: cursor.take(),
    ...(cursor.skip("punct", ">=") ? { atLeast: cursor.number() } : {}),
    ...(cursor.skip("punct", "<=") ? { atMost: cursor.number() } : {}),
  };
  return first === "pool" ? { pool: bounds } : { attribute: bounds };
}

function buildRule(cursor: Cursor): Trigger {
  cursor.take();
  const event: Trigger["event"] =
    cursor.take() === "test"
      ? { test: cursor.take(), on: cursor.take() as "declared" | "passed" | "failed" }
      : { threshold: cursor.take() };
  cursor.take();
  const kind = cursor.take();
  const scope: Trigger["scope"] =
    kind === "allies"
      ? { kind: "ally-aura", range: (cursor.take(), cursor.number()), unit: cursor.take() }
      : { kind: kind as "self" | "party" };
  const condition = cursor.skip("word", "when") ? buildPredicate(cursor) : null;
  const asks = cursor.take() === "ask";
  const words = cursor.take();
  const cost = cursor.skip("word", "cost") ? { amount: cursor.number(), pool: cursor.take() } : undefined;
  return {
    event,
    scope,
    condition,
    type: asks ? "cta" : "informational",
    ...(cost ? { cost: { pool: cost.pool, amount: cost.amount } } : {}),
    text: words,
  };
}

function buildFormula(cursor: Cursor): DerivedFormula {
  const term = (): DerivedFormula["terms"][number] => {
    const factor = cursor.is("punct", "*", 1) ? cursor.number() : undefined;
    if (factor !== undefined) cursor.take();
    const kind = cursor.take();
    const named = cursor.take();
    const scaled = factor === undefined ? {} : { factor };
    if (kind === "attribute") return { attribute: named, ...scaled };
    return kind === "skill" ? { skill: named, ...scaled } : { field: named, ...scaled };
  };
  const terms = [term()];
  let plus: number | undefined;
  while (cursor.skip("punct", "+")) {
    const another = cursor.is("punct", "*", 1) || ["attribute", "skill", "field"].some((k) => cursor.is("word", k));
    if (another) terms.push(term());
    else plus = cursor.number();
  }
  const halve = cursor.is("word", "halve", 1) && cursor.skip("punct", "|") && cursor.skip("word", "halve");
  const min = cursor.skip("punct", "|") ? (cursor.take(), cursor.number()) : undefined;
  return {
    terms,
    ...(plus === undefined ? {} : { plus }),
    ...(halve ? { halve: true as const } : {}),
    ...(min === undefined ? {} : { min }),
  };
}

function parse<T>(source: string, start: RuleName, build: (cursor: Cursor) => T): Parsed<T> {
  const tokens = tokenize(source);
  if (!Array.isArray(tokens)) return { ok: false, fault: tokens };
  const far: Furthest = { index: -1, code: "unexpected-token", expected: "" };
  const end = match(GRAMMAR[start], tokens, 0, far);
  if (end === tokens.length) return { ok: true, value: build(new Cursor(tokens)) };
  // Where the table got furthest; text left over after a whole rule counts from its first token.
  const index = Math.max(far.index, end);
  const token = tokens[index];
  if (!token) return { ok: false, fault: { code: "unexpected-end", at: source.length, expected: far.expected } };
  const expected = far.index >= end ? far.expected : "the end of the text";
  return { ok: false, fault: { code: far.index >= end ? far.code : "unexpected-token", at: token.at, expected } };
}

/** One trigger from its text. */
export const parseRule = (source: string): Parsed<Trigger> => parse(source, "rule", buildRule);

/** One derived formula from its text. */
export const parseFormula = (source: string): Parsed<DerivedFormula> => parse(source, "formula", buildFormula);

/** How long a text is, in the unit the step bound is stated in. Undefined when it cannot be split into tokens. */
export function tokenCount(source: string): number | undefined {
  const tokens = tokenize(source);
  return Array.isArray(tokens) ? tokens.length : undefined;
}
