import type { Derived, DerivedFormula } from "./definition.js";

/** What a formula reads and what overrides it. */
export interface DerivedSource {
  attributes?: Record<string, number> | undefined;
  skills?: Record<string, number> | undefined;
  fields: Record<string, string | string[]>;
  derived?: Record<string, number> | undefined;
}

export interface DerivedValue {
  id: string;
  label: string;
  ruleEntry?: string;
  /** What the sheet shows, absent when nothing is stored and nothing can be calculated. */
  value?: number;
  stored?: number;
  calculated?: number;
}

const read = (held: Record<string, number> | undefined, id: string): number | undefined =>
  held && Object.hasOwn(held, id) ? held[id] : undefined;

function asNumber(value: string | string[] | undefined): number | undefined {
  const text = typeof value === "string" ? value.trim() : "";
  return /^\d{1,3}$/.test(text) ? Number(text) : undefined;
}

/** Absent as soon as one thing the formula names is not on the sheet. */
export function calculate(formula: DerivedFormula, from: DerivedSource): number | undefined {
  let total = formula.plus ?? 0;
  for (const term of formula.terms) {
    const found =
      "attribute" in term
        ? read(from.attributes, term.attribute)
        : "skill" in term
          ? read(from.skills, term.skill)
          : asNumber(Object.hasOwn(from.fields, term.field) ? from.fields[term.field] : undefined);
    if (found === undefined) return undefined;
    total += found * (term.factor ?? 1);
  }
  if (formula.halve) total = Math.ceil(total / 2);
  return formula.min === undefined ? total : Math.max(total, formula.min);
}

/** The values that stand on their own; a pool's maximum is held by the pool. */
export function derivedValues(definitions: readonly Derived[], from: DerivedSource): DerivedValue[] {
  return definitions
    .filter((entry) => entry.pool === undefined)
    .map(({ id, label, ruleEntry, formula }) => {
      const stored = read(from.derived, id);
      const calculated = formula && calculate(formula, from);
      const value = stored ?? calculated;
      return {
        id,
        label,
        ...(ruleEntry === undefined ? {} : { ruleEntry }),
        ...(value === undefined ? {} : { value }),
        ...(stored === undefined ? {} : { stored }),
        ...(calculated === undefined ? {} : { calculated }),
      };
    });
}
