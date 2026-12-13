import type { Predicate, SystemDefinition, Trigger } from "@hireling/shared";
import { type CharacterState, own, type Reminder, type SessionState, settingKey } from "./state.js";

/** What happened that abilities may react to. */
export type Happening =
  | { test: string; on: "declared" | "passed" | "failed"; actor: string }
  | { threshold: string; actor: string };

/** A trigger written at the table replaces the definition's for that ability. */
export const triggersOf = (state: SessionState, definition: SystemDefinition, ability: string): Trigger[] =>
  own(state.triggers, ability) ?? definition.abilities.find((a) => a.id === ability)?.triggers ?? [];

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
      return triggersOf(state, definition, ability.id)
        .filter((trigger) => reacts(trigger, happening, ownerId) && holds(trigger.condition, owner, actor, definition))
        .map((trigger): Reminder => ({
          id: newId(),
          owner: ownerId,
          ability: ability.label,
          actor: happening.actor,
          type: trigger.type,
          text: trigger.text,
          // An aura asks about the distance, which only the table knows. Never about oneself.
          ...(trigger.scope.kind === "ally-aura" && ownerId !== happening.actor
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
