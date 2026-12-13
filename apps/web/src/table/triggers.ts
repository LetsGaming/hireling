import type { PublicDefinition, Trigger } from "@hireling/shared";

type Predicate = NonNullable<Trigger["condition"]>;

function readsActor(predicate: unknown): boolean {
  const p = predicate as { all?: unknown[]; any?: unknown[]; not?: unknown; pool?: object; attribute?: object };
  if (p.all) return p.all.some(readsActor);
  if (p.any) return p.any.some(readsActor);
  if (p.not) return readsActor(p.not);
  return ((p.pool ?? p.attribute) as { subject?: string } | undefined)?.subject === "actor";
}

/**
 * The server refuses these from anyone but the GM, because a reminder that appears would tell
 * what another character's hidden values are.
 */
export const gmOnlyRule = ({ event, scope, condition }: Trigger): boolean =>
  scope.kind !== "self" && ("threshold" in event || (condition !== null && readsActor(condition)));

export interface Draft {
  /** "test:<id>:<declared|passed|failed>" or "limit:<pool id>". */
  when: string;
  scope: Trigger["scope"]["kind"];
  range: number | string;
  unit: string;
  offer: boolean;
  costPool: string;
  costAmount: number | string;
  /** "" always, "keep" the condition as it is, otherwise "pool:", "attribute:" or "keyword:" and an id. */
  only: string;
  subject: "owner" | "actor";
  bound: "atLeast" | "atMost";
  value: number | string;
  text: string;
  kept: Predicate | null;
}

type Condition = Pick<Draft, "only" | "subject" | "bound" | "value">;

/** A keyword, or one value with one bound, is what the form can write. */
function simple(condition: Predicate): Partial<Condition> | null {
  const c = condition as { pool?: object; attribute?: object; keyword?: { subject: "owner" | "actor"; has: string } };
  if (c.keyword) return { only: `keyword:${c.keyword.has}`, subject: c.keyword.subject };
  const kind = c.pool ? "pool" : c.attribute ? "attribute" : null;
  if (!kind) return null;
  const bounds = c[kind] as { subject?: "owner" | "actor"; id: string; atLeast?: number; atMost?: number };
  if ((bounds.atLeast === undefined) === (bounds.atMost === undefined)) return null;
  return {
    only: `${kind}:${bounds.id}`,
    subject: bounds.subject ?? "owner",
    bound: bounds.atLeast === undefined ? "atMost" : "atLeast",
    value: bounds.atLeast ?? bounds.atMost ?? 0,
  };
}

export function draftOf(definition: PublicDefinition, trigger?: Trigger): Draft {
  const draft: Draft = {
    when: `test:${definition.testCategories[0]?.id ?? ""}:declared`,
    scope: "self",
    range: "",
    unit: "",
    offer: false,
    costPool: "",
    costAmount: 1,
    only: "",
    subject: "owner",
    bound: "atLeast",
    value: 1,
    text: "",
    kept: null,
  };
  if (!trigger) return draft;
  const { event, scope, condition, type, cost, text } = trigger;
  draft.when = "threshold" in event ? `limit:${event.threshold}` : `test:${event.test}:${event.on}`;
  draft.scope = scope.kind;
  if (scope.kind === "ally-aura") {
    draft.range = scope.range;
    draft.unit = scope.unit;
  }
  draft.offer = type === "cta";
  draft.costPool = cost?.pool ?? "";
  draft.costAmount = cost?.amount ?? 1;
  draft.text = text;
  if (condition !== null) Object.assign(draft, simple(condition) ?? { only: "keep", kept: condition });
  return draft;
}

const whole = (value: number | string): boolean => value !== "" && Number.isInteger(Number(value));

/** The rule a draft stands for, or what is still missing. */
export function triggerOf(draft: Draft): Trigger | string {
  const [kind, id = "", on] = draft.when.split(":");
  if (!id) return "Choose when it applies.";
  const event = kind === "limit" ? { threshold: id } : { test: id, on: on as "declared" | "passed" | "failed" };

  if (draft.scope === "ally-aura" && !(Number(draft.range) > 0 && draft.unit.trim())) return "Give the range and its unit.";
  const scope: Trigger["scope"] =
    draft.scope === "ally-aura"
      ? { kind: draft.scope, range: Number(draft.range), unit: draft.unit.trim() }
      : { kind: draft.scope };

  let condition: Predicate | null = null;
  if (draft.only === "keep") condition = draft.kept;
  else if (draft.only) {
    const [type, of = ""] = draft.only.split(":");
    if (type === "keyword") condition = { keyword: { subject: draft.subject, has: of } };
    else {
      if (!whole(draft.value)) return "Give the number the condition compares with.";
      const bounds = { subject: draft.subject, id: of, [draft.bound]: Number(draft.value) };
      condition = (type === "pool" ? { pool: bounds } : { attribute: bounds }) as Predicate;
    }
  }

  const paid = draft.offer && draft.costPool !== "";
  if (paid && !(whole(draft.costAmount) && Number(draft.costAmount) >= 1)) return "Give what it costs.";
  const text = draft.text.trim();
  if (!text) return "Write what the reminder says.";

  return {
    event,
    scope,
    condition,
    type: draft.offer ? "cta" : "informational",
    ...(paid ? { cost: { pool: draft.costPool, amount: Number(draft.costAmount) } } : {}),
    text,
  };
}

export function whenName(definition: PublicDefinition | null, { event }: Trigger): string {
  if ("threshold" in event) {
    return `${definition?.pools.find((p) => p.id === event.threshold)?.label ?? event.threshold} above its limit`;
  }
  const test = definition?.testCategories.find((c) => c.id === event.test)?.label ?? event.test;
  return `${test} ${event.on}`;
}

export const SCOPES: { id: Trigger["scope"]["kind"]; label: string }[] = [
  { id: "self", label: "Only this character" },
  { id: "party", label: "Anyone in the party" },
  { id: "ally-aura", label: "Anyone within range" },
];
