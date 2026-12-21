import { ref, shallowRef, watch } from "vue";
import { words } from "./api";
import type { Contents } from "./rules";

/** What was read last under each key, so that the panel beside a rule is there at once on the next rule. */
const kept = new Map<string, Contents>();

/**
 * The contents of a book. `key` names the book and what of it this reader may see; when it changes,
 * the contents are read again.
 */
export function useContents(key: () => string, read: () => Promise<Contents>) {
  const contents = shallowRef<Contents | null>(null);
  const failed = ref("");

  let latest = 0;
  async function load() {
    const turn = ++latest;
    const wanted = key();
    failed.value = "";
    contents.value = kept.get(wanted) ?? null;
    if (!wanted) return;
    try {
      const found = await read();
      kept.set(wanted, found);
      if (turn === latest) contents.value = found;
    } catch (error) {
      if (turn === latest) failed.value = words(error);
    }
  }
  watch(key, load, { immediate: true });
  return { contents, failed, load };
}
