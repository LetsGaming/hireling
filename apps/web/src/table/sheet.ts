import type { CharacterView, ConditionInstance, PublicDefinition, ShareAudience, SessionView, Lobby, PoolValue } from "@hireling/shared";
import type { PoolListItem } from "../components/types";
import { poolShade } from "./pools";
import { rulePath } from "./rules";

type Pool = PublicDefinition["pools"][number];

const SCOPE_LABEL: Partial<Record<Pool["scope"], string>> = { party: "party", gm: "GM only" };

export const signed = (value: number): string => (value < 0 ? `−${-value}` : `+${value}`);

/** The rows of the pools a viewer holds, in the order the system lists them. */
export function poolItems(
  definition: PublicDefinition,
  pools: Record<string, PoolValue>,
  {
    scopes,
    locked = false,
    changed = [],
    owner = "",
    level,
  }: { scopes: Pool["scope"][]; locked?: boolean; changed?: string[]; owner?: string; level?: number },
): PoolListItem[] {
  // A sheet's own pools are not in the definition; they follow the ones that are.
  const named: Pool[] = scopes.includes("entity")
    ? Object.entries(pools).flatMap(([id, { label }]) =>
        label === undefined
          ? []
          : [{ id, label, scope: "entity", role: "own", valueWord: "held", min: 0, maxFrom: "sheet", reset: "none" }],
      )
    : [];
  const listed = [...definition.pools, ...named];
  return listed.flatMap((pool) => {
    const held = Object.hasOwn(pools, pool.id) && scopes.includes(pool.scope) ? pools[pool.id] : undefined;
    if (!held) return [];
    const over = pool.thresholds?.filter((t) => held.value > t.above).at(-1);
    const note =
      pool.role === "harm" && held.value >= held.max
        ? "Full. Hurt is at its limit."
        : over
          ? `${over.label}. Above ${over.above}.`
          : undefined;
    return [
      {
        id: pool.id,
        label: pool.label,
        value: held.value,
        max: held.unbounded ? undefined : held.max,
        role: pool.role,
        mark: pool.mark,
        shade: poolShade(listed, pool.id),
        href: pool.ruleEntry === undefined ? undefined : rulePath(pool.ruleEntry),
        valueWord: pool.valueWord,
        scopeLabel: SCOPE_LABEL[pool.scope],
        thresholds: pool.thresholds,
        note,
        changed: changed.includes(`${owner}:${pool.id}`),
        locked,
        level,
      },
    ];
  });
}

/** The pool, its new value and what the value counts. */
export const poolDone = (row: PoolListItem, next: number): string =>
  `${row.label} now ${next} of ${row.max ?? next} ${row.valueWord}`;

/** The name of a condition and what it does, in the system's words. */
export function conditionName(definition: PublicDefinition | null, held: ConditionInstance): string {
  if (held.text) return held.text;
  const condition = definition?.conditions.find((c) => c.id === held.condition);
  if (!condition) return "Condition";
  const effects = (condition.modifiers ?? []).map((m) => {
    const target = [...(definition?.attributes ?? []), ...skillsOf(definition)].find((a) => a.id === m.target)?.label;
    return target ? `${signed(m.value)} ${target}` : "";
  });
  return [condition.label, ...effects.filter(Boolean)].join(" ");
}

export interface Person {
  seat: string;
  name: string;
  gm?: true;
}

/** The other people at the table who can be named as readers, by their character. */
export function people(view: SessionView | null): Person[] {
  return (view?.characters ?? []).flatMap((c) => (c.seat && c.seat !== view?.me.seat ? [{ seat: c.seat, name: c.name }] : []));
}

/** Who a note can be addressed to: the others, and the GM while somebody runs the game. */
export function noteReaders(view: SessionView | null): Person[] {
  const gm = view?.gmSeat;
  return [...(gm !== undefined && gm !== view?.me.seat ? [{ seat: gm, name: "GM", gm: true as const }] : []), ...people(view)];
}

export function audienceName(audience: ShareAudience, names: Person[]): string {
  if (audience === "owner") return "Only you";
  if (audience === "party") return "Party";
  return audience.map((seat) => names.find((p) => p.seat === seat)?.name ?? "GM").join(", ");
}

/** Only a picture this instance serves; anything else would be fetched from elsewhere. */
export const ownPicture = (url: string | undefined): string | undefined =>
  url && /^(\/(?!\/)|data:image\/)/.test(url) ? url : undefined;

export const skillsOf = (definition: PublicDefinition | null): PublicDefinition["skills"] => definition?.skills ?? [];

export const playerName = (lobby: Lobby | null, character: string): string | null =>
  lobby?.characters.find((c) => c.id === character)?.heldBy ?? null;

/** The short text shown under a character's name: the first text field of the card. */
export function tagline(definition: PublicDefinition | null, character: Pick<CharacterView, "fields">): string {
  const field = definition?.cardFields.find((f) => f.kind === "text" && character.fields[f.id]);
  return field ? [character.fields[field.id]].flat().join(", ") : "";
}

export const SECTION_LABELS: Record<string, string> = {
  intro: "Introduction",
  attributes: "Attributes",
  abilities: "Abilities",
  items: "Items",
  background: "Background",
};

export function sectionLabel(
  definition: PublicDefinition | null,
  section: string,
  pools: Record<string, PoolValue> = {},
): string {
  // Skill totals are shared together with the attributes, so the name says both.
  if (section === "attributes" && skillsOf(definition).length) return "Attributes and skills";
  if (!section.startsWith("pool:")) return SECTION_LABELS[section] ?? section;
  const id = section.slice(5);
  return definition?.pools.find((pool) => pool.id === id)?.label ?? pools[id]?.label ?? id;
}

/** The blocks of a sheet that have options to pick from, with their place among all blocks. */
export const choiceBlocks = (character: CharacterView | undefined) =>
  (character?.background ?? []).flatMap((part, index) => (part.choices ? [{ part, index, choices: part.choices }] : []));

export const sameWords = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

export const isGoalBlock = (definition: PublicDefinition | null, part: { heading: string }): boolean =>
  Boolean(definition?.goal) && sameWords(part.heading, definition?.goal?.block ?? "");

/** A pre-made's options that are its goals: picked once, by a command of their own. */
export const picksGoal = (
  definition: PublicDefinition | null,
  character: CharacterView | undefined,
  part: { heading: string; choices?: unknown },
): boolean => character?.origin === "imported" && Boolean(part.choices) && isGoalBlock(definition, part);

/** Whether a pre-made may pick a goal now: it holds none, or may pick again, and an option is left. */
export const goalToPick = (definition: PublicDefinition | null, character: CharacterView | undefined): boolean =>
  (!character?.goal || Boolean(character.goalAllowed)) &&
  choiceBlocks(character).some(
    ({ part, choices }) =>
      picksGoal(definition, character, part) && choices.some((c) => !character?.goalsAchieved?.includes(c.text)),
  );

/** How many of them still wait for a pick. */
export const openChoices = (definition: PublicDefinition | null, character: CharacterView | undefined): number =>
  choiceBlocks(character).filter(({ part, choices }) =>
    picksGoal(definition, character, part)
      ? goalToPick(definition, character)
      : choices.filter((c) => c.kept).length < (part.choose ?? 0),
  ).length;

/** The text of a block with options is what is kept of them, which the server works out. */
export const withoutOptionText = <T extends { text: string; choices?: unknown }>(sections: T[]): T[] =>
  sections.map((section) => (section.choices ? { ...section, text: "" } : section));

/** A note of digits alone says how many there are. */
export const itemNote = (note: string | undefined): string | undefined => (note && /^\d+$/.test(note) ? `x${note}` : note);
