import { type BackgroundSection, type CharacterGoal, originOf, type SystemDefinition } from "@hireling/shared";
import type { CharacterState } from "./state.js";

type GoalKind = NonNullable<SystemDefinition["goal"]>;

export const sameWords = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The blocks whose options are goals. */
export const goalBlocks = (sections: BackgroundSection[], goal: GoalKind): BackgroundSection[] =>
  sections.filter((section) => section.choices && sameWords(section.heading, goal.block));

/** What must not change about them by writing the sheet: their number, names, options and ticks. */
export const lockedPart = (sections: BackgroundSection[], goal: GoalKind): string =>
  JSON.stringify(
    goalBlocks(sections, goal).map(({ heading, choices }) => [heading, choices?.map(({ text, kept }) => [text, kept])]),
  );

/** A tick a pre-made came with is its goal until it has been achieved. */
export function currentGoal(character: CharacterState, goal: GoalKind): CharacterGoal | undefined {
  if (character.goal) return character.goal;
  if (originOf(character.data) !== "imported") return undefined;
  const ticked = goalBlocks(character.data.background, goal)
    .flatMap((section) => section.choices ?? [])
    .find((choice) => choice.kept && !character.achieved?.includes(choice.text));
  return ticked && { text: ticked.text, source: "sheet" };
}

export const hiddenFromGm = ({ data }: CharacterState, goal: GoalKind): boolean =>
  data.background.some((section) => section.gmHidden && sameWords(section.heading, goal.block));

/** The words of the table for this character's card value and this number. */
export function rolled({ data }: CharacterState, definition: SystemDefinition, goal: GoalKind, roll: number): string | undefined {
  const held = [data.fields[goal.field] ?? []].flat();
  const table = definition.goalTables?.find(({ value }) => held.some((word) => sameWords(word, value)));
  return table?.rows.find((row) => row.roll === roll)?.text;
}
