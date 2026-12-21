import { asRows, EDGES, exampleOf, fromRows, type Row, type Shape } from "./shapes";

export type Confidence = "high" | "check" | "low";
export type ReviewStatus = "pending" | "accepted" | "skipped";

export const LISTS = {
  ruleEntries: ["Rule entry", "Rule entries"],
  abilities: ["Ability", "Abilities"],
  conditions: ["Condition", "Conditions"],
  attributes: ["Attribute", "Attributes"],
  skills: ["Skill", "Skills"],
  pools: ["Pool", "Pools"],
  testCategories: ["Test category", "Test categories"],
  keywords: ["Keyword", "Keywords"],
  items: ["Item", "Items"],
  entityTypes: ["Stat block type", "Stat block types"],
  entities: ["Stat block", "Stat blocks"],
  cardFields: ["Card field", "Card fields"],
  derived: ["Derived value", "Derived values"],
  goalTables: ["Goal table", "Goal tables"],
} as const;

export type ListName = keyof typeof LISTS;

export interface ReviewEntry {
  list: ListName;
  id: string;
  confidence: Confidence;
  reason: string | null;
  page: number | null;
  audience: "player" | "gm";
  status: ReviewStatus;
  edited: boolean;
  body: Record<string, unknown> | null;
  /** The book's pictures in this rule entry, told only with its body. */
  pictures?: { id: string; page: number; width: number; height: number }[];
}

export interface Filters {
  list: ListName | "";
  confidence: Confidence | "";
  status: ReviewStatus | "";
}

export const HIDDEN_TITLE = "GM-only entry";

export function entryTitle({ body, id }: ReviewEntry): string {
  // An id is made from the name, so it would give GM-only content away.
  if (!body) return HIDDEN_TITLE;
  const name = body["title"] ?? body["label"] ?? body["value"];
  return typeof name === "string" && name ? name : id;
}

/** The kind of a GM-only entry is not told, so no kind matches it. */
export const matches = (entry: ReviewEntry, { list, confidence, status }: Filters) =>
  (!list || (entry.audience !== "gm" && entry.list === list)) &&
  (!confidence || entry.confidence === confidence) &&
  (!status || entry.status === status);

/** The next pending entry after `current` among `shown`, wrapping around. Both hold indexes into `entries`. */
export function nextPending(entries: ReviewEntry[], shown: number[], current: number): number | undefined {
  const ordered = [...shown.filter((i) => i > current), ...shown.filter((i) => i < current)];
  return ordered.find((i) => entries[i]?.status === "pending");
}

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** Why a seed was refused, as the API describes it. */
export type SeedProblem =
  | { code: "gm" }
  | { code: "system" }
  | { code: "shape"; list: ListName; id: string; field: string | null }
  | { code: "duplicate-id" | "no-maximum" | "cost-without-action"; list: ListName; id: string }
  | { code: "missing-outcome"; list: ListName; id: string; targetId: string; outcome: string }
  | { code: "unknown-reference"; list: ListName; id: string; targetLists?: ListName[]; targetId?: string };

/** An entry's title, with its kind when another readable entry has the same title. */
export function distinctTitle(entries: ReviewEntry[], index: number): string {
  const entry = entries[index];
  if (!entry) return "";
  const title = entryTitle(entry);
  const shared = entry.body && entries.some((other, i) => i !== index && other.body && entryTitle(other) === title);
  return shared ? `${title} (${LISTS[entry.list][0].toLowerCase()})` : title;
}

/** The problems in plain words, and the indexes of the entries they name. */
export function explainProblems(problems: SeedProblem[], entries: ReviewEntry[]) {
  const named = new Set<number>();
  /** Entries that accepted ones need and that can be accepted to satisfy them. */
  const needed = new Set<number>();
  /** Something the reviewer may not be told about is in the way. */
  let hidden = false;
  const readable = (lists: ListName[], id: string) =>
    entries.findIndex((entry) => lists.includes(entry.list) && entry.id === id && entry.body);
  const name = (index: number, fallback: string) => {
    if (index < 0) return fallback;
    named.add(index);
    return distinctTitle(entries, index);
  };
  const lines = problems.map((problem) => {
    if (problem.code === "gm") {
      hidden = true;
      return "A GM-only entry does not fit with the accepted entries.";
    }
    if (problem.code === "system") return "The draft's own description is not filled in correctly.";
    const subject = name(readable([problem.list], problem.id), "An entry");
    switch (problem.code) {
      case "shape": {
        const field = problem.field ? fieldLabel(problem.field) : "one value";
        return `${subject}: ${field} is not filled in correctly. Edit it.`;
      }
      case "duplicate-id":
        return `${subject} is in the draft twice. Skip one of them.`;
      case "no-maximum":
        return `${subject} has no maximum. Edit it.`;
      case "cost-without-action":
        return `${subject} has a cost on a trigger that only informs. Edit its triggers.`;
      case "missing-outcome": {
        const test = name(readable(["testCategories"], problem.targetId), "a test");
        return `${subject} reacts to "${problem.outcome}" of ${test}, which has no such result. Edit one of them.`;
      }
      case "unknown-reference": {
        const { targetId, targetLists = [] } = problem;
        if (targetId === undefined) {
          hidden = true;
          return `${subject} refers to an entry that is not accepted. Edit or skip it.`;
        }
        const target = readable(targetLists, targetId);
        if (target < 0) return `${subject} refers to something that was not read from the book. Edit or skip it.`;
        if (entries[target]?.status !== "accepted") needed.add(target);
        const wanted = name(target, targetId);
        return `${subject} needs ${wanted}, which is not accepted. Accept ${wanted}, or edit ${subject}.`;
      }
    }
  });
  return {
    lines,
    named: [...named].sort((a, b) => a - b),
    needed: [...needed].sort((a, b) => a - b),
    hidden,
    hasGm: problems.some((p) => p.code === "gm"),
  };
}

export type FieldKind = "text" | "long" | "number" | "boolean" | "rows" | "json" | "audience" | "ref" | "choice";

export interface Field {
  key: string;
  label: string;
  kind: FieldKind;
  value: string;
  /** For `rows` only. */
  shape?: Shape;
  rows?: Row[];
  /** For `json` only: text of the right form. */
  example?: string;
  /** For `ref` only: the lists the named entry is in. */
  lists?: readonly ListName[];
  /** For `choice` only. */
  choices?: readonly (readonly [value: string, label: string])[];
  /** For `ref` only: it may name nothing. */
  optional?: boolean;
}

/** Keys that name another entry by its id. */
const NAMING: Record<string, readonly ListName[]> = {
  attribute: ["attributes"],
  parent: ["ruleEntries"],
  pool: ["pools"],
  ruleEntry: ["ruleEntries"],
  type: ["entityTypes"],
};
const OPTIONAL_NAMES = new Set(["parent", "ruleEntry"]);

/** Keys that hold one of a few words the app knows. */
const CHOICES: Record<string, NonNullable<Field["choices"]>> = {
  scope: [["entity", "Each character"], ["party", "Shared by the party"], ["gm", "The GM's"]],
  role: [["harm", "Harm"], ["resource", "Spent and regained"], ["counter", "Counter"]],
  start: [["empty", "Empty"], ["full", "Full"]],
  maxFrom: [["sheet", "Read from the sheet"]],
  mark: [["slash", "A slash"], ["cross", "A cross"]],
  reset: [["none", "Never by itself"], ["session-start", "When a session starts"], ["rest", "After a rest"]],
};

/** An entry's own page numbers are the ones printed in the book; `ReviewEntry.page` counts PDF pages. */
const LABELS: Record<string, string> = {
  edges: "Links",
  page: "Printed page",
  pageEnd: "Last printed page",
  type: "Kind",
  scope: "Applies to",
  min: "Minimum",
  max: "Maximum",
  maxFrom: "Where the maximum comes from",
  valueWord: "Word beside the value",
  picksSkill: "Player picks a skill",
  value: "Card value",
};

export function fieldLabel(key: string): string {
  if (LABELS[key]) return LABELS[key];
  const words = key.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** What a pool's settings mean at the table. */
export const POOL_HINTS: Readonly<Record<string, string>> = {
  label: "What the sheet calls this pool.",
  scope: "Who has one: each character, the whole party, or the GM.",
  role: "Harm counts damage, something spent and regained goes down with use, a counter only counts.",
  mark: "How a box of this pool is marked on the sheet.",
  valueWord: "The word shown beside the number, such as lost or held.",
  min: "The lowest the number can be.",
  max: "The highest the number can be.",
  maxFrom: "Each character brings its own maximum from its sheet.",
  thresholds: "Points above which something applies, each with a name.",
  ruleEntry: "The rule that opens from the pool's name.",
  start: "Whether a new character begins with it empty or full.",
  reset: "When it goes back to where it starts.",
};

export const PROSE_KEYS: ReadonlySet<string> = new Set(["summary", "text"]);

function kindOf(key: string, value: unknown): FieldKind {
  if (key === "audience") return "audience";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  if (typeof value !== "string") return "json";
  return PROSE_KEYS.has(key) || value.length > 60 || value.includes("\n") ? "long" : "text";
}

const TRIGGER = {
  event: { test: "a-test-id", on: "declared" },
  scope: { kind: "self" },
  condition: null,
  type: "informational",
  text: "What applies.",
};

const exampleFor = (key: string, value: unknown): string =>
  JSON.stringify(key === "triggers" ? [TRIGGER] : exampleOf(key, value));

export const toFields = (body: Record<string, unknown>): Field[] =>
  Object.entries(body)
    // Where an entry stands in the book is not the reviewer's to change.
    .filter(([key]) => key !== "id" && key !== "setting")
    .map(([key, value]): Field => {
      const label = fieldLabel(key);
      const own = <T,>(map: Record<string, T>): T | undefined => (Object.hasOwn(map, key) ? map[key] : undefined);
      const lists = typeof value === "string" ? own(NAMING) : undefined;
      if (lists) return { key, label, kind: "ref", value: String(value), lists, optional: OPTIONAL_NAMES.has(key) };
      const choices = own(CHOICES);
      if (choices?.some(([choice]) => choice === value)) {
        return { key, label, kind: "choice", value: String(value), choices };
      }
      const kind = kindOf(key, value);
      if (kind !== "json") return { key, label, kind, value: String(value) };
      const known = asRows(key, value);
      if (known) return { key, label, kind: "rows", value: "", ...known };
      return { key, label, kind, value: JSON.stringify(value, null, 2), example: exampleFor(key, value) };
    });

export type Parsed =
  | { body: Record<string, unknown> }
  /** `at` is the name of the control that holds the problem. */
  | { problem: string; at: string };

const shapeOf = (value: unknown) => (Array.isArray(value) ? "list" : value === null ? "null" : typeof value);

const WANTED: Record<string, string> = {
  list: "this must be a list, in [ ].",
  object: "this must be named values, in { }.",
};

export function fromFields(original: Record<string, unknown>, fields: Field[]): Parsed {
  const body = { ...original };
  for (const { key, label, kind, value, shape, rows, optional } of fields) {
    const fail = (problem: string) => ({ problem: `${label}: ${problem}`, at: key });
    if (kind === "rows" && shape && rows) {
      const read = fromRows(shape, rows);
      if ("problem" in read) {
        return {
          problem: `${label}, row ${read.row + 1}, ${read.column.label}: ${read.problem}`,
          at: `${key}.${read.row}.${read.column.key}`,
        };
      }
      body[key] = read.value;
    } else if (kind === "ref" && !value) {
      if (!optional) return fail("choose one.");
      // Left out of what is sent, as JSON drops it.
      body[key] = undefined;
    } else if (kind === "number") {
      if (!value.trim() || !Number.isFinite(Number(value))) return fail("enter a number.");
      body[key] = Number(value);
    } else if (kind === "boolean") {
      body[key] = value === "true";
    } else if (kind === "json") {
      let parsed: unknown;
      try {
        parsed = JSON.parse(value);
      } catch {
        return fail("this is not valid JSON. Check the brackets, commas and quotes.");
      }
      const wanted = shapeOf(original[key]);
      if (shapeOf(parsed) !== wanted) return fail(WANTED[wanted] ?? `this must stay ${wanted}.`);
      body[key] = parsed;
    } else {
      if ((key === "label" || key === "title" || key === "name") && !value.trim()) return fail("enter a name.");
      body[key] = value;
    }
  }
  return { body };
}

/** The lists whose entries a value under this key names, by id. */
const REFERS: Record<string, readonly ListName[]> = {
  abilities: ["abilities"],
  attribute: ["attributes"],
  attributes: ["attributes"],
  has: ["keywords"],
  keywords: ["keywords"],
  pool: ["pools"],
  pools: ["pools"],
  ruleEntry: ["ruleEntries"],
  target: ["attributes", "skills", "testCategories"],
  test: ["testCategories"],
  threshold: ["pools"],
  to: ["ruleEntries", "testCategories", "conditions"],
  traits: ["keywords"],
  type: ["entityTypes"],
};

/** An id as words, for one no entry has. */
export const wordsOf = (id: string): string => {
  const words = id.replace(/[-_]+/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** The readable title of an entry, or its id as words where no entry has it. */
export type NameOf = (lists: readonly ListName[], id: string) => string;

/** A value as readable lines, for any shape an entry can hold. */
export function describe(value: unknown, nameOf: NameOf, key = ""): string {
  if (Array.isArray(value)) {
    return value.length ? value.map((item) => describe(item, nameOf, key)).join("\n") : "None";
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (value === null || value === undefined || value === "") return "None";
  const lists = Object.hasOwn(REFERS, key) ? REFERS[key] : undefined;
  const chosen = Object.hasOwn(CHOICES, key) ? CHOICES[key]?.find(([choice]) => choice === value) : undefined;
  if (chosen) return chosen[1];
  if (typeof value !== "object") return lists && typeof value === "string" ? nameOf(lists, value) : String(value);
  if (key === "edges") {
    const { type, to } = value as { type?: unknown; to?: unknown };
    const kind = EDGES.find(([choice]) => choice === type)?.[1] ?? String(type);
    return `${kind}: ${describe(to, nameOf, "to")}`;
  }
  // These maps are keyed by id, not by the name of a field.
  const keyed = key === "attributes" || key === "pools";
  return Object.entries(value)
    .map(([name, item]) => {
      const label = keyed && lists ? nameOf(lists, name) : fieldLabel(name);
      // The id of a condition's pool or attribute names what the object around it is called.
      const child = keyed ? "" : name === "id" && (key === "pool" || key === "attribute") ? key : name;
      return `${label}: ${describe(item, nameOf, child).replaceAll("\n", ", ")}`;
    })
    .join("; ");
}
