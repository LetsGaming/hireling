import fixture from "../../../../fixtures/systems/d20-fragment.json";
import type { Choice, PoolListItem, PoolMark, PoolRole, RuledItem } from "../components/types";

const attributeLabel = (id: string) => fixture.attributes.find((attribute) => attribute.id === id)?.label;

/** A character's maximum comes from the sheet, so the gallery borrows one from the fixture or picks one. */
const sheetMax = (poolId: string) => {
  const sheetPools = fixture.entities[0]?.pools as Record<string, { max: number }> | undefined;
  return sheetPools?.[poolId]?.max ?? 4;
};

export const pools: PoolListItem[] = fixture.pools.map((pool) => {
  const max = pool.max ?? sheetMax(pool.id);
  return {
    id: pool.id,
    label: pool.label,
    role: pool.role as PoolRole,
    mark: pool.mark as PoolMark | undefined,
    valueWord: pool.valueWord,
    min: pool.min,
    max,
    value: Math.floor(max / 3),
    thresholds: pool.thresholds,
    scopeLabel: pool.scope === "entity" ? undefined : pool.scope,
    href: `#${pool.id}`,
  };
});

const [first, second, third] = pools as [PoolListItem, PoolListItem, PoolListItem];

export const poolStates: PoolListItem[] = [
  { ...first, id: "changed", label: `${first.label}, changed`, changed: true },
  { ...first, id: "cross", label: `${first.label}, second track`, mark: "cross", value: 12, note: "Past the threshold." },
  { ...first, id: "full", label: `${first.label}, at the limit`, value: first.max ?? 0 },
  { ...second, id: "empty", label: `${second.label}, empty`, value: 0, href: undefined },
  { ...third, id: "locked", label: `${third.label}, locked`, locked: true, valueWord: "held, needs a connection" },
  { ...third, id: "gm", label: `${third.label}, hidden`, role: "gm", scopeLabel: "GM only", max: 6 },
  { ...second, id: "open", label: `${second.label} with the longest name that any sheet will carry`, max: undefined },
];

const modifiers = (attribute: string) =>
  fixture.conditions.flatMap((condition) =>
    condition.modifiers
      .filter((modifier) => modifier.target === attribute)
      .map((modifier) => `${condition.label} ${modifier.value < 0 ? "−" : "+"}${Math.abs(modifier.value)}`),
  );

export const choices: Choice[] = fixture.testCategories.map((category) => ({
  id: category.id,
  label: category.label,
  hint: category.attribute
    ? [attributeLabel(category.attribute), ...modifiers(category.attribute)].join(", ")
    : "Choose a skill next",
}));

export const rules: RuledItem[] = [
  ...fixture.ruleEntries.map((entry, index) => ({
    id: entry.id,
    label: entry.title,
    hint: `Page ${entry.page}`,
    href: `#${entry.id}`,
    icon: index === 0 ? ("book" as const) : undefined,
  })),
  { id: "off", label: fixture.skills[0]?.label ?? "", off: true },
  { id: "static", label: fixture.keywords[0]?.label ?? "", hint: "Keyword" },
];

const triggers = fixture.abilities[0]?.triggers ?? [];

export const reminder = {
  title: fixture.abilities[0]?.label ?? "",
  text: triggers[0]?.text ?? "",
  position: `1 of ${triggers.length}`,
  answers: [
    { id: "yes", label: "In range" },
    { id: "no", label: "Not in range" },
  ],
};

export const sheet = {
  title: fixture.entityTypes[0]?.label ?? "",
  subtitle: fixture.system.name,
};
