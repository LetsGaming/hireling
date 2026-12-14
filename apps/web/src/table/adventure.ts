import type { Command, PublicDefinition, SessionView } from "@hireling/shared";

/** The shape `GET /api/table/adventure` answers with. The GM's alone. */
export interface AdventureScene {
  title: string;
  page: number;
  text: string;
  npcs: { name: string; count?: number; pools?: Record<string, number> }[];
  /** Named as the book names them, by id or label. */
  tests: { category: string; skill?: string; difficulty?: number }[];
  facts: { title: string; text: string }[];
}

export interface Adventure {
  scenes: AdventureScene[];
}

/** The longest scene note and fact the server takes. */
export const MAX_TEXT = 2000;
const MAX_NAME = 120;
const MAX_COUNT = 50;
const MAX_POOL = 999;
const MAX_EXTRA = 8;

/** Counted in code points, as the server counts. */
export const tooLong = (text: string): boolean => Array.from(text).length > MAX_TEXT;
const cut = (text: string, max: number): string => Array.from(text).slice(0, max).join("");

export const sceneName = ({ title, page }: AdventureScene): string => cut(title.trim(), MAX_NAME) || `Page ${page}`;
const notesOf = (scene: AdventureScene): string => cut(scene.text.trim(), MAX_TEXT);
export const factText = ({ title, text }: AdventureScene["facts"][number]): string =>
  [title.trim(), text.trim()].filter(Boolean).join(": ");

/** The scene at the table that was set up from this one. The notes survive a rename, so they come first. */
export function setUp(scene: AdventureScene, scenes: SessionView["scenes"]): SessionView["scenes"][number] | undefined {
  const notes = notesOf(scene);
  return scenes.find((s) => (notes ? s.notes === notes : !s.notes && s.name === sceneName(scene)));
}

/** Everything one tap sends. Threats stay unlisted and facts go to nobody. */
export function setupCommands(
  scene: AdventureScene,
  known: SessionView["facts"],
  definition: PublicDefinition | null,
): Command[] {
  const notes = notesOf(scene);
  const commands: Command[] = [{ type: "scene.add", name: sceneName(scene), ...(notes ? { notes } : {}) }];
  const entity = new Set(definition?.pools.filter((p) => p.scope === "entity").map((p) => p.id));
  for (const npc of scene.npcs) {
    const label = cut(npc.name.trim(), MAX_NAME);
    if (!label) continue;
    const [pool, ...extra] = Object.entries(npc.pools ?? {})
      .filter(([id, max]) => entity.has(id) && max >= 1)
      .map(([id, max]) => ({ id, max: Math.min(MAX_POOL, Math.floor(max)) }));
    commands.push({
      type: "npc.add",
      label,
      count: Math.max(1, Math.min(MAX_COUNT, Math.floor(npc.count ?? 1))),
      listed: false,
      ...(pool ? { pool } : {}),
      ...(extra.length ? { extra: extra.slice(0, MAX_EXTRA) } : {}),
    });
  }
  // Facts outlive a removed scene, so one already prepared is not written twice.
  const written = new Set(known.map((f) => f.text));
  for (const fact of scene.facts) {
    const text = cut(factText(fact), MAX_TEXT);
    if (!text || written.has(text)) continue;
    written.add(text);
    commands.push({ type: "fact.add", text, to: [] });
  }
  return commands;
}

/** The ids a test is declared with, or null when the rulebook does not have what the book names. */
export function testIds(
  definition: PublicDefinition | null,
  { category, skill }: AdventureScene["tests"][number],
): { test: string; skill?: string } | null {
  const find = <T extends { id: string; label: string }>(list: T[] | undefined, name: string) =>
    list?.find((e) => e.id === name) ?? list?.find((e) => e.label.toLowerCase() === name.trim().toLowerCase());
  const test = find(definition?.testCategories, category)?.id;
  if (!test) return null;
  if (skill === undefined) return { test };
  const used = find(definition?.skills, skill)?.id;
  return used ? { test, skill: used } : null;
}
