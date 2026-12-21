import { plainText } from "@hireling/shared";
import { entryTitle, type ReviewEntry, type ReviewStatus } from "./entries";

// Everything here reads bodies only, so a GM-only entry that was not opened is never found, named or counted
// as part of anything.

const field = (entry: ReviewEntry, key: string) => {
  const value = entry.body?.[key];
  return typeof value === "string" ? value : "";
};

/** An entry's words to read and to search: a rule's text without the marks it is written with. */
export const prose = (entry: ReviewEntry) => {
  const text = field(entry, "text");
  return [field(entry, "summary"), entry.list === "ruleEntries" ? plainText(text) : text].filter(Boolean);
};

export interface Hit {
  index: number;
  /** The words around the match, or the entry's first words when the title matched. */
  snippet: string;
}

export function search(entries: ReviewEntry[], words: string): Hit[] {
  const needle = words.trim().toLowerCase();
  return entries.flatMap((entry, index) => {
    if (!entry.body || !needle) return [];
    if (entryTitle(entry).toLowerCase().includes(needle)) return [{ index, snippet: prose(entry)[0] ?? "" }];
    for (const text of prose(entry)) {
      const at = text.toLowerCase().indexOf(needle);
      if (at < 0) continue;
      const from = Math.max(0, at - 40);
      return [{ index, snippet: `${from ? "..." : ""}${text.slice(from, at + 80)}` }];
    }
    return [];
  });
}

const sectionAt = (entries: ReviewEntry[], id: string) =>
  id ? entries.findIndex((entry) => entry.list === "ruleEntries" && entry.id === id && entry.body) : -1;

const childrenOf = (entries: ReviewEntry[], id: string) =>
  entries.flatMap((entry, index) =>
    entry.list === "ruleEntries" && field(entry, "parent") === id && entry.id !== id ? [index] : [],
  );

const listedIn = (entries: ReviewEntry[], id: string) =>
  entries.flatMap((entry, index) => (entry.list !== "ruleEntries" && field(entry, "ruleEntry") === id ? [index] : []));

/** The section itself, everything below it and everything listed under one of those. */
export function within(entries: ReviewEntry[], root: number): number[] {
  const found = new Set([root]);
  for (const index of found) {
    const entry = entries[index];
    if (entry?.list !== "ruleEntries") continue;
    for (const next of [...childrenOf(entries, entry.id), ...listedIn(entries, entry.id)]) found.add(next);
  }
  return [...found];
}

export interface Links {
  /** The section a rule entry is part of. */
  parent: number | null;
  /** The section whose text explains a list entry. */
  linked: number | null;
  sections: number[];
  listed: number[];
}

export function linksOf(entries: ReviewEntry[], entry: ReviewEntry): Links {
  const section = entry.list === "ruleEntries";
  const found = (key: string) => {
    const index = sectionAt(entries, field(entry, key));
    return index < 0 ? null : index;
  };
  return {
    parent: section ? found("parent") : null,
    linked: section ? null : (found("ruleEntry") ?? found("parent")),
    sections: section ? childrenOf(entries, entry.id) : [],
    listed: section ? listedIn(entries, entry.id) : [],
  };
}

const pageOf = (entry: ReviewEntry | undefined) => entry?.page ?? Number.MAX_SAFE_INTEGER;

/** The sections that hold other sections and are part of none, in the order of the book. */
export const topSections = (entries: ReviewEntry[]): number[] =>
  entries
    .flatMap((entry, index) =>
      entry.list === "ruleEntries" &&
      entry.body &&
      sectionAt(entries, field(entry, "parent")) < 0 &&
      childrenOf(entries, entry.id).length
        ? [index]
        : [],
    )
    // The list itself is sorted by doubt first.
    .sort((a, b) => pageOf(entries[a]) - pageOf(entries[b]));

export function tally(entries: ReviewEntry[], indexes: number[]): Record<ReviewStatus, number> {
  const counts = { pending: 0, accepted: 0, skipped: 0 };
  for (const index of indexes) {
    const entry = entries[index];
    if (entry) counts[entry.status]++;
  }
  return counts;
}
