import fragment from "../../../fixtures/systems/d20-fragment.json" with { type: "json" };
import type { Confidence, ListName, ReviewEntry } from "../src/admin/entries.ts";

const DOUBT: Record<string, { confidence: Confidence; reason: string; page: number }> = {
  "entities/marsh-wight": { confidence: "low", reason: "statblock split over two columns", page: 5 },
  "ruleEntries/frightened": { confidence: "check", reason: "runs across a column", page: 2 },
};
const ORDER: Record<Confidence, number> = { low: 0, check: 1, high: 2 };

/** The entries as the API returns them without `revealGm`, in its order. */
export function reviewEntries(): ReviewEntry[] {
  const lists = Object.entries(fragment as Record<string, unknown>).flatMap(([list, items]) =>
    // The review screens have no goal tables yet.
    Array.isArray(items) && list !== "goalTables" ? [[list, items as { id: string }[]] as const] : [],
  );
  return lists
    .flatMap(([list, items]) =>
      items.map((item) => {
        const body = item as Record<string, unknown> & { id: string };
        const gm = body["audience"] === "gm";
        const doubt = DOUBT[`${list}/${item.id}`];
        return {
          list: list as ListName,
          id: item.id,
          confidence: doubt?.confidence ?? ("high" as const),
          reason: gm ? null : (doubt?.reason ?? null),
          page: gm ? null : (doubt?.page ?? (typeof body["page"] === "number" ? body["page"] : null)),
          audience: gm ? ("gm" as const) : ("player" as const),
          status: "pending" as const,
          edited: false,
          body: gm ? null : body,
        };
      }),
    )
    .sort((a, b) => ORDER[a.confidence] - ORDER[b.confidence]);
}

export const gmBody = fragment.entities[0] as Record<string, unknown>;

export const steps = (...states: ("queued" | "running" | "done" | "failed")[]) =>
  ["Read the pages", "Find headings", "Read tables", "Collect terms", "Build the draft"].map((label, i) => ({
    id: `step-${i + 1}`,
    label,
    state: states[i] ?? "queued",
  }));

/** What the server answers after reading two sheets: names, matches and warnings only. */
export const sheetImport = {
  id: "i1",
  characters: [
    {
      index: 0,
      name: "Wren",
      matches: [
        {
          kind: "ability",
          index: 0,
          label: "Lamp Vow",
          confidence: 0.5,
          suggestions: [{ id: "lamplight-ward", label: "Lamplight Ward", confidence: 0.5 }],
        },
        { kind: "item", index: 0, label: "Lantern", id: "lantern", confidence: 1, suggestions: [] },
      ],
      warnings: [{ field: "portrait", message: "The sheet has no portrait." }],
    },
    { index: 1, name: "Osk", matches: [], warnings: [] },
  ],
};
