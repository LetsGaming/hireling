import type { DerivedFormula, Predicate, Trigger } from "../definition.js";
import type { DerivedSource } from "../derived.js";

/** What a rule reads of one character. */
export interface RuleSheet {
  attributes: Readonly<Record<string, number>>;
  /** Values by pool id. */
  pools: Readonly<Record<string, number>>;
  /** The words of the keyword field, as written. */
  keywords: readonly string[];
}

export type RuleHappening = { test: string; on: "declared" | "passed" | "failed" } | { threshold: string };

export interface RuleMoment {
  happening: RuleHappening;
  owner: RuleSheet;
  /** The owner's own sheet when the owner is who acts. */
  actor: RuleSheet;
  /** Labels of the definition's keywords by id. */
  labels: Readonly<Record<string, string>>;
}

/** A result, and how many parts of the rule were looked at to reach it. */
export interface Evaluation<T> {
  value: T;
  steps: number;
}

const read = <T>(held: Readonly<Record<string, T>> | undefined, id: string): T | undefined =>
  held && Object.hasOwn(held, id) ? held[id] : undefined;

function holds(predicate: Predicate, moment: RuleMoment, count: { steps: number }): boolean {
  count.steps += 1;
  const test = (p: unknown) => holds(p as Predicate, moment, count);
  if ("all" in predicate) return predicate.all.every(test);
  if ("any" in predicate) return predicate.any.some(test);
  if ("not" in predicate) return !test(predicate.not);
  if ("keyword" in predicate) {
    const { subject, has } = predicate.keyword;
    const label = (read(moment.labels, has) ?? has).toLowerCase();
    return moment[subject].keywords.some((word) => word.trim().toLowerCase() === label);
  }
  const bounds = "pool" in predicate ? predicate.pool : predicate.attribute;
  const sheet = moment[bounds.subject ?? "owner"];
  const value = read("pool" in predicate ? sheet.pools : sheet.attributes, bounds.id);
  if (value === undefined) return false;
  return (bounds.atLeast === undefined || value >= bounds.atLeast) && (bounds.atMost === undefined || value <= bounds.atMost);
}

/**
 * Whether a trigger answers to a moment. It says what the session engine does with the trigger alone:
 * the distance of an aura and a reminder that was turned off are the table's, not the rule's.
 */
export function evaluateRule({ event, scope, condition }: Trigger, moment: RuleMoment): Evaluation<boolean> {
  const count = { steps: 2 };
  const { happening } = moment;
  const reacts =
    (scope.kind !== "self" || moment.owner === moment.actor) &&
    ("threshold" in happening
      ? "threshold" in event && event.threshold === happening.threshold
      : "test" in event && event.test === happening.test && event.on === happening.on);
  return { value: reacts && (condition === null || holds(condition, moment, count)), steps: count.steps };
}

/** The value of a formula on a sheet, absent as soon as one thing it names is not there. */
export function evaluateFormula(formula: DerivedFormula, from: DerivedSource): Evaluation<number | undefined> {
  let steps = 1;
  let total = formula.plus ?? 0;
  for (const term of formula.terms) {
    steps += 1;
    let found: number | undefined;
    if ("attribute" in term) found = read(from.attributes, term.attribute);
    else if ("skill" in term) found = read(from.skills, term.skill);
    else {
      const written = read(from.fields, term.field);
      const digits = typeof written === "string" ? written.trim() : "";
      found = /^\d{1,3}$/.test(digits) ? Number(digits) : undefined;
    }
    if (found === undefined) return { value: undefined, steps };
    total += found * (term.factor ?? 1);
  }
  if (formula.halve) total = Math.ceil(total / 2);
  return { value: formula.min === undefined ? total : Math.max(total, formula.min), steps };
}

const parts = (predicate: Predicate): number => {
  const sum = (items: unknown[]) => items.reduce((n: number, p) => n + parts(p as Predicate), 1);
  if ("all" in predicate) return sum(predicate.all);
  if ("any" in predicate) return sum(predicate.any);
  return "not" in predicate ? sum([predicate.not]) : 1;
};

/** The event, the scope and every part of the condition. */
export const ruleSize = ({ condition }: Trigger): number => 2 + (condition === null ? 0 : parts(condition));

/** Every term, and what is done with their sum. */
export const formulaSize = ({ terms }: DerivedFormula): number => 1 + terms.length;
