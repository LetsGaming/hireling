import type { SystemDefinition } from "@hireling/shared";
import { expect, test } from "vitest";
import { layered, ruleView, searchRules } from "../src/lookup/rules.js";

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
  expect(searchRules(entries, "soaked ends soaked", false).map((h) => h.id)).toEqual(["drying"]);
  expect(searchRules(entries, "soaked", true).map((h) => h.id)).toEqual(["soaked", "secret", "drying"]);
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

test("a campaign turns entries off, rewrites and adds them, and what depends on them greys out", () => {
  const chain = [
    entry("base"),
    entry("feat", { edges: [{ type: "prerequisite", to: "base" }] }),
    entry("boost", { edges: [{ type: "modifies", to: "feat" }] }),
    entry("aside", { summary: "Old words.", edges: [{ type: "reference", to: "base" }] }),
  ];
  const after = layered(chain, [
    { entry: "base", off: true },
    { entry: "aside", off: false, body: { title: "aside", summary: "House words.", audience: "player" } },
    { entry: "new-one", off: false, body: { title: "Table rule", summary: "Ours.", audience: "player" } },
  ]);
  const state = Object.fromEntries(searchRules(after, "a", true).map((h) => [h.id, h]));
  expect(ruleView(after, "feat", true)?.unavailable).toBe(true);
  expect(ruleView(after, "boost", true)?.unavailable).toBe(true);
  expect(state["aside"]?.unavailable).toBeUndefined();
  expect(ruleView(after, "aside", true)).toMatchObject({ summary: "House words.", original: { summary: "Old words." } });
  expect(ruleView(after, "new-one", false)).toMatchObject({ added: true, title: "Table rule" });
  expect(chain[0]).not.toHaveProperty("off");
});

test("opening a GM entry to players does not hand them the book's GM wording", () => {
  const hidden = [entry("cellar", { audience: "gm", summary: "GM words.", text: "GM text." })];
  const open = layered(hidden, [
    { entry: "cellar", off: false, body: { title: "cellar", summary: "For you.", audience: "player" } },
  ]);
  const seen = ruleView(open, "cellar", false);
  expect(seen).toMatchObject({ summary: "For you." });
  expect(JSON.stringify(seen)).not.toContain("GM ");
  expect(ruleView(open, "cellar", true)?.original).toEqual({ title: "cellar", summary: "GM words.", text: "GM text." });
});

test("a section names the one it is part of and the sections in it", () => {
  const book = [entry("traits"), entry("guard", { parent: "traits" }), entry("hidden", { parent: "traits", audience: "gm" })];
  expect(ruleView(book, "traits", false)?.sections).toEqual([{ id: "guard", title: "guard" }]);
  expect(ruleView(book, "guard", false)?.partOf).toEqual({ id: "traits", title: "traits" });
  expect(ruleView(book, "traits", true)?.sections).toHaveLength(2);
});

test("with nothing asked, lists what the book begins with", () => {
  const book = [entry("b"), entry("a"), entry("inside", { parent: "a" }), entry("gm-part", { audience: "gm" })];
  expect(searchRules(book, "", false).map((h) => h.id)).toEqual(["b", "a"]);
});

test("the section named exactly as asked comes first, then names that begin with it", () => {
  const book = [entry("b", { title: "Armour and Guard" }), entry("c", { title: "Guard Duty" }), entry("a", { title: "Guard" })];
  expect(searchRules(book, "guard", false).map((h) => h.title)).toEqual(["Guard", "Guard Duty", "Armour and Guard"]);
});

test("a straight apostrophe finds a curly one, and the reverse", () => {
  const book = [entry("curly", { title: "They Don\u2019t Stack" }), entry("straight", { title: "Game Master's screen" })];
  expect(searchRules(book, "don't", false).map((h) => h.id)).toEqual(["curly"]);
  expect(searchRules(book, "master\u2019s", false).map((h) => h.id)).toEqual(["straight"]);
  expect(searchRules(book, "they don't stack", false).map((h) => h.id)).toEqual(["curly"]);
});

test("search reads the words of a text, not its marks", () => {
  const marked = [entry("vow", { text: "**Keyword:** WARDEN\n\n| Name | Harm |\n| --- | --- |\n| Sling | 3 |" })];
  expect(searchRules(marked, "keyword: warden", false).map((h) => h.id)).toEqual(["vow"]);
  expect(searchRules(marked, "sling 3", false).map((h) => h.id)).toEqual(["vow"]);
  expect(searchRules(marked, "**", false)).toEqual([]);
});
