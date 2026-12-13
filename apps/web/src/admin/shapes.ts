/** The structured values an entry can hold that are edited as rows instead of as code. */
export interface Column {
  key: string;
  label: string;
  type?: "number" | "choice";
  choices?: readonly (readonly [value: string, label: string])[];
  optional?: boolean;
}

export interface Shape {
  /** `list` holds plain strings, `records` holds objects, `map` is an object keyed by its first column. */
  kind: "list" | "records" | "map";
  /** What one row is called. */
  item: string;
  columns: Column[];
  /** For a `map` whose values are objects with the other columns as their keys. */
  nested?: boolean;
}

export type Row = Record<string, string>;

const EDGES = [
  ["reference", "Refers to"],
  ["triggers", "Triggers"],
  ["prerequisite", "Needs"],
  ["modifies", "Changes"],
] as const;
const OUTCOMES = [
  ["passed", "Passed"],
  ["failed", "Failed"],
] as const;

const list = (item: string, label: string, choices?: Column["choices"]): Shape => ({
  kind: "list",
  item,
  columns: [{ key: "value", label, ...(choices ? { type: "choice", choices } : {}) }],
});

const LISTS: Record<string, Shape> = {
  keywords: list("keyword", "Keyword id"),
  traits: list("trait", "Keyword id"),
  attributes: list("attribute", "Attribute id"),
  pools: list("pool", "Pool id"),
  outcomes: list("outcome", "Outcome", OUTCOMES),
};

const RECORDS: Record<string, Shape> = {
  edges: {
    kind: "records",
    item: "link",
    columns: [
      { key: "type", label: "Kind of link", type: "choice", choices: EDGES },
      { key: "to", label: "Points to" },
    ],
  },
  modifiers: {
    kind: "records",
    item: "modifier",
    columns: [
      { key: "target", label: "Changes" },
      { key: "value", label: "By", type: "number" },
    ],
  },
  thresholds: {
    kind: "records",
    item: "threshold",
    columns: [
      { key: "above", label: "Above", type: "number" },
      { key: "label", label: "Name" },
      { key: "ruleEntry", label: "Rule entry id", optional: true },
    ],
  },
};

const MAPS: Record<string, Shape> = {
  attributes: {
    kind: "map",
    item: "attribute",
    columns: [
      { key: "name", label: "Attribute id" },
      { key: "value", label: "Score", type: "number" },
    ],
  },
  pools: {
    kind: "map",
    item: "pool",
    nested: true,
    columns: [
      { key: "name", label: "Pool id" },
      { key: "max", label: "Maximum", type: "number" },
    ],
  },
  stats: {
    kind: "map",
    item: "stat",
    columns: [
      { key: "name", label: "Name" },
      { key: "value", label: "Value" },
    ],
  },
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function fits(value: unknown, column: Column): boolean {
  if (value === undefined) return !!column.optional;
  if (column.type === "number") return typeof value === "number";
  return typeof value === "string" && (!column.choices || column.choices.some(([choice]) => choice === value));
}

const fitsRecord = (value: unknown, columns: Column[]) =>
  isObject(value) &&
  Object.keys(value).every((key) => columns.some((column) => column.key === key)) &&
  columns.every((column) => fits(value[column.key], column));

const record = (value: unknown): Row =>
  Object.fromEntries(Object.entries(value as object).map(([key, item]) => [key, String(item)]));

/** The shape and rows of a value, or null when only code can express it. */
export function asRows(key: string, value: unknown): { shape: Shape; rows: Row[] } | null {
  const own = (shapes: Record<string, Shape>) => (Object.hasOwn(shapes, key) ? shapes[key] : undefined);
  if (Array.isArray(value)) {
    const plain = own(LISTS);
    if (plain && value.every((item) => plain.columns.every((column) => fits(item, column)))) {
      return { shape: plain, rows: value.map((item) => ({ value: String(item) })) };
    }
    const records = own(RECORDS);
    if (records && value.every((item) => fitsRecord(item, records.columns))) {
      return { shape: records, rows: value.map(record) };
    }
    return null;
  }
  const shape = own(MAPS);
  if (!shape || !isObject(value)) return null;
  const columns = shape.columns.slice(1);
  const entries = Object.entries(value);
  const known = entries.every(([, item]) =>
    shape.nested ? fitsRecord(item, columns) : columns.every((column) => fits(item, column)),
  );
  if (!known) return null;
  return {
    shape,
    rows: entries.map(([name, item]) => ({ name, ...(shape.nested ? record(item) : { value: String(item) }) })),
  };
}

export type FromRows = { value: unknown } | { row: number; column: Column; problem: string };

export function fromRows({ kind, columns, nested }: Shape, rows: Row[]): FromRows {
  const names = new Set<string>();
  const [first = { key: "name", label: "Name" }] = columns;
  const items: Record<string, unknown>[] = [];
  for (const [index, row] of rows.entries()) {
    const item: Record<string, unknown> = {};
    for (const column of columns) {
      const text = (row[column.key] ?? "").trim();
      const fail = (problem: string) => ({ row: index, column, problem });
      if (!text) {
        if (column.optional) continue;
        return fail("enter a value.");
      }
      if (column.type === "number" && !Number.isFinite(Number(text))) return fail("enter a number.");
      item[column.key] = column.type === "number" ? Number(text) : text;
    }
    if (kind === "map") {
      const name = item["name"] as string;
      if (names.has(name)) return { row: index, column: first, problem: "this is listed twice." };
      names.add(name);
    }
    items.push(item);
  }
  if (kind === "list") return { value: items.map((item) => item["value"]) };
  if (kind === "records") return { value: items };
  return {
    value: Object.fromEntries(items.map(({ name, ...rest }) => [name as string, nested ? rest : rest["value"]])),
  };
}
