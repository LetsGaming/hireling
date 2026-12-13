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
  entityTypes: ["Entity type", "Entity types"],
  entities: ["Entity", "Entities"],
  cardFields: ["Card field", "Card fields"],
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
  const name = body["title"] ?? body["label"];
  return typeof name === "string" && name ? name : id;
}

export const matches = (entry: ReviewEntry, { list, confidence, status }: Filters) =>
  (!list || entry.list === list) &&
  (!confidence || entry.confidence === confidence) &&
  (!status || entry.status === status);

/** The next pending entry after `current` among `shown`, wrapping around. Both hold indexes into `entries`. */
export function nextPending(entries: ReviewEntry[], shown: number[], current: number): number | undefined {
  const ordered = [...shown.filter((i) => i > current), ...shown.filter((i) => i < current)];
  return ordered.find((i) => entries[i]?.status === "pending");
}

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

const word = (id: string) => new RegExp(`(?<![a-z0-9-])${id.replace(/[^a-z0-9-]/g, "")}(?![a-z0-9-])`, "g");

/** Indexes of the entries that validation messages name. */
export const namedIn = (messages: string[], entries: ReviewEntry[]): number[] =>
  entries.flatMap((entry, index) => (messages.some((m) => m.match(word(entry.id))) ? [index] : []));

export type FieldKind = "text" | "long" | "number" | "boolean" | "json" | "audience";

export interface Field {
  key: string;
  label: string;
  kind: FieldKind;
  value: string;
}

/** An entry's own page numbers are the ones printed in the book; `ReviewEntry.page` counts PDF pages. */
const LABELS: Record<string, string> = { page: "Printed page", pageEnd: "Last printed page" };

export function fieldLabel(key: string): string {
  if (LABELS[key]) return LABELS[key];
  const words = key.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const PROSE_KEYS: ReadonlySet<string> = new Set(["summary", "text"]);

function kindOf(key: string, value: unknown): FieldKind {
  if (key === "audience") return "audience";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  if (typeof value !== "string") return "json";
  return PROSE_KEYS.has(key) || value.length > 60 || value.includes("\n") ? "long" : "text";
}

export const toFields = (body: Record<string, unknown>): Field[] =>
  Object.entries(body)
    .filter(([key]) => key !== "id")
    .map(([key, value]) => {
      const kind = kindOf(key, value);
      return {
        key,
        label: fieldLabel(key),
        kind,
        value: kind === "json" ? JSON.stringify(value, null, 2) : String(value),
      };
    });

export type Parsed = { body: Record<string, unknown> } | { problem: string };

const shapeOf = (value: unknown) => (Array.isArray(value) ? "list" : value === null ? "null" : typeof value);

export function fromFields(original: Record<string, unknown>, fields: Field[]): Parsed {
  const body = { ...original };
  for (const { key, label, kind, value } of fields) {
    if (kind === "number") {
      if (!value.trim() || !Number.isFinite(Number(value))) return { problem: `${label}: enter a number.` };
      body[key] = Number(value);
    } else if (kind === "boolean") {
      body[key] = value === "true";
    } else if (kind === "json") {
      let parsed: unknown;
      try {
        parsed = JSON.parse(value);
      } catch {
        return { problem: `${label}: this is not valid JSON.` };
      }
      if (shapeOf(parsed) !== shapeOf(original[key])) {
        return { problem: `${label}: keep it a ${shapeOf(original[key])}.` };
      }
      body[key] = parsed;
    } else {
      body[key] = value;
    }
  }
  return { body };
}

/** A value as readable lines, for any shape an entry can hold. */
export function describe(value: unknown): string {
  if (Array.isArray(value)) return value.length ? value.map(describe).join("\n") : "None";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (value === null || value === undefined || value === "") return "None";
  if (typeof value !== "object") return String(value);
  return Object.entries(value)
    .map(([key, item]) => `${fieldLabel(key)}: ${describe(item).replaceAll("\n", ", ")}`)
    .join("; ");
}
