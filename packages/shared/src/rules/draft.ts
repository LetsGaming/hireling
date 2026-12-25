import type { SystemDefinition, Trigger } from "../definition.js";
import { printRule } from "./print.js";

/** What a sentence of an ability needs that a trigger cannot say. */
export const MISSING_FEATURES = {
  "one-skill": "a test of one skill, not of a whole test category",
  condition: "a condition gained, held or lost",
  "pool-moment": "a pool changing in a way that is no threshold",
  rest: "a rest",
  "gm-pool": "a spend from the GM's pool",
  "party-pool": "a spend from a pool of the party",
  "derived-change": "a change to a derived value or a maximum",
  duration: "something that lasts for a time",
  limit: "a limit of once per scene, session or day",
  standing: "a standing state in the fiction",
  "own-action": "an action the player starts",
  "fiction-moment": "a moment in the fiction that no test or pool marks",
  "pool-effect": "an effect that changes a pool",
  "not-understood": "a game term the drafter cannot place",
} as const;

export type MissingFeature = keyof typeof MISSING_FEATURES;

export interface AbilityDraft {
  /** Rules in the language, each from one sentence. Nothing has checked them yet. */
  rules: string[];
  /** What the sentences without a rule would need. Empty when they hold no rule at all. */
  missing: MissingFeature[];
}

const escaped = (label: string): string => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const oneOf = (labels: readonly string[]): string =>
  labels.length === 0
    ? "(?!)"
    : [...labels]
        .sort((a, b) => b.length - a.length)
        .map(escaped)
        .join("|");

interface Lexicon {
  tests: Map<string, string>;
  pools: Map<string, { id: string; scope: string }>;
  test: string;
  skill: string;
  attribute: string;
  pool: string;
  gmPool: string;
  partyPool: string;
  condition: string;
  derived: string;
  keyword: string;
}

function lexiconOf(definition: SystemDefinition): Lexicon {
  const labels = (list: readonly { label: string }[]) => list.map(({ label }) => label);
  const scoped = (scope: string) => labels(definition.pools.filter((pool) => pool.scope === scope));
  return {
    tests: new Map(definition.testCategories.map(({ id, label }) => [label.toLowerCase(), id])),
    pools: new Map(definition.pools.map(({ id, label, scope }) => [label.toLowerCase(), { id, scope }])),
    test: oneOf(labels(definition.testCategories)),
    skill: oneOf(labels(definition.skills)),
    attribute: oneOf(labels(definition.attributes)),
    pool: oneOf(labels(definition.pools)),
    gmPool: oneOf(scoped("gm")),
    partyPool: oneOf(scoped("party")),
    condition: oneOf(labels(definition.conditions)),
    derived: oneOf(labels(definition.derived ?? [])),
    keyword: oneOf(labels(definition.keywords)),
  };
}

const OUTCOMES: Record<string, "declared" | "passed" | "failed"> = {
  fail: "failed",
  fails: "failed",
  pass: "passed",
  passes: "passed",
  win: "passed",
  wins: "passed",
  "succeed at": "passed",
  "succeeds at": "passed",
  make: "declared",
  makes: "declared",
};
const UNIT = "metres";

/** The rules a sentence stands for when a test of a whole category is its moment. */
function rulesOf(sentence: string, lasts: boolean, words: Lexicon): Trigger[] {
  const narrowed = "(?! to (?:" + words.skill + "))";
  const verbs = "(fails?|pass(?:es)?|wins?|succeeds? at|makes?)";
  const own = new RegExp("\\b(?:when|whenever|if) you " + verbs + " an? (" + words.test + ")\\b" + narrowed, "i").exec(sentence);
  const ally = new RegExp(
    "\\bwhen an ally(?: within (?:reach|(\\d+) metres?))? " + verbs + " an? (" + words.test + ")\\b" + narrowed,
    "i",
  ).exec(sentence);
  const spend = new RegExp("\\byou may spend (\\d+) (" + words.pool + ")\\b", "i").exec(sentence);
  const pool = spend ? words.pools.get((spend[2] ?? "").toLowerCase()) : undefined;
  const amount = Number(spend?.[1]);
  const effect =
    pool && amount >= 1
      ? {
          condition: { pool: { subject: "owner" as const, id: pool.id, atLeast: amount } },
          type: "cta" as const,
          cost: { pool: pool.id, amount },
          text: sentence,
        }
      : { condition: null, type: "informational" as const, text: sentence };

  if (own || ally) {
    const [, first, second, third] = own ?? ally ?? [];
    const [range, verb, label] = own ? [undefined, first, second] : [first, second, third];
    const test = words.tests.get((label ?? "").toLowerCase());
    const on = OUTCOMES[(verb ?? "").toLowerCase()];
    if (!test || !on) return [];
    const scope: Trigger["scope"] = own
      ? { kind: "self" }
      : range
        ? { kind: "ally-aura", range: Number(range), unit: UNIT }
        : { kind: "party" };
    return [{ event: { test, on }, scope, ...effect }];
  }

  const tests = "(?:" + words.test + ")s?";
  const bonus = new RegExp("\\b(?:gains?|adds?) \\+?\\d+ dic?e (?:on|to) (" + tests + "(?: and " + tests + ")*)", "i").exec(sentence);
  const later = lasts || /\b(until|next)\b/i.test(sentence) || /^(when|whenever|if|after|on) /i.test(sentence);
  if (!bonus || later) return [];
  // A distance from something else, such as a lamp, is not the distance from the owner that a rule measures.
  const near = /^allies within (\d+) metres?(?: of you)?\b(?! of\b)/i.exec(sentence);
  const scope: Trigger["scope"] = near
    ? { kind: "ally-aura", range: Number(near[1]), unit: UNIT }
    : /\ballies\b/i.test(sentence)
      ? { kind: "party" }
      : { kind: "self" };
  return (bonus[1] ?? "").split(/ and /i).flatMap((label): Trigger[] => {
    const test = words.tests.get(label.toLowerCase()) ?? words.tests.get(label.toLowerCase().replace(/s$/, ""));
    return test ? [{ event: { test, on: "declared" }, scope, condition: null, type: "informational", text: sentence }] : [];
  });
}

/** Every feature a sentence without a rule would need, or none when it states no rule. */
function missingOf(sentence: string, lasts: boolean, words: Lexicon): MissingFeature[] {
  const has = (pattern: string, flags = "i") => new RegExp(pattern, flags).test(sentence);
  const found: MissingFeature[] = [];
  const add = (feature: MissingFeature, applies: boolean) => {
    if (applies) found.push(feature);
  };
  const { skill, attribute, pool, test, condition, derived } = words;
  add(
    "one-skill",
    has("\\b(?:" + skill + ") (?:Tests?|rolls?)\\b|\\b(?:" + test + ")s? to (?:" + skill + ")\\b") ||
      has("\\bdic?e (?:on|to) (?:" + skill + ")\\b|\\blowest (?:" + skill + ")\\b|\\broll (?:" + attribute + ")\\b"),
  );
  add("condition", has("\\b(?:" + condition + ")\\b", ""));
  add(
    "pool-moment",
    has("\\b(?:when|whenever)\\b.*\\b(?:would take|takes?) (?:\\w+ )*to \\d+ (?:" + pool + ")\\b") ||
      has("\\b(?:when|whenever) \\w+(?: \\w+)* (?:gains?|would take|loses?) (?:\\d+ )?(?:" + pool + ")\\b"),
  );
  add("rest", has("\\b(?:Breather|rests?|resting|sleeps?)\\b"));
  add("gm-pool", has("\\bspends? \\d+ (?:" + words.gmPool + ")\\b"));
  add("party-pool", has("\\b(?:draw|spends?) \\d+ (?:from )?(?:" + words.partyPool + ")\\b"));
  add("derived-change", has("\\b(?:maximum (?:" + pool + ")|(?:" + derived + ")) (?:rises|falls|is)\\b|\\b(?:reduce|raise)s? your (?:" + derived + ")\\b"));
  add("duration", lasts || has("\\b(?:until|for the scene|next round|the next|lasts?|longer)\\b"));
  add("limit", has("\\bonce (?:in|each|a|per)\\b|\\bat most once\\b|\\bthe first time\\b"));
  add("standing", has("^while\\b"));
  add("own-action", has("^as an action\\b|\\bmay spend \\d+\\b|^(?:spend|ring|throw|strike|make|name|offer|speak)\\b|\\bspend \\d+ (?:" + pool + ") to\\b"));
  add("fiction-moment", has("^(?:when|whenever|if|on|after|each attempt)\\b|, when\\b"));
  add(
    "pool-effect",
    has("\\b(?:loses?|regains?|takes?|removes?|restores?|gains?) (?:all |\\d+ (?:more )?)(?:" + pool + ")\\b|\\badds? \\d+ (?:die |dice )?to (?:" + pool + ")\\b"),
  );
  if (found.length > 0) return found;
  const term = has("\\b(?:" + [pool, test, skill, attribute, derived].join("|") + ")\\b", "") || has("\\bdic?e\\b|\\bMark \\d|\\bharm\\b|\\+\\d");
  return term ? ["not-understood"] : [];
}

/**
 * Reads the sentences of an ability. A sentence becomes a rule only when its moment is a test of a whole
 * category; everything else is named as what it would need. The drafts are proposals for a person to read.
 */
export function draftRules(ability: { text?: string | undefined }, definition: SystemDefinition): AbilityDraft {
  const words = lexiconOf(definition);
  const text = (ability.text ?? "").replace(/\s+/g, " ").trim();
  const lasts = /\bLasts:/.test(text);
  const body = text.replace(/^.*?\bEffect:\s*/, "").replace(/\bFed:\s*/g, "");
  const sentences = body.split(/(?<=[.!?])\s+(?=[A-Z+])/).filter((sentence) => sentence.length > 0);
  const rules: string[] = [];
  const missing = new Set<MissingFeature>();
  for (const sentence of sentences) {
    const drafted = rulesOf(sentence, lasts, words);
    for (const rule of drafted) rules.push(printRule(rule));
    if (drafted.length === 0) for (const feature of missingOf(sentence, lasts, words)) missing.add(feature);
  }
  return { rules: [...new Set(rules)], missing: [...missing] };
}
