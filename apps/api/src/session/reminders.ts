import type { Predicate, SystemDefinition, Trigger } from "@hireling/shared";
import { type CharacterState, own, type Reminder, type SessionState, settingKey } from "./state.js";

/** What happened that abilities may react to. */
export type Happening =
  | { test: string; on: "declared" | "passed" | "failed"; actor: string }
  | { threshold: string; actor: string };

/** A character's own rule, else the table's, else the definition's. */
export const triggersOf = (
  state: SessionState,
  definition: SystemDefinition,
  character: string,
  ability: string,
): Trigger[] =>
  own(state.ownTriggers, settingKey(character, ability)) ??
  own(state.triggers, ability) ??
  definition.abilities.find((a) => a.id === ability)?.triggers ??
  [];

/** Whether a rule that applies beyond its owner depends on values another character may keep hidden. */
export function readsOthers({ event, scope, condition }: Trigger): boolean {
  if (scope.kind === "self") return false;
  const reads = (p: unknown): boolean => {
    const predicate = p as Predicate;
    if ("all" in predicate) return predicate.all.some(reads);
    if ("any" in predicate) return predicate.any.some(reads);
    if ("not" in predicate) return reads(predicate.not);
    if ("pool" in predicate) return predicate.pool.subject === "actor";
    if ("attribute" in predicate) return predicate.attribute.subject === "actor";
    return false;
  };
  return "threshold" in event || (condition !== null && reads(condition));
}

/** What the current scene's zones say about two characters. Without both of them placed, the table is asked. */
function nearness(state: SessionState, one: string, other: string): "near" | "ask" | "far" {
  const scene = state.scene === null ? undefined : own(state.scenes, state.scene);
  const from = scene && own(scene.places, one);
  const to = scene && own(scene.places, other);
  if (!scene || !from || !to) return "ask";
  if (from === to) return "near";
  return own(scene.zones, from)?.next.includes(to) ? "ask" : "far";
}

/**
 * The reminders a happening raises. Each belongs to the character whose ability it is: that player
 * is told, also when someone else is acting. Nothing is ever applied here.
 */
export function remindersFor(
  happening: Happening,
  state: SessionState,
  definition: SystemDefinition,
  newId: () => string,
): Reminder[] {
  const actor = own(state.characters, happening.actor);
  if (!actor) return [];

  return Object.entries(state.characters).flatMap(([ownerId, owner]) =>
    owner.data.abilities.flatMap((ability) => {
      const setting = own(state.reminderSettings, settingKey(ownerId, ability.id));
      if (setting === "off") return [];
      const chosen = own(state.selfAdded, settingKey(ownerId, ability.id)) === true;
      const near = ownerId === happening.actor ? "near" : nearness(state, ownerId, happening.actor);
      return triggersOf(state, definition, ownerId, ability.id)
        // Choosing an ability for oneself must not become a way to read another sheet.
        .filter((trigger) => !(chosen && ownerId !== happening.actor && readsOthers(trigger)))
        .filter((trigger) => reacts(trigger, happening, ownerId) && holds(trigger.condition, owner, actor, definition))
        .filter((trigger) => trigger.scope.kind !== "ally-aura" || near !== "far")
        .map((trigger): Reminder => ({
          id: newId(),
          owner: ownerId,
          ability: ability.label,
          actor: happening.actor,
          type: trigger.type,
          text: trigger.text,
          // An aura asks about the distance, unless it is oneself or the zones already say.
          ...(trigger.scope.kind === "ally-aura" && near === "ask"
            ? { range: { distance: trigger.scope.range, unit: trigger.scope.unit } }
            : {}),
          ...(trigger.cost ? { cost: trigger.cost } : {}),
          ...(setting === "quiet" ? { quiet: true } : {}),
        }));
    }),
  );
}

function reacts(trigger: Trigger, happening: Happening, owner: string): boolean {
  const { event, scope } = trigger;
  if (scope.kind === "self" && owner !== happening.actor) return false;
  if ("threshold" in happening) return "threshold" in event && event.threshold === happening.threshold;
  return "test" in event && event.test === happening.test && event.on === happening.on;
}

function holds(
  predicate: Predicate | null,
  owner: CharacterState,
  actor: CharacterState,
  definition: SystemDefinition,
): boolean {
  if (predicate === null) return true;
  const test = (p: unknown) => holds(p as Predicate, owner, actor, definition);
  if ("all" in predicate) return predicate.all.every(test);
  if ("any" in predicate) return predicate.any.some(test);
  if ("not" in predicate) return !test(predicate.not);

  if ("keyword" in predicate) {
    const { subject, has } = predicate.keyword;
    const label = definition.keywords.find((k) => k.id === has)?.label ?? has;
    const listed = (subject === "owner" ? owner : actor).data.fields["keywords"];
    const words = Array.isArray(listed) ? listed : (listed?.split(",") ?? []);
    return words.some((word) => word.trim().toLowerCase() === label.toLowerCase());
  }

  const bounds = "pool" in predicate ? predicate.pool : predicate.attribute;
  const data = (bounds.subject === "actor" ? actor : owner).data;
  const value = "pool" in predicate ? own(data.pools, bounds.id)?.value : own(data.attributes, bounds.id);
  if (value === undefined) return false;
  return (bounds.atLeast === undefined || value >= bounds.atLeast) && (bounds.atMost === undefined || value <= bounds.atMost);
}

/** Pools whose threshold a change just crossed upwards. */
export function crossed(definition: SystemDefinition, pool: string, before: number, after: number): boolean {
  const thresholds = definition.pools.find((p) => p.id === pool)?.thresholds ?? [];
  return thresholds.some(({ above }) => before <= above && after > above);
}
