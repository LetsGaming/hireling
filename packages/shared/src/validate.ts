import { Ajv } from "ajv";
import { type Predicate, SystemDefinition } from "./definition.js";

const validateShape = new Ajv({ allErrors: true, strict: false }).compile(SystemDefinition);

export type ListName = (typeof LISTS)[number];

/** One thing wrong with a definition, in parts, so that an interface can say it in its own words. */
export type Issue =
  | { code: "shape"; path: string; message: string }
  /** `list` is "goal" for the one goal kind, which is no list. */
  | ({ list: ListName | "goal"; id: string } & (
      | { code: "duplicate-id" }
      | { code: "no-maximum" }
      | { code: "cost-without-action" }
      | { code: "gm-pool"; targetId: string }
      | { code: "duplicate-roll" | "roll-above-die"; roll: number }
      | { code: "duplicate-value"; targetId: string }
      | { code: "missing-outcome"; targetId: string; outcome: string }
      | { code: "unknown-reference"; targetLists: ListName[]; targetId: string }
    ));

export type ValidationResult =
  | { ok: true; definition: SystemDefinition }
  | { ok: false; errors: string[]; issues: Issue[] };

/** Checks the shape of a definition and that every reference in it points at something. */
export function validateDefinition(input: unknown): ValidationResult {
  if (!validateShape(input)) {
    return failed(
      (validateShape.errors ?? []).map((e) => ({
        code: "shape",
        path: e.instancePath,
        message: e.message ?? "is invalid",
      })),
    );
  }
  const definition = input as SystemDefinition;
  const issues = [...duplicateIds(definition), ...danglingReferences(definition), ...goalFaults(definition)];
  return issues.length > 0 ? failed(issues) : { ok: true, definition };
}

const failed = (issues: Issue[]): ValidationResult => ({ ok: false, errors: issues.map(sentence), issues });

const NOUNS: Record<ListName | "goal", string> = {
  attributes: "attribute",
  skills: "skill",
  pools: "pool",
  conditions: "condition",
  testCategories: "test",
  keywords: "keyword",
  abilities: "ability",
  items: "item",
  entityTypes: "entity type",
  entities: "entity",
  cardFields: "card field",
  ruleEntries: "rule",
  derived: "derived value",
  goalTables: "goal table",
  goal: "goal",
};

function sentence(issue: Issue): string {
  if (issue.code === "shape") return `${issue.path || "/"} ${issue.message}`;
  if (issue.code === "duplicate-id") return `${issue.list}: duplicate id "${issue.id}"`;
  const where = issue.list === "goal" ? NOUNS.goal : `${NOUNS[issue.list]} ${issue.id}`;
  switch (issue.code) {
    case "no-maximum":
      return `${where}: no maximum`;
    case "cost-without-action":
      return `${where}: only a cta trigger can have a cost`;
    case "gm-pool":
      return `${where}: pool "${issue.targetId}" is the GM's`;
    case "duplicate-roll":
      return `${where}: number ${issue.roll} twice`;
    case "roll-above-die":
      return `${where}: number ${issue.roll} is above the die`;
    case "duplicate-value":
      return `${where}: same card value as "${issue.targetId}"`;
    case "missing-outcome":
      return `${where}: test "${issue.targetId}" has no outcome "${issue.outcome}"`;
    case "unknown-reference": {
      const [first] = issue.targetLists;
      if (issue.targetLists.length === 1) return `${where}: unknown ${first} id "${issue.targetId}"`;
      return `${where}: unknown ${issue.list === "conditions" ? "modifier" : "edge"} target "${issue.targetId}"`;
    }
  }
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
  "derived",
  "goalTables",
] as const;

function duplicateIds(definition: SystemDefinition): Issue[] {
  return LISTS.flatMap((list) => {
    const seen = new Set<string>();
    return (definition[list] ?? []).flatMap(({ id }): Issue[] => {
      if (!seen.has(id)) {
        seen.add(id);
        return [];
      }
      return [{ code: "duplicate-id", list, id }];
    });
  });
}

type Need = (lists: ListName | ListName[], id: string | undefined) => void;

function danglingReferences(definition: SystemDefinition): Issue[] {
  const ids = Object.fromEntries(
    LISTS.map((list) => [list, new Set((definition[list] ?? []).map(({ id }) => id))]),
  ) as Record<ListName, Set<string>>;
  const issues: Issue[] = [];
  const from =
    (list: ListName | "goal", id: string): Need =>
    (lists, targetId) => {
      const targetLists = typeof lists === "string" ? [lists] : lists;
      if (targetId !== undefined && !targetLists.some((target) => ids[target].has(targetId))) {
        issues.push({ code: "unknown-reference", list, id, targetLists, targetId });
      }
    };

  for (const list of ["attributes", "skills", "pools", "testCategories", "keywords", "items", "abilities"] as const) {
    for (const { id, ruleEntry } of definition[list]) from(list, id)("ruleEntries", ruleEntry);
  }
  for (const entry of definition.ruleEntries) from("ruleEntries", entry.id)("ruleEntries", entry.parent);

  for (const skill of definition.skills) from("skills", skill.id)("attributes", skill.attribute);

  for (const pool of definition.pools) {
    for (const threshold of pool.thresholds ?? []) from("pools", pool.id)("ruleEntries", threshold.ruleEntry);
    if (pool.max === undefined && pool.maxFrom === undefined) {
      issues.push({ code: "no-maximum", list: "pools", id: pool.id });
    }
  }

  for (const condition of definition.conditions) {
    const need = from("conditions", condition.id);
    need("ruleEntries", condition.ruleEntry);
    for (const { target } of condition.modifiers ?? []) need(["attributes", "skills", "testCategories"], target);
  }

  for (const test of definition.testCategories) from("testCategories", test.id)("attributes", test.attribute);

  for (const ability of definition.abilities) {
    const need = from("abilities", ability.id);
    for (const trigger of ability.triggers) {
      if ("test" in trigger.event) {
        const { on, test: testId } = trigger.event;
        need("testCategories", testId);
        const test = definition.testCategories.find(({ id }) => id === testId);
        if (on !== "declared" && test && !test.outcomes.includes(on)) {
          issues.push({
            code: "missing-outcome",
            list: "abilities",
            id: ability.id,
            targetId: test.id,
            outcome: on,
          });
        }
      } else {
        need("pools", trigger.event.threshold);
      }
      need("pools", trigger.cost?.pool);
      if (trigger.cost && trigger.type !== "cta") {
        issues.push({ code: "cost-without-action", list: "abilities", id: ability.id });
      }
      if (trigger.condition) checkPredicate(trigger.condition, need);
    }
  }

  for (const item of definition.items) {
    for (const trait of item.traits) from("items", item.id)("keywords", trait);
    if (item.skill) from("items", item.id)("skills", item.skill);
  }

  for (const type of definition.entityTypes) {
    const need = from("entityTypes", type.id);
    for (const id of type.attributes) need("attributes", id);
    for (const id of type.pools) need("pools", id);
  }

  for (const entity of definition.entities) {
    const need = from("entities", entity.id);
    need("entityTypes", entity.type);
    for (const id of Object.keys(entity.attributes ?? {})) need("attributes", id);
    for (const id of Object.keys(entity.pools ?? {})) need("pools", id);
    for (const id of entity.keywords) need("keywords", id);
    for (const id of entity.abilities ?? []) need("abilities", id);
  }

  for (const entry of definition.ruleEntries) {
    const need = from("ruleEntries", entry.id);
    for (const edge of entry.edges) need(["ruleEntries", "testCategories", "conditions"], edge.to);
  }

  if (definition.goal) {
    const need = from("goal", "goal");
    need("pools", definition.goal.pool);
    need("cardFields", definition.goal.field);
  }

  for (const value of definition.derived ?? []) {
    const need = from("derived", value.id);
    need("pools", value.pool);
    need("ruleEntries", value.ruleEntry);
    for (const term of value.formula?.terms ?? []) {
      if ("attribute" in term) need("attributes", term.attribute);
      else if ("skill" in term) need("skills", term.skill);
      else need("cardFields", term.field);
    }
  }

  return issues;
}

function goalFaults({ goal, goalTables, pools }: SystemDefinition): Issue[] {
  const issues: Issue[] = [];
  // Players see what a goal pays, so it cannot pay into what only the GM knows.
  if (goal && pools.some((pool) => pool.id === goal.pool && pool.scope === "gm")) {
    issues.push({ code: "gm-pool", list: "goal", id: "goal", targetId: goal.pool });
  }
  const values = new Map<string, string>();
  for (const { id, value, rows } of goalTables ?? []) {
    const at = { list: "goalTables" as const, id };
    const word = value.trim().toLowerCase();
    const first = values.get(word);
    if (first !== undefined) issues.push({ ...at, code: "duplicate-value", targetId: first });
    else values.set(word, id);
    const rolls = new Set<number>();
    for (const { roll } of rows) {
      if (rolls.has(roll)) issues.push({ ...at, code: "duplicate-roll", roll });
      else if (goal && roll > goal.die) issues.push({ ...at, code: "roll-above-die", roll });
      rolls.add(roll);
    }
  }
  return issues;
}

function checkPredicate(predicate: Predicate, need: Need): void {
  if ("all" in predicate) for (const p of predicate.all) checkPredicate(p as Predicate, need);
  else if ("any" in predicate) for (const p of predicate.any) checkPredicate(p as Predicate, need);
  else if ("not" in predicate) checkPredicate(predicate.not as Predicate, need);
  else if ("keyword" in predicate) need("keywords", predicate.keyword.has);
  else if ("pool" in predicate) need("pools", predicate.pool.id);
  else need("attributes", predicate.attribute.id);
}
