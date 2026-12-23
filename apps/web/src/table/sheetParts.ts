import { type CharacterView, derivedValues, type PublicDefinition } from "@hireling/shared";
import { entryOf } from "./rules";

export interface Score {
  id: string;
  label: string;
  value: number;
  rule?: string | undefined;
  /** Said under the name. */
  note?: string | undefined;
}

type Definition = PublicDefinition | null | undefined;

const own = (character: CharacterView, kind: "attribute" | "skill"): Score[] =>
  (character.own ?? []).filter((e) => e.kind === kind).map(({ id, label, value }) => ({ id, label, value }));

export const attributeScores = (definition: Definition, character: CharacterView): Score[] => [
  ...(definition?.attributes ?? []).flatMap(({ id, label, ruleEntry }) => {
    const value = character.attributes?.[id];
    return value === undefined ? [] : [{ id, label, value, rule: ruleEntry }];
  }),
  ...own(character, "attribute"),
];

/** A viewer who may not see the numbers has nothing to calculate these from either. */
export const valueScores = (definition: Definition, character: CharacterView): Score[] =>
  (character.attributes ? derivedValues(definition?.derived ?? [], character) : []).flatMap(
    ({ id, label, ruleEntry, value, stored }) =>
      value === undefined
        ? []
        : [{ id, label, value, rule: ruleEntry, note: stored === undefined ? "Calculated" : undefined }],
  );

export const skillScores = (definition: Definition, character: CharacterView): Score[] => [
  ...(definition?.skills ?? []).flatMap(({ id, label, ruleEntry }) => {
    const value = character.skills?.[id];
    return value === undefined ? [] : [{ id, label, value, rule: ruleEntry }];
  }),
  ...own(character, "skill"),
];

export interface Gear {
  key: string;
  label: string;
  note?: string | undefined;
  rule?: string | undefined;
  stats: Record<string, string>;
  traits: string[];
  /** A weapon's dice, where the book says which skill it uses and the sheet has that skill. */
  dice?: number | undefined;
  weapon: boolean;
}

/** The book's entry for an item: by its id, or by its name where it was typed in. */
export function gearOf(definition: Definition, character: CharacterView): Gear[] {
  const known = definition?.items ?? [];
  return (character.items ?? []).map((item, index) => {
    const entry =
      known.find((k) => k.id === item.id) ?? known.find((k) => k.label.toLowerCase() === item.label.trim().toLowerCase());
    const dice = entry?.skill === undefined ? undefined : character.skills?.[entry.skill];
    return {
      key: `${index} ${item.label}`,
      label: item.label,
      note: item.note,
      rule: entryOf(known, entry?.id),
      stats: entry?.stats ?? {},
      traits: entry?.traits ?? [],
      ...(dice !== undefined ? { dice } : {}),
      weapon: Boolean(entry?.kind?.startsWith("weapon")),
    };
  });
}

/** The columns of the weapons, in the order the book's tables name them. */
export const statColumns = (weapons: Gear[]): string[] => [...new Set(weapons.flatMap((w) => Object.keys(w.stats)))];
