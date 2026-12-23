import type { PublicDefinition } from "@hireling/shared";
import { computed, ref, watch } from "vue";
import { type JournalEntry, tableApi, words } from "./api";
import { useSession } from "./session";
import { signed } from "./sheet";
import type { ShownView } from "./store";

export type Note = ShownView["notes"][number];

/** An entry of the record, or a note; a note the server has not recorded yet has no time. */
/** One of the changes a line was gathered from. */
export interface Step {
  id: string;
  at: string;
  text: string;
  undo?: string;
}

export interface Line {
  key: string;
  session: number;
  at?: string;
  text: string;
  note?: Note;
  /** The position this viewer may take back. */
  undo?: string;
  steps?: Step[];
  /** The steps are what was picked for a character, not a run of changes. */
  setup?: true;
  /** An enemy that left the table, which can still be saved. */
  npc?: string;
}

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" });
const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
export const dayOf = (at: string): string => day.format(new Date(at));
export const timeOf = (at: string): string => clock.format(new Date(at));
/** The time alone for today, else with its day. */
export const whenOf = (at: string): string =>
  dayOf(at) === dayOf(new Date().toISOString()) ? timeOf(at) : `${dayOf(at)}, ${timeOf(at)}`;

/** What happened, in words, with the names of the system. */
export function sentence(entry: JournalEntry, definition: PublicDefinition | null, view: ShownView | null): string {
  const ref = entry.ref ?? "";
  const named = (list: { id: string; label: string }[] | undefined) => list?.find((item) => item.id === ref)?.label;
  /** A pool a sheet added for itself is named only on that sheet. */
  const poolName = () =>
    entry.text ?? named(definition?.pools) ?? view?.characters.map((c) => c.pools[ref]?.label).find(Boolean) ?? "A pool";
  const edit = (): string => {
    const to = entry.amount === undefined ? undefined : `set to ${entry.amount}`;
    switch (entry.part) {
      case "entry":
        return `${entry.text} ${entry.what}`;
      case "attribute":
        return `${named(definition?.attributes) ?? "A score"} ${to ?? "cleared"}`;
      case "skill":
        return `${named(definition?.skills) ?? "A skill"} ${to ?? "cleared"}`;
      case "derived": {
        const known = definition?.derived?.find((item) => item.id === ref);
        return `${known?.label ?? "A value"} ${to ?? (known?.formula ? "back to calculated" : "cleared")}`;
      }
      case "score":
        return `${entry.text} ${to ?? "removed"}`;
      case "maximum":
        return `${poolName()} maximum ${to}`;
      case "pool":
        return `${poolName()} ${entry.what}`;
      case "name":
        return `Name changed to ${entry.text}`;
      case "field":
        return `${named(definition?.cardFields) ?? "A field"} changed`;
      case "intro":
        return `${definition?.cardFields.find((f) => f.kind === "intro")?.label ?? "Introduction"} changed`;
      default:
        return `${entry.text ?? "Background"} changed`;
    }
  };
  const body = (): string => {
    switch (entry.kind) {
      case "session":
        return `Session ${entry.session} ${entry.what}`;
      case "pool": {
        const label = poolName();
        const amount = entry.amount ?? 0;
        const harm = definition?.pools.find((p) => p.id === ref)?.role === "harm";
        // No verb with a count: a pool's name is the system's, plural or not.
        const change = harm ? `${amount < 0 ? "healed" : "hurt"} ${Math.abs(amount)}` : signed(amount);
        return entry.who ? `${entry.who}: ${label} ${change}` : `${label} ${change}`;
      }
      // What follows the colon is a name or a sentence of somebody's own, and ends as it was written.
      case "condition": {
        const what = entry.text ?? named(definition?.conditions) ?? "a condition";
        const verb = entry.what === "added" ? "gained" : "lost";
        return entry.who ? `${entry.who} ${verb}: ${what}` : `${verb === "gained" ? "Gained" : "Lost"}: ${what}`;
      }
      case "test": {
        const used = definition?.skills.find((skill) => skill.id === entry.skill)?.label ?? entry.text;
        const kind = named(definition?.testCategories) ?? "A test";
        const said = used ? `${kind} (${used})` : kind;
        return `${entry.name ? `${entry.name}, ${said}` : said} ${entry.what}`;
      }
      case "damage":
        return `${entry.amount} damage on ${entry.text}`;
      case "note":
        return entry.text ?? "";
      case "npc":
        return entry.what === "added" ? `${entry.text} added to the table` : `${entry.text} removed`;
      case "goal": {
        const label = definition?.goal?.label ?? "Goal";
        if (entry.what === "allowed") return `A new ${label} allowed`;
        const said = entry.text ? `: ${entry.text}` : "";
        if (entry.what !== "achieved") return `${label} set${said}`;
        const gain = entry.amount ? `, ${named(definition?.pools) ?? "a pool"} ${signed(entry.amount)}` : "";
        return `${label} achieved${said}${gain}`;
      }
      case "sheet":
        return edit();
      case "setup":
        return "Choices made";
      case "scene":
        return `Scene ${entry.what}: ${entry.text}`;
      case "reveal": {
        if (entry.what === "removed") return `Taken back${entry.to ? ` from ${entry.to}` : ""}: ${entry.text}`;
        return `Revealed${entry.to ? ` to ${entry.to}` : ""}: ${entry.text}`;
      }
    }
  };
  /** These name whom they happened to in their own words. */
  const whole = entry.kind === "pool" || entry.kind === "condition";
  const said = entry.kind === "note" || !entry.who || whole ? body() : `${entry.who}: ${body()}`;
  return entry.by ? `${said} (by ${entry.by})` : said;
}

/** A step under its line, which already says whom it happened to. */
function stepOf(entry: JournalEntry, definition: PublicDefinition | null, view: ShownView | null): Step {
  const rest = { ...entry };
  delete rest.who;
  delete rest.by;
  const { picked } = entry;
  const text = picked !== undefined ? `${entry.text ?? "Choice"}: ${picked}` : sentence(rest, definition, view);
  return { id: entry.id, at: entry.at, text, ...(entry.undo ? { undo: entry.id } : {}) };
}

/**
 * The record of play with the notes in it. Notes come from the live view, so one removed or taken back
 * is gone at once and one still waiting to be sent is there already.
 */
export function useJournal() {
  const store = useSession();
  const entries = ref<JournalEntry[]>();
  const problem = ref("");
  let asked = 0;

  async function load() {
    const turn = ++asked;
    try {
      const found = await tableApi.journal();
      if (turn !== asked) return;
      entries.value = found;
      problem.value = "";
    } catch (error) {
      if (turn === asked) problem.value = words(error);
    }
  }
  // An undo can change the record without changing anything this phone shows, so sending counts too.
  watch(
    () => [store.online && store.view, store.waiting] as const,
    ([view]) => {
      if (view) void load();
    },
    { immediate: true },
  );

  const lines = computed<Line[]>(() => {
    const view = store.view;
    if (!view) return [];
    const left = [...view.notes];
    const recorded = (entries.value ?? []).flatMap((entry): Line[] => {
      const base = { key: `${entry.id}:${entry.kind}:${entry.who ?? ""}`, session: entry.session, at: entry.at };
      if (entry.kind !== "note") {
        const more = {
          ...(entry.undo ? { undo: entry.id } : {}),
          ...(entry.npc ? { npc: entry.npc } : {}),
          ...(entry.steps ? { steps: entry.steps.map((step) => stepOf(step, store.definition, view)) } : {}),
          ...(entry.kind === "setup" ? { setup: true as const } : {}),
        };
        return [{ ...base, ...more, key: `${base.key}:${entry.npc ?? ""}`, text: sentence(entry, store.definition, view) }];
      }
      // The record names no note, so the two are paired by their words, in the order written.
      const at = left.findIndex((note) => note.text === entry.text && !note.waiting);
      const note = at < 0 ? undefined : left.splice(at, 1)[0];
      return note ? [{ ...base, key: note.id, text: note.text, note }] : [];
    });
    const rest = left.map((note) => ({ key: note.id, session: view.session.number, text: note.text, note }));
    return [...recorded, ...rest];
  });

  return {
    lines,
    problem,
    /** False until the record has arrived once. */
    read: computed(() => entries.value !== undefined),
    load,
  };
}
