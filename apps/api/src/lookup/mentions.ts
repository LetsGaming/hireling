import { foldTitle } from "./documents.js";

export interface Titled {
  id: string;
  title: string;
}

/** Shorter titles occur in running text by chance. */
const MIN_LENGTH = 3;

/** The entries a title leads to for certain: a title that several share says nothing about which is meant. */
export function byTitle(entries: Titled[]): Map<string, Titled> {
  const found = new Map<string, Titled>();
  const shared = new Set<string>();
  for (const entry of entries) {
    const title = foldTitle(entry.title);
    if (found.has(title)) shared.add(title);
    else found.set(title, entry);
  }
  for (const title of shared) found.delete(title);
  return found;
}

const escaped = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The entries whose title the text names, in the order it first does. The last word must be written
 * with a capital there, as a name is, so that a common word does not count.
 */
export function named(text: string, titles: Map<string, Titled>): Titled[] {
  const found: { entry: Titled; at: number }[] = [];
  for (const [title, entry] of titles) {
    if (title.length < MIN_LENGTH) continue;
    const words = title.split(" ").map(escaped).join("\\s+");
    for (const match of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${words}(?![\\p{L}\\p{N}])`, "giu"))) {
      if (!/^[\p{Lu}\p{N}]/u.test(match[0].split(/\s+/).at(-1) ?? "")) continue;
      found.push({ entry, at: match.index });
      break;
    }
  }
  return found.sort((a, b) => a.at - b.at).map(({ entry }) => entry);
}
