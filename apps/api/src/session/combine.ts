import type { JournalEntry } from "./journal.js";

/** How long a burst of one person's changes stays open after its latest one. */
export const BURST_MS = 60_000;

/** How an entry may join others. Without this it stands alone. */
export type Merge =
  /** Amounts add up; a burst that adds up to nothing leaves no line. */
  | { how: "sum"; burst: string; thing: string; amount: number }
  /** A later value replaces an earlier one; ending where it began leaves no line. */
  | { how: "value"; burst: string; thing: string; before: string; after: string }
  /** The stages of one test, however far apart. */
  | { how: "test"; thing: string }
  /** A character's first choices, however far apart. */
  | { how: "setup"; thing: string; block: string; picked: string };

interface Group {
  merge: Merge;
  steps: JournalEntry[];
  /** For each step, the block it chose in; setup only. */
  blocks: string[];
  amounts: number[];
  before: string;
  after: string;
}

/** A step whose value a later one replaced: taking it back would change nothing. */
function settled(step: JournalEntry): JournalEntry {
  const rest = { ...step };
  delete rest.undo;
  return rest;
}

function entryOf({ merge, steps, amounts, before, after }: Group): JournalEntry | null {
  const [first] = steps;
  const last = steps.at(-1);
  if (!first || !last) return null;
  if (merge.how === "setup") {
    // A goal alone already says what was chosen.
    if (steps.length === 1 && first.kind === "goal") return first;
    const { who, session } = first;
    return { id: first.id, at: last.at, session, kind: "setup", ...(who !== undefined ? { who } : {}), steps };
  }
  if (merge.how === "value" && before === after) return null;
  const sum = amounts.reduce((total, amount) => total + amount, 0);
  if (merge.how === "sum" && sum === 0) return null;
  if (steps.length === 1) return last;
  // The line reads as the latest step that went the way the whole went.
  const said = (merge.how === "sum" ? steps.findLast((_, i) => Math.sign(amounts[i] ?? 0) === Math.sign(sum)) : undefined) ?? last;
  return {
    ...settled(said),
    id: first.id,
    at: last.at,
    ...(said.kind === "pool" ? { amount: sum } : {}),
    steps,
  };
}

/** Gathers entries, given in the order things happened, into what is worth reading. */
export function combiner() {
  const slots: (JournalEntry | Group)[] = [];
  const open = new Map<string, Group>();
  const bursts = new Map<string, { at: number; things: Set<string> }>();

  /** The group moves to where its latest step happened. */
  const place = (group: Group) => {
    const at = slots.indexOf(group);
    if (at >= 0) slots.splice(at, 1);
    slots.push(group);
  };

  return {
    /** Ends every burst, as a session starting or stopping does. */
    boundary() {
      for (const { things } of bursts.values()) for (const thing of things) open.delete(thing);
      bursts.clear();
    },

    add(entry: JournalEntry, merge?: Merge) {
      if (!merge) {
        slots.push(entry);
        return;
      }
      if (merge.how === "sum" || merge.how === "value") {
        const time = Date.parse(entry.at);
        let burst = bursts.get(merge.burst);
        if (!burst || time - burst.at > BURST_MS) {
          for (const thing of burst?.things ?? []) open.delete(thing);
          burst = { at: time, things: new Set() };
          bursts.set(merge.burst, burst);
        }
        burst.at = time;
        burst.things.add(merge.thing);
      }
      let group = open.get(merge.thing);
      if (!group) {
        group = { merge, steps: [], blocks: [], amounts: [], before: merge.how === "value" ? merge.before : "", after: "" };
        open.set(merge.thing, group);
      }
      if (merge.how === "value") {
        group.steps = group.steps.map(settled);
        group.after = merge.after;
      }
      if (merge.how === "sum") group.amounts.push(merge.amount);
      if (merge.how === "setup") {
        // One step for each block, as it was left.
        const at = group.blocks.indexOf(merge.block);
        if (at >= 0) {
          group.blocks.splice(at, 1);
          group.steps.splice(at, 1);
        }
        group.blocks.push(merge.block);
        group.steps.push({ ...entry, ...(merge.picked ? { picked: merge.picked } : {}) });
      } else {
        group.steps.push(entry);
      }
      place(group);
    },

    /** Takes back the offer to undo a setup step that a later save of the sheet replaced. */
    replaced(thing: string, part: JournalEntry["part"]) {
      const group = open.get(thing);
      if (group) group.steps = group.steps.map((step) => (step.part === part ? settled(step) : step));
    },

    entries(): JournalEntry[] {
      return slots.flatMap((slot) => ("steps" in slot && "merge" in slot ? (entryOf(slot) ?? []) : (slot as JournalEntry)));
    },
  };
}
