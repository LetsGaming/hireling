import type { PublicDefinition, SessionView } from "@hireling/shared";

/** The shape `GET /api/table/adventure` answers with. The GM's alone. */
export interface AdventureScene {
  title: string;
  page: number;
  text: string;
  npcs: { name: string; count?: number; pools?: Record<string, number>; entry?: string }[];
  /** Named as the book names them, by id or label. */
  tests: { category: string; skill?: string; difficulty?: number }[];
  facts: { title: string; text: string }[];
  /** Setting entries the text of the scene names. */
  links?: { id: string; title: string }[];
}

export interface Adventure {
  scenes: AdventureScene[];
}

/** The server keeps no more of a fact or a scene's text than this. */
const MAX_TEXT = 4000;

/** Counted in code units, as the server cuts. */
export const tooLong = ({ title, text }: AdventureScene["facts"][number]): boolean =>
  [title.trim(), text.trim()].filter(Boolean).join(": ").length > MAX_TEXT;

export const sceneName = ({ title, page }: AdventureScene): string => title.trim() || `Page ${page}`;

/** The scene at the table that was set up from the adventure's scene at this place. */
export const setUp = (index: number, scenes: SessionView["scenes"]): SessionView["scenes"][number] | undefined =>
  scenes.find((s) => s.source === `adventure:${index}`);

/** A test of one score is declared as the general test of a single score, which names no score. */
const scoreTest = (definition: PublicDefinition | null, category: string): string | undefined => {
  const name = category.replace(/\s*\(.*?\)/g, "").replace(/\s+(tests?|checks?)$/i, "").trim().toLowerCase();
  const scores = definition?.attributes.flatMap((a) => [a.id, a.label, a.short ?? ""]) ?? [];
  if (!name || !scores.some((score) => score.toLowerCase() === name)) return undefined;
  return definition?.testCategories.find((t) => !t.attribute && !t.picksSkill && /^(attribute|ability)\b/i.test(t.label))
    ?.id;
};

/** The ids a test is declared with, or null when the rulebook does not have what the book names. */
export function testIds(
  definition: PublicDefinition | null,
  { category, skill }: AdventureScene["tests"][number],
): { test: string; skill?: string } | null {
  const find = <T extends { id: string; label: string }>(list: T[] | undefined, name: string) =>
    list?.find((e) => e.id === name) ?? list?.find((e) => e.label.toLowerCase() === name.trim().toLowerCase());
  const test = find(definition?.testCategories, category)?.id ?? scoreTest(definition, category);
  if (!test) return null;
  if (skill === undefined) return { test };
  const used = find(definition?.skills, skill)?.id;
  return used ? { test, skill: used } : null;
}
