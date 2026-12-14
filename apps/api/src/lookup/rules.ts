import type { SystemDefinition } from "@hireling/shared";

type RuleEntry = SystemDefinition["ruleEntries"][number];
export type EdgeType = RuleEntry["edges"][number]["type"];

export interface RuleHit {
  id: string;
  title: string;
  summary: string;
  page?: number;
}

export interface RuleView extends RuleHit {
  text?: string;
  pageEnd?: number;
  /** What this entry points to, and what points to it, by edge type. */
  connected: { type: EdgeType; direction: "to" | "from"; id: string; title: string }[];
}

const MAX_HITS = 30;

/** What the viewer may know exists. Everything below starts from this list, so nothing else can leak. */
const visibleTo = (entries: RuleEntry[], gm: boolean): RuleEntry[] =>
  gm ? entries : entries.filter((entry) => entry.audience === "player");

const hit = ({ id, title, summary, page }: RuleEntry): RuleHit => ({
  id,
  title,
  summary,
  ...(page !== undefined ? { page } : {}),
});

/** Every word must occur. Entries with all of them in the title come first, then by title. */
export function searchRules(entries: RuleEntry[], query: string, gm: boolean): RuleHit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const holds = (text: string) => words.every((word) => text.toLowerCase().includes(word));
  return visibleTo(entries, gm)
    .filter((entry) => holds(`${entry.title} ${entry.summary} ${entry.text ?? ""}`))
    .map((entry) => ({ entry, inTitle: holds(entry.title) }))
    .sort((a, b) => Number(b.inTitle) - Number(a.inTitle) || a.entry.title.localeCompare(b.entry.title))
    .slice(0, MAX_HITS)
    .map(({ entry }) => hit(entry));
}

export function ruleView(entries: RuleEntry[], id: string, gm: boolean): RuleView | null {
  const visible = new Map(visibleTo(entries, gm).map((entry) => [entry.id, entry]));
  const entry = visible.get(id);
  if (!entry) return null;

  const connected: RuleView["connected"] = [];
  for (const { type, to } of entry.edges) {
    const target = visible.get(to);
    if (target) connected.push({ type, direction: "to", id: to, title: target.title });
  }
  for (const other of visible.values()) {
    for (const { type, to } of other.edges) {
      if (to === id) connected.push({ type, direction: "from", id: other.id, title: other.title });
    }
  }

  return {
    ...hit(entry),
    ...(entry.text !== undefined ? { text: entry.text } : {}),
    ...(entry.pageEnd !== undefined ? { pageEnd: entry.pageEnd } : {}),
    connected,
  };
}
