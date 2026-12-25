import type { Predicate, SystemDefinition, Trigger } from "../definition.js";
import { evaluateRule, type RuleSheet } from "./evaluate.js";

/**
 * What a session can hold, as the commands allow it:
 * - a score is absent, or 0 to 999, or what a ready-made start of the definition gives;
 * - a character has a pool of its own scope, or one it named itself, with a value of 0 to 999, or does not have it;
 * - a keyword is on a sheet when the definition has a keyword field to write it in and its label can be typed;
 * - any character may hold any ability, and may be the one who acts;
 * - a threshold is crossed from a value at or below it to one above it.
 */
const HIGHEST = 999;
const LONGEST_WORD = 120;
const OWN_POOL = /^own-[a-z0-9-]{1,60}$/i;

interface Place {
  ability: string;
  index: number;
}

/** A mistake in the rules of a definition that no single rule's shape shows. */
export type Finding =
  /** No session can raise the reminder. */
  | ({ code: "never-fires" } & Place)
  /** No session can raise the reminder while its owner holds what it costs. */
  | ({ code: "unpayable" } & Place)
  /** One happening can raise both reminders for one owner, and both spend the same pool. */
  | ({ code: "double-spend"; other: Place; pool: string } & Place);

type Who = "owner" | "actor";
type Value = number | boolean | undefined;

interface Slot {
  who: Who;
  kind: "pool" | "attribute" | "keyword";
  /** Of a keyword, its label. */
  id: string;
  cuts: Set<number>;
}

const canHold = (definition: SystemDefinition, id: string): boolean =>
  definition.pools.some((pool) => pool.id === id && (pool.scope === "entity" || OWN_POOL.test(id)));

const labelOf = (definition: SystemDefinition, id: string): string =>
  definition.keywords.find((keyword) => keyword.id === id)?.label ?? id;

const canType = (definition: SystemDefinition, label: string): boolean =>
  definition.cardFields.some((field) => field.id === "keywords" && (field.kind === "text" || field.kind === "list")) &&
  label === label.trim() &&
  [...label].length <= LONGEST_WORD;

function collect(predicate: Predicate, same: boolean, definition: SystemDefinition, slots: Map<string, Slot>): void {
  const slot = (who: Who, kind: Slot["kind"], id: string, key = id): Slot => {
    const at = [same ? "owner" : who, kind, key].join("\n");
    const found = slots.get(at) ?? { who: same ? "owner" : who, kind, id, cuts: new Set<number>() };
    slots.set(at, found);
    return found;
  };
  if ("all" in predicate) for (const p of predicate.all) collect(p as Predicate, same, definition, slots);
  else if ("any" in predicate) for (const p of predicate.any) collect(p as Predicate, same, definition, slots);
  else if ("not" in predicate) collect(predicate.not as Predicate, same, definition, slots);
  else if ("keyword" in predicate) {
    const label = labelOf(definition, predicate.keyword.has);
    slot(predicate.keyword.subject, "keyword", label, label.toLowerCase());
  } else {
    const [kind, bounds] = "pool" in predicate ? (["pool", predicate.pool] as const) : (["attribute", predicate.attribute] as const);
    const { cuts } = slot(bounds.subject ?? "owner", kind, bounds.id);
    if (bounds.atLeast !== undefined) cuts.add(bounds.atLeast);
    if (bounds.atMost !== undefined) cuts.add(bounds.atMost);
  }
}

/** One value from every stretch of values that no bound of the rules tells apart. */
function choices({ kind, id, cuts }: Slot, definition: SystemDefinition): Value[] {
  if (kind === "keyword") return canType(definition, id) ? [false, true] : [false];
  const numbers = [0, HIGHEST, ...[...cuts].flatMap((cut) => [cut - 1, cut, cut + 1])].filter(
    (value) => Number.isInteger(value) && value >= 0 && value <= HIGHEST,
  );
  if (kind === "pool") return canHold(definition, id) ? [undefined, ...new Set(numbers)] : [undefined];
  if (!definition.attributes.some((attribute) => attribute.id === id)) return [undefined];
  const given = definition.entities.flatMap((entity) =>
    entity.preset && entity.attributes && Object.hasOwn(entity.attributes, id) ? [entity.attributes[id]] : [],
  );
  return [undefined, ...new Set([...numbers, ...given])];
}

function sheetOf(who: Who, slots: readonly Slot[], values: readonly Value[]): RuleSheet {
  const sheet = { attributes: {} as Record<string, number>, pools: {} as Record<string, number>, keywords: [] as string[] };
  slots.forEach((slot, index) => {
    const value = values[index];
    if (slot.who !== who || value === undefined || value === false) return;
    if (value === true) sheet.keywords.push(slot.id);
    else if (slot.kind === "pool") sheet.pools[slot.id] = value;
    else sheet.attributes[slot.id] = value;
  });
  return sheet;
}

/** Whether some sheets make every condition hold at once. */
function satisfiable(definition: SystemDefinition, conditions: Predicate[], same: boolean, event: Trigger["event"]): boolean {
  const found = new Map<string, Slot>();
  for (const condition of conditions) collect(condition, same, definition, found);
  const slots = [...found.values()];
  const options = slots.map((slot) => choices(slot, definition));
  const labels = Object.fromEntries(definition.keywords.map((keyword) => [keyword.id, keyword.label]));
  const [first] = conditions;
  const rule: Trigger = {
    event,
    scope: { kind: "party" },
    condition: first === undefined ? null : { all: [first, ...conditions.slice(1)] },
    type: "informational",
    text: "-",
  };
  const values: Value[] = [];
  const search = (index: number): boolean => {
    if (index < slots.length) {
      return (options[index] ?? []).some((value) => {
        values[index] = value;
        return search(index + 1);
      });
    }
    const owner = sheetOf("owner", slots, values);
    const actor = same ? owner : sheetOf("actor", slots, values);
    return evaluateRule(rule, { happening: event, owner, actor, labels }).value;
  };
  return search(0);
}

/** The ways an event can come about: who acts, and what that takes of the one who acts. */
function settings(definition: SystemDefinition, event: Trigger["event"], selfOnly: boolean): { same: boolean; given: Predicate[] }[] {
  const sames = selfOnly ? [true] : [true, false];
  if ("test" in event) {
    return definition.testCategories.some((test) => test.id === event.test) ? sames.map((same) => ({ same, given: [] })) : [];
  }
  const id = event.threshold;
  if (!canHold(definition, id)) return [];
  const thresholds = definition.pools.find((pool) => pool.id === id)?.thresholds ?? [];
  const aboves = [...new Set(thresholds.map(({ above }) => above))].filter((above) => above < HIGHEST);
  return aboves.flatMap((above) =>
    sames.map((same) => ({ same, given: [{ pool: { subject: "actor" as const, id, atMost: above } }] })),
  );
}

/** Whether one happening can raise all these rules of one event for one owner, with more holding besides. */
function fire(definition: SystemDefinition, rules: Trigger[], more: Predicate[] = []): boolean {
  const [first] = rules;
  if (!first) return false;
  const conditions = [...rules.flatMap(({ condition }) => (condition === null ? [] : [condition])), ...more];
  return settings(definition, first.event, rules.some(({ scope }) => scope.kind === "self")).some(({ same, given }) =>
    satisfiable(definition, [...conditions, ...given], same, first.event),
  );
}

const sameEvent = (one: Trigger["event"], other: Trigger["event"]): boolean =>
  "test" in one
    ? "test" in other && one.test === other.test && one.on === other.on
    : "threshold" in other && one.threshold === other.threshold;

/** Decides each finding for the rules of a sound definition. */
export function checkDefinition(definition: SystemDefinition): Finding[] {
  const rules = definition.abilities.flatMap((ability) =>
    ability.triggers.map((trigger, index) => ({ ability: ability.id, index, trigger })),
  );
  const findings: Finding[] = [];
  for (const { trigger, ...place } of rules) {
    if (!fire(definition, [trigger])) findings.push({ code: "never-fires", ...place });
    const { cost } = trigger;
    if (cost && !fire(definition, [trigger], [{ pool: { subject: "owner", id: cost.pool, atLeast: cost.amount } }])) {
      findings.push({ code: "unpayable", ...place });
    }
  }
  rules.forEach(({ trigger, ...place }, at) => {
    for (const { trigger: later, ...other } of rules.slice(at + 1)) {
      const pool = trigger.cost?.pool;
      if (pool === undefined || pool !== later.cost?.pool || !sameEvent(trigger.event, later.event)) continue;
      if (fire(definition, [trigger, later])) findings.push({ code: "double-spend", ...place, other, pool });
    }
  });
  return findings;
}
