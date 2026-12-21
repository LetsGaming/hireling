import { createHmac } from "node:crypto";
import { asMarkdown, type ImporterApi } from "@hireling/shared";
import type { LayeredEntry, RuleEntry } from "./rules.js";

export type ReferenceKind = ImporterApi["schemas"]["Reference"]["kind"];
export type ReferenceSection = ImporterApi["schemas"]["ReferenceSection"];

export interface ReferenceDocument {
  /** Keys the ids of a setting document's entries. No response carries it. */
  secret: string;
  kind: ReferenceKind;
  name: string;
  sections: ReferenceSection[];
}

/** Ids of setting entries begin so. Only the GM may change what is filed under them. */
export const SETTING_ID = "doc-x-";

const MAX_TITLE = 120;
const MAX_SUMMARY = 200;

export const foldTitle = (title: string): string => title.replace(/\s+/g, " ").trim().toLowerCase();

function summaryOf(text: string): string {
  const first = (text.split("\n")[0] ?? "").replace(/\s+/g, " ").trim();
  if (first.length <= MAX_SUMMARY) return first;
  const cut = first.slice(0, MAX_SUMMARY);
  const end = cut.lastIndexOf(" ");
  return `${cut.slice(0, end > 0 ? end : MAX_SUMMARY)}…`;
}

/** Sections of one document that share a title are one rule. */
function joined(sections: ReferenceSection[]): ReferenceSection[] {
  const found = new Map<string, ReferenceSection>();
  for (const section of sections) {
    const held = found.get(foldTitle(section.title));
    if (held) held.text = `${held.text}\n${section.text}`;
    else found.set(foldTitle(section.title), { ...section });
  }
  return [...found.values()];
}

/**
 * Says nothing about the title, because a GM may share an entry under other words, and without the
 * secret a guessed title cannot be tried against it. A replaced file keeps the ids of the titles it keeps.
 */
export function settingId(secret: string, title: string, nth = 1): string {
  const made = createHmac("sha256", secret).update(`${foldTitle(title)}\n${nth}`).digest("hex");
  return `${SETTING_ID}${made.slice(0, 24)}`;
}

function idFor(prefix: string, title: string, taken: Set<string>): string {
  const slug = title
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 50)
    .replace(/^-+|-+$/g, "");
  const base = `${prefix}${slug || "section"}`;
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  taken.add(id);
  return id;
}

/**
 * The book's entries with the campaign's documents laid over them. A variant rewords the entry of the
 * same title, which keeps its readers and marks, or adds one for everybody. A setting section is
 * always an entry of its own for the GM, and comes last so that no variant can reword or show it.
 */
export function withDocuments(entries: RuleEntry[], documents: ReferenceDocument[]): LayeredEntry[] {
  const all: LayeredEntry[] = entries.map((entry) => ({ ...entry }));
  const taken = new Set(all.map((entry) => entry.id));
  const added = (id: string, section: ReferenceSection, audience: LayeredEntry["audience"]) => ({
    id,
    title: section.title.slice(0, MAX_TITLE),
    audience,
    summary: summaryOf(section.text),
    text: asMarkdown(section.text),
    edges: [],
  });

  for (const { name, sections } of documents.filter((d) => d.kind === "variant")) {
    for (const section of joined(sections)) {
      const source = { kind: "variant" as const, name, page: section.page };
      const same = all.filter((entry) => foldTitle(entry.title) === foldTitle(section.title));
      for (const entry of same) {
        const { title, summary, text, audience } = entry;
        // What a later variant replaces is still the book's version, if there was one.
        if (!entry.source) entry.original = { title, summary, audience, ...(text !== undefined ? { text } : {}) };
        Object.assign(entry, { summary: summaryOf(section.text), text: asMarkdown(section.text), source });
      }
      if (same.length === 0) all.push({ ...added(idFor("doc-variant-", section.title, taken), section, "player"), source });
    }
  }
  for (const { secret, name, sections } of documents.filter((d) => d.kind === "setting")) {
    const above: { id: string; level: number }[] = [];
    const seen = new Map<string, number>();
    for (const section of sections) {
      const source = { kind: "setting" as const, name, page: section.page };
      const nth = (seen.get(foldTitle(section.title)) ?? 0) + 1;
      seen.set(foldTitle(section.title), nth);
      const id = settingId(secret, section.title, nth);
      while ((above.at(-1)?.level ?? -1) >= section.level) above.pop();
      const parent = above.at(-1)?.id;
      all.push({ ...added(id, section, "gm"), ...(parent ? { parent } : {}), source });
      above.push({ id, level: section.level });
    }
  }
  return all;
}
