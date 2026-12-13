import { Ajv } from "ajv";
import { type Predicate, SystemDefinition } from "./definition.js";

const validateShape = new Ajv({ allErrors: true, strict: false }).compile(SystemDefinition);

export type ValidationResult =
  | { ok: true; definition: SystemDefinition }
  | { ok: false; errors: string[] };

/** Checks the shape of a definition and that every reference in it points at something. */
export function validateDefinition(input: unknown): ValidationResult {
  if (!validateShape(input)) {
    const errors = (validateShape.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message ?? "is invalid"}`);
    return { ok: false, errors };
  }
  const definition = input as SystemDefinition;
  const errors = [...duplicateIds(definition), ...danglingReferences(definition)];
  return errors.length > 0 ? { ok: false, errors } : { ok: true, definition };
}

const LISTS = [
  "attributes",
  "skills",
  "pools",
  "conditions",
  "testCategories",
  "keywords",
  "abilities",
  "items",
  "entityTypes",
  "entities",
  "cardFields",
  "ruleEntries",
] as const;

function duplicateIds(definition: SystemDefinition): string[] {
  return LISTS.flatMap((list) => {
    const seen = new Set<string>();
    return definition[list].flatMap(({ id }) => {
      if (!seen.has(id)) {
        seen.add(id);
        return [];
      }
      return [`${list}: duplicate id "${id}"`];
    });
  });
}

function danglingReferences(definition: SystemDefinition): string[] {
  const ids = Object.fromEntries(
    LISTS.map((list) => [list, new Set(definition[list].map(({ id }) => id))]),
  ) as Record<(typeof LISTS)[number], Set<string>>;
  const errors: string[] = [];
  const need = (list: (typeof LISTS)[number], id: string | undefined, where: string): void => {
    if (id !== undefined && !ids[list].has(id)) errors.push(`${where}: unknown ${list} id "${id}"`);
  };

  for (const skill of definition.skills) need("attributes", skill.attribute, `skill ${skill.id}`);

  for (const pool of definition.pools) {
    for (const threshold of pool.thresholds ?? []) need("ruleEntries", threshold.ruleEntry, `pool ${pool.id}`);
    if (pool.max === undefined && pool.maxFrom === undefined) errors.push(`pool ${pool.id}: no maximum`);
  }

  for (const condition of definition.conditions) {
    need("ruleEntries", condition.ruleEntry, `condition ${condition.id}`);
    for (const { target } of condition.modifiers ?? []) {
      if (!ids.attributes.has(target) && !ids.skills.has(target) && !ids.testCategories.has(target)) {
        errors.push(`condition ${condition.id}: unknown modifier target "${target}"`);
      }
    }
  }

  for (const test of definition.testCategories) need("attributes", test.attribute, `test ${test.id}`);

  for (const ability of definition.abilities) {
    const where = `ability ${ability.id}`;
    for (const trigger of ability.triggers) {
      if ("test" in trigger.event) {
        need("testCategories", trigger.event.test, where);
        const { on } = trigger.event;
        const test = definition.testCategories.find(({ id }) => id === (trigger.event as { test: string }).test);
        if (on !== "declared" && test && !test.outcomes.includes(on)) {
          errors.push(`${where}: test "${test.id}" has no outcome "${on}"`);
        }
      } else {
        need("pools", trigger.event.threshold, where);
      }
      need("pools", trigger.cost?.pool, where);
      if (trigger.cost && trigger.type !== "cta") errors.push(`${where}: only a cta trigger can have a cost`);
      if (trigger.condition) checkPredicate(trigger.condition, where, need);
    }
  }

  for (const item of definition.items) for (const trait of item.traits) need("keywords", trait, `item ${item.id}`);

  for (const type of definition.entityTypes) {
    for (const id of type.attributes) need("attributes", id, `entity type ${type.id}`);
    for (const id of type.pools) need("pools", id, `entity type ${type.id}`);
  }

  for (const entity of definition.entities) {
    const where = `entity ${entity.id}`;
    need("entityTypes", entity.type, where);
    for (const id of Object.keys(entity.attributes ?? {})) need("attributes", id, where);
    for (const id of Object.keys(entity.pools ?? {})) need("pools", id, where);
    for (const id of entity.keywords) need("keywords", id, where);
  }

  for (const entry of definition.ruleEntries) {
    for (const edge of entry.edges) {
      const known = ids.ruleEntries.has(edge.to) || ids.testCategories.has(edge.to) || ids.conditions.has(edge.to);
      if (!known) errors.push(`rule ${entry.id}: unknown edge target "${edge.to}"`);
    }
  }

  return errors;
}

function checkPredicate(
  predicate: Predicate,
  where: string,
  need: (list: "keywords" | "pools" | "attributes", id: string, where: string) => void,
): void {
  if ("all" in predicate) for (const p of predicate.all) checkPredicate(p as Predicate, where, need);
  else if ("any" in predicate) for (const p of predicate.any) checkPredicate(p as Predicate, where, need);
  else if ("not" in predicate) checkPredicate(predicate.not as Predicate, where, need);
  else if ("keyword" in predicate) need("keywords", predicate.keyword.has, where);
  else if ("pool" in predicate) need("pools", predicate.pool.id, where);
  else need("attributes", predicate.attribute.id, where);
}
