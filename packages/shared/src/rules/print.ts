import type { DerivedFormula, Predicate, Trigger } from "../definition.js";

/** The schema allows a cost on a trigger that only informs. The validator refuses it, and the language cannot say it. */
export class UnprintableRuleError extends Error {
  readonly code = "cost-without-action";
  constructor() {
    super("only a rule that asks can have a cost");
  }
}

/** Every finite number reads back as itself. */
export const printNumber = (value: number): string =>
  Object.is(value, -0) ? "-0" : String(value).replace("e+", "e");

const quote = (value: string): string => JSON.stringify(value);

function printPredicate(predicate: Predicate): string {
  const each = (items: unknown[]) => items.map((p) => printPredicate(p as Predicate)).join(", ");
  if ("all" in predicate) return "all(" + each(predicate.all) + ")";
  if ("any" in predicate) return "any(" + each(predicate.any) + ")";
  if ("not" in predicate) return "not " + printPredicate(predicate.not as Predicate);
  if ("keyword" in predicate) return predicate.keyword.subject + " has " + predicate.keyword.has;
  const [kind, bounds] = "pool" in predicate ? (["pool", predicate.pool] as const) : (["attribute", predicate.attribute] as const);
  return [
    ...(bounds.subject ? [bounds.subject] : []),
    kind,
    bounds.id,
    ...(bounds.atLeast === undefined ? [] : [">=", printNumber(bounds.atLeast)]),
    ...(bounds.atMost === undefined ? [] : ["<=", printNumber(bounds.atMost)]),
  ].join(" ");
}

/** The text of a trigger. parseRule gives the same trigger back. */
export function printRule({ event, scope, condition, type, cost, text }: Trigger): string {
  if (cost && type !== "cta") throw new UnprintableRuleError();
  const effect = type === "cta" ? "ask " + quote(text) : "remind " + quote(text);
  return [
    "on " + ("test" in event ? "test " + event.test + " " + event.on : "threshold " + event.threshold),
    "for " + (scope.kind === "ally-aura" ? "allies within " + printNumber(scope.range) + " " + quote(scope.unit) : scope.kind),
    ...(condition === null ? [] : ["when " + printPredicate(condition)]),
    effect + (cost ? " cost " + printNumber(cost.amount) + " " + cost.pool : ""),
  ].join("\n");
}

/** The text of a derived formula. parseFormula gives the same formula back. */
export function printFormula({ terms, plus, halve, min }: DerivedFormula): string {
  const printed = terms.map((term) => {
    const [kind, named] =
      "attribute" in term ? ["attribute", term.attribute] : "skill" in term ? ["skill", term.skill] : ["field", term.field];
    return (term.factor === undefined ? "" : printNumber(term.factor) + "*") + kind + " " + named;
  });
  return (
    printed.join(" + ") +
    (plus === undefined ? "" : " + " + printNumber(plus)) +
    (halve ? " | halve" : "") +
    (min === undefined ? "" : " | min " + printNumber(min))
  );
}
