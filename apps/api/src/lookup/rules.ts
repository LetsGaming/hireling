import { plainText, type SystemDefinition } from "@hireling/shared";

export type RuleEntry = SystemDefinition["ruleEntries"][number];
export type EdgeType = RuleEntry["edges"][number]["type"];

export interface RuleText {
  title: string;
  summary: string;
  text?: string;
  audience: RuleEntry["audience"];
}

/** The reference document an entry, or its wording, comes from. */
export interface Source {
  kind: "setting" | "variant";
  name: string;
  /** Page of that document, not of the book. */
  page: number;
}

/** What a campaign changed about one entry. A body without a matching entry is a new one. */
export interface Override {
  entry: string;
  off: boolean;
  body?: RuleText;
}

export type LayeredEntry = RuleEntry & {
  off?: true;
  /** Something it needs, or changes, is off. */
  unavailable?: true;
  changed?: true;
  added?: true;
  source?: Source;
  /** The book's version, with who was allowed to read it. */
  original?: RuleText;
};

export interface RuleHit {
  id: string;
  title: string;
  summary: string;
  page?: number;
  off?: true;
  unavailable?: true;
  changed?: true;
  added?: true;
  source?: Source;
}

export interface RuleView extends RuleHit {
  text?: string;
  /** The book's version of a changed entry. */
  original?: Omit<RuleText, "audience">;
  pageEnd?: number;
  /** Told to the GM, who may change it. */
  audience?: RuleText["audience"];
  partOf?: { id: string; title: string };
  sections: { id: string; title: string }[];
  /** What this entry points to, and what points to it, by edge type. */
  connected: { type: EdgeType; direction: "to" | "from"; id: string; title: string }[];
}

const MAX_HITS = 30;
const MAX_ROOTS = 2000;

/** The definition's entries as one campaign has them. The definition itself is never changed. */
export function layered(entries: LayeredEntry[], overrides: Override[]): LayeredEntry[] {
  const byId = new Map<string, LayeredEntry>(entries.map((entry) => [entry.id, { ...entry }]));
  for (const { entry: id, off, body } of overrides) {
    const base = byId.get(id);
    if (!base) {
      if (body) byId.set(id, { id, ...body, edges: [], added: true, ...(off ? { off: true } : {}) });
      continue;
    }
    if (off) base.off = true;
    if (!body) continue;
    if (!base.added) {
      const { title, summary, text, audience } = base;
      base.original ??= { title, summary, audience, ...(text !== undefined ? { text } : {}) };
      base.changed = true;
    }
    // A rewrite replaces the wording as a whole: a text left over could be one its new audience may not read.
    delete base.text;
    Object.assign(base, body);
  }

  // Repeats until nothing changes, so a chain of dependencies greys out as a whole.
  const gone = (id: string) => byId.get(id)?.off === true || byId.get(id)?.unavailable === true;
  let changed = true;
  while (changed) {
    changed = false;
    for (const entry of byId.values()) {
      if (gone(entry.id)) continue;
      if (entry.edges.some((edge) => (edge.type === "prerequisite" || edge.type === "modifies") && gone(edge.to))) {
        entry.unavailable = true;
        changed = true;
      }
    }
  }
  return [...byId.values()];
}

/** What the viewer may know exists. Everything below starts from this list, so nothing else can leak. */
const visibleTo = (entries: LayeredEntry[], gm: boolean): LayeredEntry[] =>
  gm ? entries : entries.filter((entry) => entry.audience === "player");

/** That an entry came from the setting book is the GM's to know, even once the GM has shared its words. */
const hit = ({ id, title, summary, page, off, unavailable, changed, added, source }: LayeredEntry, gm: boolean): RuleHit => ({
  ...(source && (gm || source.kind !== "setting") ? { source } : {}),
  id,
  title,
  summary,
  ...(page !== undefined ? { page } : {}),
  ...(off ? { off } : {}),
  ...(unavailable ? { unavailable } : {}),
  ...(changed ? { changed } : {}),
  ...(added ? { added } : {}),
});

/** Lower case, with every kind of apostrophe written straight: keyboards and books differ. */
const fold = (text: string): string => text.toLowerCase().replace(/[\u2018\u2019\u02bc]/g, "'");

/** Lower comes first: the exact name, a name that begins so, a name that holds the words, the rest. */
function rankOf(title: string, words: string[]): number {
  const asked = words.join(" ");
  if (title === asked) return 0;
  if (title.startsWith(asked)) return 1;
  return words.every((word) => title.includes(word)) ? 2 : 3;
}

/**
 * Every word must occur. Entries named for them come first, then by title. With no
 * words, the sections nothing else contains, in the book's order, so it can be browsed.
 */
export function searchRules(entries: LayeredEntry[], query: string, gm: boolean): RuleHit[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return visibleTo(entries, gm)
      .filter((entry) => entry.parent === undefined)
      .slice(0, MAX_ROOTS)
      .map((entry) => hit(entry, gm));
  }
  // Each word once and the text folded once: anyone who reaches the server chooses the query.
  const wanted = [...new Set(words)];
  const holds = (text: string) => {
    const folded = fold(text);
    return wanted.every((word) => folded.includes(word));
  };
  return visibleTo(entries, gm)
    .filter((entry) => holds(`${entry.title} ${entry.summary} ${plainText(entry.text ?? "")}`))
    .map((entry) => ({ entry, rank: rankOf(fold(entry.title), words) }))
    .sort((a, b) => a.rank - b.rank || a.entry.title.localeCompare(b.entry.title))
    .slice(0, MAX_HITS)
    .map(({ entry }) => hit(entry, gm));
}

const withoutAudience = ({ title, summary, text }: RuleText) => ({
  title,
  summary,
  ...(text !== undefined ? { text } : {}),
});

export function ruleView(entries: LayeredEntry[], id: string, gm: boolean): RuleView | null {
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

  const above = entry.parent === undefined ? undefined : visible.get(entry.parent);
  return {
    ...hit(entry, gm),
    ...(gm ? { audience: entry.audience } : {}),
    ...(above ? { partOf: { id: above.id, title: above.title } } : {}),
    sections: [...visible.values()].filter((e) => e.parent === id).map((e) => ({ id: e.id, title: e.title })),
    ...(entry.text !== undefined ? { text: entry.text } : {}),
    ...(entry.pageEnd !== undefined ? { pageEnd: entry.pageEnd } : {}),
    ...(entry.original && (gm || entry.original.audience === "player")
      ? { original: withoutAudience(entry.original) }
      : {}),
    connected,
  };
}
