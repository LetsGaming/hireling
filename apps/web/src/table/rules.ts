import { plainText, type PublicDefinition } from "@hireling/shared";
import { request } from "../admin/api";
import { gmPeek, gmPeekHeaders } from "./gmPeek";
import { keyOf } from "./kept";
import { LOOKED_UP, uuid } from "./store";

export interface RuleText {
  title: string;
  summary: string;
  text?: string;
}

export type Audience = "player" | "gm";

export interface RuleHit {
  id: string;
  title: string;
  summary: string;
  page?: number;
  off?: true;
  unavailable?: true;
  changed?: true;
  added?: true;
  /** Sent to the GM only, and by the library once its warning is accepted. */
  audience?: Audience;
  /** The setting book or rule variant it comes from, or that rewords it. */
  source?: { kind: "setting" | "variant"; name: string; page: number };
}

type EdgeType = "reference" | "triggers" | "prerequisite" | "modifies";

export interface Named {
  id: string;
  title: string;
}

export interface Picture {
  id: string;
  width: number;
  height: number;
}

/** A section printed inside the entry above it. */
export interface RulePart extends RuleHit {
  depth: number;
  text?: string;
  mentions?: Named[];
  pictures?: Picture[];
}

export interface RuleView extends RuleHit {
  text?: string;
  original?: RuleText;
  /** Whether there is a book to open this entry's page in. */
  book?: boolean;
  partOf?: Named;
  /** Absent in a copy kept on the phone before the reader knew of them, as the four below. */
  path?: Named[];
  previous?: Named;
  next?: Named;
  parts?: RulePart[];
  mentions?: Named[];
  sections: Named[];
  connected: { type: EdgeType; direction: "to" | "from"; id: string; title: string }[];
  pictures?: Picture[];
}

export interface ContentsNode extends Named {
  audience?: Audience;
  page?: number;
  picture?: Picture;
  children: ContentsNode[];
}

export interface Contents {
  sections: ContentsNode[];
  terms: ContentsNode[];
}

const path = (id: string) => `/api/table/rules/${encodeURIComponent(id)}`;

export const rulesApi = {
  search: (query: string) =>
    request<RuleHit[]>("GET", `/api/table/rules?q=${encodeURIComponent(query)}`, { headers: gmPeekHeaders() }),
  entry: (id: string) => request<RuleView>("GET", path(id), { headers: gmPeekHeaders() }),
  contents: () => request<Contents>("GET", "/api/table/contents", { headers: gmPeekHeaders() }),
  setOff: (id: string, off: boolean) => request("PUT", path(id), { json: { off }, headers: gmPeekHeaders() }),
  write: (id: string, body: RuleText & { audience: Audience }) =>
    request("PUT", path(id), { json: { body }, headers: gmPeekHeaders() }),
  restore: (id: string) => request("DELETE", path(id), { headers: gmPeekHeaders() }),
};

/** An image is fetched by the browser itself, so the accepted warning goes in the address. */
export const picturePath = (id: string): string =>
  `/api/table/pictures/${encodeURIComponent(id)}${gmPeek.value ? `?peek=${encodeURIComponent(gmPeek.value.campaign)}` : ""}`;

export const rulePath = (id: string): string => `/rules/${encodeURIComponent(id)}`;

/** The server redirects to the page of the file that carries this printed page number. */
export const bookLink = (page: number): string => `/api/table/book?page=${page}`;

export const paragraphs = (text: string): string[] =>
  text
    .split(/\n\s*\n|\n(?=\d{1,2}[.:]\t)/)
    .map((part) => part.trim())
    .filter(Boolean);

const SUMMARY_LENGTH = 200;

/** The short answer for a text somebody wrote: its first paragraph, cut at a word. */
export function lead(text: string): string {
  const first = (paragraphs(plainText(text))[0] ?? "").replace(/\s+/g, " ");
  if (first.length <= SUMMARY_LENGTH) return first;
  const cut = first.slice(0, SUMMARY_LENGTH);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : SUMMARY_LENGTH)}…`;
}

/** An id for an added entry that no entry of the book can already hold. */
export function newRuleId(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug || "rule"}-${uuid().slice(0, 8)}`;
}

const RELATIONS: Record<EdgeType, Record<"to" | "from", string>> = {
  reference: { to: "", from: "" },
  prerequisite: { to: "Needed first", from: "Builds on this" },
  modifies: { to: "Changed by this", from: "Changes this" },
  triggers: { to: "Set off by this", from: "Sets this off" },
};

/** Each connected entry once, with how it relates. */
export function connections(view: RuleView): { id: string; title: string; hint: string }[] {
  const found = new Map<string, { id: string; title: string; hints: Set<string> }>();
  for (const { id, title, type, direction } of view.connected) {
    const entry = found.get(id) ?? { id, title, hints: new Set<string>() };
    const hint = RELATIONS[type][direction];
    if (hint) entry.hints.add(hint);
    found.set(id, entry);
  }
  return [...found.values()].map(({ id, title, hints }) => ({ id, title, hint: [...hints].join(", ") }));
}

/** The headings of an entry's page that its sections give, each by the id of its element. */
export function pageOutline(view: RuleView): Named[] {
  const parts = (view.parts ?? []).filter((part) => part.depth === 1);
  if (!parts.length) return [];
  return [
    ...parts.map((part) => ({ id: `part-${part.id}`, title: part.title })),
    ...(view.connected.length ? [{ id: "connected", title: "See also" }] : []),
  ];
}

/** The entry that explains a thing of the definition, found by its id or its name. */
export function entryOf(list: PublicDefinition["abilities"] | undefined, key: string | undefined): string | undefined {
  const lower = key?.toLowerCase();
  return list?.find((item) => item.id === key || item.label.toLowerCase() === lower)?.ruleEntry;
}

const RECENT = 5;

interface LookedUp {
  /** The seat and play session the list belongs to. */
  key: string;
  items: { id: string; title: string; entry?: RuleView }[];
}

export function lookedUp(key: string): LookedUp["items"] {
  try {
    const stored = JSON.parse(localStorage.getItem(keyOf(LOOKED_UP)) ?? "null") as LookedUp | null;
    return stored?.key === key ? stored.items : [];
  } catch {
    return [];
  }
}

function keep(key: string, items: LookedUp["items"]): void {
  try {
    localStorage.setItem(keyOf(LOOKED_UP), JSON.stringify({ key, items }));
  } catch {
    // A full store only costs the offline copy.
  }
}

/** The entry as it was read, kept so that it can be read again without a connection. */
export const cachedRule = (key: string, id: string): RuleView | undefined =>
  lookedUp(key).find((item) => item.id === id)?.entry;

export function noteLookedUp(key: string, id: string, title: string, entry?: RuleView): void {
  keep(key, [{ id, title, ...(entry ? { entry } : {}) }, ...lookedUp(key).filter((item) => item.id !== id)].slice(0, RECENT));
}

export function forgetLookedUp(key: string, id: string): void {
  keep(
    key,
    lookedUp(key).filter((item) => item.id !== id),
  );
}

/** Set by the Search button, so that the rules screen opens ready to type. */
export const search = { wanted: false };
