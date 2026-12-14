import type { SystemDefinition } from "@hireling/shared";
import { expect, test } from "vitest";
import { ruleView, searchRules } from "../src/lookup/rules.js";

const entry = (id: string, over: Partial<SystemDefinition["ruleEntries"][number]> = {}) => ({
  id,
  title: id,
  audience: "player" as const,
  summary: "",
  edges: [],
  ...over,
});
const entries = [
  entry("soaked", { title: "Soaked", summary: "Slows you.", edges: [{ type: "reference", to: "drying" }] }),
  entry("drying", { title: "Drying off", text: "Ends being soaked.", page: 4 }),
  entry("secret", { title: "Soaked cellar", audience: "gm", edges: [{ type: "modifies", to: "soaked" }] }),
];

test("finds every word anywhere in an entry, titles first, and hides GM entries from players", () => {
  expect(searchRules(entries, "SOAKED", false).map((h) => h.id)).toEqual(["soaked", "drying"]);
  expect(searchRules(entries, "soaked ends", false).map((h) => h.id)).toEqual(["drying"]);
  expect(searchRules(entries, "soaked", true).map((h) => h.id)).toEqual(["soaked", "secret", "drying"]);
  expect(searchRules(entries, "   ", false)).toEqual([]);
});

test("shows what an entry is connected to, without naming what the viewer may not see", () => {
  expect(ruleView(entries, "soaked", false)?.connected).toEqual([
    { type: "reference", direction: "to", id: "drying", title: "Drying off" },
  ]);
  expect(ruleView(entries, "soaked", true)?.connected).toContainEqual(
    { type: "modifies", direction: "from", id: "secret", title: "Soaked cellar" },
  );
  expect(ruleView(entries, "secret", false)).toBeNull();
});
