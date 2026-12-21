import type { SystemDefinition } from "@hireling/shared";
import { expect, test } from "vitest";
import { contents, layered, ruleView, searchRules } from "../src/lookup/rules.js";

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

const link = (to: string, type: "reference" | "modifies" = "reference") => ({ type, to });
const connectedOf = (book: Parameters<typeof ruleView>[0], gm = false) => [
  ...new Set(ruleView(book, "here", gm)?.connected.map((c) => c.id)),
];

test("connected entries come likeliest first: kind of link, both directions, mentions, section", () => {
  const book = [
    entry("here", {
      parent: "part",
      text: "Named first, then Often, often and often again.",
      edges: [link("plain"), link("named"), link("often"), link("typed", "modifies"), link("both"), link("near")],
    }),
    entry("plain"),
    entry("named"),
    entry("often"),
    entry("typed"),
    entry("both", { edges: [link("here")] }),
    entry("near", { parent: "part" }),
    entry("part"),
  ];
  expect(connectedOf(book)).toEqual(["often", "typed", "both", "named", "near", "plain"]);
});

test("what nearly everything links to sinks, ties go by title, and hidden entries have no say", () => {
  const book = [
    entry("here", { edges: [link("common"), link("b"), link("a")] }),
    entry("common"),
    entry("b"),
    entry("a"),
  ];
  const crowd = ["c1", "c2", "c3"].map((id) => entry(id, { edges: [link("common")] }));
  expect(connectedOf([...book, ...crowd])).toEqual(["a", "b", "common"]);
  const hidden = ["g1", "g2", "g3"].map((id) => entry(id, { audience: "gm", edges: [link("a"), link("here")] }));
  expect(connectedOf([...book, ...crowd, ...hidden])).toEqual(["a", "b", "common"]);
});

test("ranks hundreds of connections of a long entry without holding the server up", () => {
  const ids = Array.from({ length: 600 }, (_, at) => `rule${at}`);
  const book = [
    entry("here", { text: "rule1 and more words. ".repeat(20_000), edges: ids.map((id) => link(id)) }),
    ...ids.map((id) => entry(id, { edges: [link("here")] })),
  ];
  const start = performance.now();
  for (let view = 0; view < 5; view++) expect(connectedOf(book)).toHaveLength(600);
  expect(performance.now() - start).toBeLessThan(1500);
  expect(connectedOf(book)[0]).toBe("rule1");
});

test("a common term is not led by the many entries that require or change it", () => {
  const rows = ["11 Row", "12 Row", "13 Row"].map((id) => entry(id, { edges: [link("here", "modifies")] }));
  const book = [
    entry("here", { edges: [link("asked", "modifies"), link("plain")] }),
    entry("asked"),
    entry("plain"),
    ...rows,
    entry("Sturdy rule", { edges: [link("here")] }),
    entry("citing", { edges: [link("Sturdy rule")] }),
  ];
  expect(connectedOf(book)).toEqual(["asked", "plain", "Sturdy rule", "11 Row", "12 Row", "13 Row"]);
});

test("a second spelling of a name leaves the first places to other entries", () => {
  const ids = ["a1", "a2", "b", "c", "d", "e"];
  const titles = ["Ward", "WARD", "Wick", "Wode", "Wren", "Wyrm"];
  const book = [
    entry("here", { edges: ids.map((id) => link(id)) }),
    ...ids.map((id, at) => entry(id, { title: titles[at] ?? id })),
  ];
  expect(connectedOf(book)).toEqual(["a1", "b", "c", "d", "e", "a2"]);
});

const book = [
  entry("one", { title: "One", page: 1 }),
  entry("one-a", { title: "One A", parent: "one", page: 1, text: "Names Two.", edges: [{ type: "reference", to: "two" }] }),
  entry("one-a-i", { title: "One A i", parent: "one-a", page: 2 }),
  entry("one-b", { title: "One B", parent: "one", page: 3, audience: "gm" }),
  entry("one-c", { title: "One C", parent: "one", page: 3 }),
  entry("two", { title: "Two", page: 4 }),
  entry("under-secret", { title: "Under secret", parent: "one-b", page: 3 }),
  entry("zeal", { title: "Zeal" }),
  entry("ardour", { title: "Ardour" }),
];

test("the contents are the book as a tree, with loose terms by name and nothing hidden", () => {
  const shape = (nodes: ReturnType<typeof contents>["sections"]): unknown[] =>
    nodes.map((node) => (node.children.length ? [node.id, shape(node.children)] : node.id));
  const player = contents(book, false);
  expect(shape(player.sections)).toEqual([["one", [["one-a", ["one-a-i"]], "one-c"]], "two", "under-secret"]);
  expect(player.terms.map((node) => node.id)).toEqual(["ardour", "zeal"]);
  expect(JSON.stringify(player)).not.toContain("one-b");
  const gm = contents(book, true);
  expect(shape(gm.sections)).toEqual([["one", [["one-a", ["one-a-i"]], ["one-b", ["under-secret"]], "one-c"]], "two"]);
  expect(gm.sections[0]?.children[1]).toMatchObject({ audience: "gm" });
});

test("an entry knows its path and its neighbours, and steps over what the viewer may not see", () => {
  expect(ruleView(book, "one-a-i", false)).toMatchObject({
    path: [{ id: "one", title: "One" }, { id: "one-a", title: "One A" }],
    previous: { id: "one-a" },
    next: { id: "one-c" },
  });
  expect(ruleView(book, "one-a", false)).toMatchObject({ previous: { id: "one" }, next: { id: "one-c" } });
  expect(ruleView(book, "one-a", true)?.next).toEqual({ id: "one-b", title: "One B" });
  expect(ruleView(book, "one-c", false)?.next).toEqual({ id: "two", title: "Two" });
  const term = ruleView(book, "zeal", false);
  expect(term?.path).toEqual([]);
  expect(term).not.toHaveProperty("previous");
  expect(term).not.toHaveProperty("next");
});

test("an entry carries the sections below it and what each text names", () => {
  const view = ruleView(book, "one", false);
  expect(view?.parts.map(({ id, depth }) => [id, depth])).toEqual([["one-a", 1], ["one-a-i", 2], ["one-c", 1]]);
  expect(view?.parts[0]).toMatchObject({ text: "Names Two.", mentions: [{ id: "two", title: "Two" }] });
  expect(ruleView(book, "one-a", false)?.mentions).toEqual([{ id: "two", title: "Two" }]);
});

test("too much below an entry is listed, not printed", () => {
  const many = [entry("top", { page: 1 }), ...Array.from({ length: 41 }, (_, at) => entry(`s${at}`, { parent: "top", page: 1 }))];
  expect(ruleView(many, "top", false)).toMatchObject({ parts: [] });
  expect(ruleView(many, "top", false)?.sections).toHaveLength(41);
  const long = [entry("top", { page: 1 }), entry("s", { parent: "top", page: 1, text: "x".repeat(30001) })];
  expect(ruleView(long, "top", false)?.parts).toEqual([]);
});

test("sections that name each other as parent do not hold the server up", () => {
  const ring = [
    entry("a", { parent: "b", page: 1 }),
    entry("b", { parent: "a", page: 1 }),
    entry("c", { parent: "a", page: 2 }),
  ];
  expect(ruleView(ring, "c", false)?.path.map((step) => step.id)).toEqual(["b", "a"]);
  expect(ruleView(ring, "a", false)?.parts.length).toBeLessThanOrEqual(40);
  expect(contents(ring, false).sections).toEqual([]);
});
