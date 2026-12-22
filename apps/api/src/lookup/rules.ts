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

export interface Named {
  id: string;
  title: string;
}

/** A section shown inside the entry above it. */
export interface RulePart extends RuleHit {
  /** 1 for a section of the entry itself, 2 for a section of that, and so on. */
  depth: number;
  text?: string;
  mentions: Named[];
  pictures?: { id: string; width: number; height: number }[];
}

/** One line of a book's contents, with what lies below it. */
export interface ContentsNode extends Named {
  audience?: "gm";
  page?: number;
  /** The first picture of a chapter, where the reader may have it. */
  picture?: { id: string; width: number; height: number };
  children: ContentsNode[];
}

export interface Contents {
  /** The book's sections in its own order. */
  sections: ContentsNode[];
  /** Entries that stand nowhere in the book's order, such as glossary terms, by name. */
  terms: ContentsNode[];
}

export interface RuleView extends RuleHit {
  text?: string;
  /** The book's version of a changed entry. */
  original?: Omit<RuleText, "audience">;
  pageEnd?: number;
  /** Told to the GM, who may change it. */
  audience?: RuleText["audience"];
  partOf?: Named;
  /** The sections this one lies in, from the outermost down to the one that holds it. */
  path: Named[];
  /** The neighbours at the same depth of the book, for reading on. */
  previous?: Named;
  next?: Named;
  sections: Named[];
  /** Everything below this entry in book order, to be read on the same page. Empty when that is too much. */
  parts: RulePart[];
  /** What the text names, for links in it. */
  mentions: Named[];
  /** What this entry points to, and what points to it, by edge type, the likeliest wanted first. */
  connected: { type: EdgeType; direction: "to" | "from"; id: string; title: string }[];
  /** The book's pictures in this entry, where the reader may have them. */
  pictures?: { id: string; width: number; height: number }[];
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

/** An entry's words as search compares them, taken apart once for each entry that is held. */
const read = new WeakMap<LayeredEntry, string>();
function wordsOf(entry: LayeredEntry): string {
  let words = read.get(entry);
  if (words === undefined) {
    words = fold(`${entry.title} ${entry.summary} ${plainText(entry.text ?? "")}`);
    read.set(entry, words);
  }
  return words;
}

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
  // Each word once: anyone who reaches the server chooses the query.
  const wanted = [...new Set(words)];
  const holds = (entry: LayeredEntry) => {
    const text = wordsOf(entry);
    return wanted.every((word) => text.includes(word));
  };
  return visibleTo(entries, gm)
    .filter(holds)
    .map((entry) => ({ entry, rank: rankOf(fold(entry.title), words) }))
    .sort((a, b) => a.rank - b.rank || a.entry.title.localeCompare(b.entry.title))
    .slice(0, MAX_HITS)
    .map(({ entry }) => hit(entry, gm));
}

/** As many as the reader shows before it is asked for all. */
const LIKELIEST = 5;

/** What a link between two entries is worth. A plain mention is the measure the others stand above. */
const WORTH = { made: 2, typed: 4, mutual: 3, sameSection: 2, early: 2, perMention: 1, mostMentions: 3, perDoubling: 0.5 };

/** As far into a text as names are looked for: one entry can hold hundreds of links, and anyone may open it. */
const MAX_READ = 8000;
const WORD_BEFORE = /[\p{L}\p{N}]$/u;
const WORD_AFTER = /^s?(?![\p{L}\p{N}])/u;

/** How often a text names a title, up to what counts, and how early: 1 at its start, towards 0 at its end. */
function named(text: string, title: string): { count: number; early: number } {
  // A bracketed remark, such as a cost, is not part of how a text names an entry.
  // Anyone may have written the title: the pattern must not be able to run over a stretch of it twice.
  const name = fold(title).trim().replace(/\([^()]*\)$/, "").trimEnd();
  let count = 0;
  let early = 0;
  for (let at = name ? text.indexOf(name) : -1; at >= 0 && count < WORTH.mostMentions; at = text.indexOf(name, at + 1)) {
    const end = at + name.length;
    if (WORD_BEFORE.test(text.slice(Math.max(0, at - 2), at)) || !WORD_AFTER.test(text.slice(end, end + 3))) continue;
    if (count++ === 0) early = 1 - at / text.length;
  }
  return { count, early };
}

/**
 * The likeliest first, judged from the links and words of what the viewer may see, so that
 * a hidden entry has no say in the order. Each entry's links stay together.
 */
function ranked(entry: LayeredEntry, visible: Map<string, LayeredEntry>, links: RuleView["connected"]): RuleView["connected"] {
  // How many entries point at each: what nearly everything names tells a reader little.
  const pointed = new Map<string, number>();
  for (const other of visible.values()) {
    for (const to of new Set(other.edges.map((edge) => edge.to))) pointed.set(to, (pointed.get(to) ?? 0) + 1);
  }
  const text = fold(plainText((entry.text ?? entry.summary).slice(0, MAX_READ)));
  const byEntry = new Map<string, { title: string; own: RuleView["connected"] }>();
  for (const link of links) {
    const held = byEntry.get(link.id);
    if (held) held.own.push(link);
    else byEntry.set(link.id, { title: link.title, own: [link] });
  }
  const scored = [...byEntry].map(([id, { title, own }]) => {
    const { count, early } = named(text, title);
    const made = own.filter(({ direction }) => direction === "to");
    const others = Math.log2(1 + (pointed.get(id) ?? 0)) * WORTH.perDoubling;
    const score =
      // What this entry names goes before what only points here, and only its own links can ask for something:
      // hundreds of entries can require or change one common term.
      (made.length ? WORTH.made : 0) +
      (made.some(({ type }) => type !== "reference") ? WORTH.typed : 0) +
      (made.length && made.length < own.length ? WORTH.mutual : 0) +
      count * WORTH.perMention +
      early * WORTH.early +
      (entry.parent !== undefined && visible.get(id)?.parent === entry.parent ? WORTH.sameSection : 0) +
      // Named from here, what everything names tells little. Among those that only point here, it is what
      // others name too that a reader is likeliest to want.
      (made.length ? -others : others);
    return { title, own, score };
  });
  scored.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  // A name already among the first, in other capitals, does not take a second of those places.
  const first: typeof scored = [];
  const rest: typeof scored = [];
  const taken = new Set<string>();
  for (const found of scored) {
    const name = fold(found.title);
    if (first.length < LIKELIEST && !taken.has(name)) first.push(found);
    else rest.push(found);
    taken.add(name);
  }
  return [...first, ...rest].flatMap(({ own }) => own);
}

/** More than this below one entry reads as a chapter, which lists its sections instead of printing them. */
const MAX_PARTS = 40;
const MAX_PART_TEXT = 30000;

const nameOf = ({ id, title }: LayeredEntry): Named => ({ id, title });

function childrenOf(visible: Map<string, LayeredEntry>): Map<string | undefined, LayeredEntry[]> {
  const below = new Map<string | undefined, LayeredEntry[]>();
  for (const entry of visible.values()) {
    // A section whose own section is hidden stands at the top, so that it can still be found.
    const parent = entry.parent !== undefined && visible.has(entry.parent) ? entry.parent : undefined;
    const held = below.get(parent);
    if (held) held.push(entry);
    else below.set(parent, [entry]);
  }
  return below;
}

/** What an entry's own links name, each once. */
function mentionsOf(entry: LayeredEntry, visible: Map<string, LayeredEntry>): Named[] {
  const found = new Map<string, Named>();
  for (const { to } of entry.edges) {
    const target = visible.get(to);
    if (target && to !== entry.id) found.set(to, nameOf(target));
  }
  return [...found.values()];
}

/** Every section below an entry in book order, or none when together they are too long for one page. */
function partsOf(
  entry: LayeredEntry,
  below: Map<string | undefined, LayeredEntry[]>,
  visible: Map<string, LayeredEntry>,
  gm: boolean,
): RulePart[] {
  const parts: RulePart[] = [];
  let length = 0;
  const walk = (id: string, depth: number): boolean => {
    for (const child of below.get(id) ?? []) {
      length += (child.text ?? child.summary).length;
      if (parts.length >= MAX_PARTS || length > MAX_PART_TEXT) return false;
      parts.push({
        ...hit(child, gm),
        depth,
        ...(child.text !== undefined ? { text: child.text } : {}),
        mentions: mentionsOf(child, visible),
      });
      if (!walk(child.id, depth + 1)) return false;
    }
    return true;
  };
  return walk(entry.id, 1) ? parts : [];
}

/** The book as a tree, of what the viewer may know exists. */
export function contents(entries: LayeredEntry[], gm: boolean): Contents {
  const visible = new Map(visibleTo(entries, gm).map((entry) => [entry.id, entry]));
  const below = childrenOf(visible);
  const node = (entry: LayeredEntry): ContentsNode => ({
    ...nameOf(entry),
    ...(gm && entry.audience === "gm" ? { audience: "gm" as const } : {}),
    ...(entry.page !== undefined ? { page: entry.page } : {}),
    children: (below.get(entry.id) ?? []).map(node),
  });
  const top = below.get(undefined) ?? [];
  // A term of the index has no page and nothing below it: it belongs to no place in the book.
  const loose = (entry: LayeredEntry) => entry.page === undefined && !below.has(entry.id);
  return {
    sections: top.filter((entry) => !loose(entry)).map(node),
    terms: top
      .filter(loose)
      .map(node)
      .sort((a, b) => a.title.localeCompare(b.title)),
  };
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
  const path: Named[] = [];
  // A parent that names itself, or a ring of parents, ends the climb.
  const climbed = new Set([id]);
  for (let at = above; at && !climbed.has(at.id); at = at.parent === undefined ? undefined : visible.get(at.parent)) {
    climbed.add(at.id);
    path.unshift(nameOf(at));
  }
  const below = childrenOf(visible);
  // A term of the index stands in no order.
  const ordered = entry.page !== undefined || below.has(id);
  const beside = (of: LayeredEntry, step: number): LayeredEntry | undefined => {
    const parent = of.parent !== undefined && visible.has(of.parent) ? of.parent : undefined;
    const row = below.get(parent) ?? [];
    return row[row.indexOf(of) + step];
  };
  // Before the first section of a section comes the section itself; after its last, what follows the section.
  const previous = ordered ? (beside(entry, -1) ?? above) : undefined;
  let next = ordered ? beside(entry, 1) : undefined;
  // Over the path, which holds each section once: a ring of parents cannot keep this going.
  for (const step of ordered ? path.toReversed() : []) {
    if (next) break;
    const section = visible.get(step.id);
    if (section) next = beside(section, 1);
  }
  return {
    ...hit(entry, gm),
    ...(gm ? { audience: entry.audience } : {}),
    ...(above ? { partOf: nameOf(above) } : {}),
    path,
    ...(previous ? { previous: nameOf(previous) } : {}),
    ...(next ? { next: nameOf(next) } : {}),
    sections: (below.get(id) ?? []).map(nameOf),
    parts: partsOf(entry, below, visible, gm),
    mentions: mentionsOf(entry, visible),
    ...(entry.text !== undefined ? { text: entry.text } : {}),
    ...(entry.pageEnd !== undefined ? { pageEnd: entry.pageEnd } : {}),
    ...(entry.original && (gm || entry.original.audience === "player")
      ? { original: withoutAudience(entry.original) }
      : {}),
    connected: ranked(entry, visible, connected),
  };
}
