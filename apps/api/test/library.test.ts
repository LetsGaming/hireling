import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, expect, test } from "vitest";
import { buildApp } from "../src/app.js";
import { createSystemStore } from "../src/systems/store.js";
import { testDb } from "./helpers.js";
import { definition } from "./session-fixtures.js";

const rule = (id: string, over: object = {}) => ({
  id,
  title: id,
  audience: "player",
  summary: "Lantern words.",
  edges: [],
  ...over,
});

const own = [
  rule("open-rule", {
    title: "Open rule",
    page: 7,
    edges: [
      { type: "reference", to: "gm-part" },
      { type: "reference", to: "fen-part" },
      { type: "reference", to: "drying" },
    ],
  }),
  rule("drying", { title: "Drying off" }),
  rule("gm-part", { title: "GMSECRET cellar", audience: "gm" }),
  rule("fen-part", { title: "SETTINGSECRET fens", setting: true }),
  rule("gm-child", { title: "GMSECRET child", audience: "gm", parent: "open-rule" }),
  rule("fen-child", { title: "SETTINGSECRET child", setting: true, parent: "open-rule" }),
];
// The fixture's entries, which its conditions point at.
const entries = [...definition.ruleEntries, ...own];
const added = (response: { json(): unknown }) => ids(response).filter((id) => own.some((entry) => entry.id === id));

let app: FastifyInstance;
let db: Awaited<ReturnType<typeof testDb>>;

beforeEach(async () => {
  db = await testDb();
  app = await buildApp({ db });
  await createSystemStore(db).save({ ...definition, ruleEntries: entries });
});
afterEach(() => app.close());

const get = (url: string) => app.inject({ method: "GET", url: `/api/library/${url}` });
const ids = (response: { json(): unknown }) => (response.json() as { id: string }[]).map((hit) => hit.id);

test("needs no cookie, and shows no GM or setting entry before the warning is accepted", async () => {
  const roots = await get("emberdeep/rules");
  expect(roots.statusCode).toBe(200);
  expect(added(roots)).toEqual(["open-rule", "drying"]);
  expect(ids(await get("emberdeep/rules?q=lantern"))).toEqual(["drying", "open-rule"]);

  const entry = await get("emberdeep/rules/open-rule");
  expect(entry.json()).toMatchObject({ page: 7, sections: [], book: false });
  expect(entry.json().connected.map((c: { id: string }) => c.id)).toEqual(["drying"]);
  for (const response of [roots, entry, await get("emberdeep/rules?q=secret")]) {
    expect(response.body).not.toContain("SECRET");
  }
  expect((await get("emberdeep/rules/gm-part")).statusCode).toBe(404);
  expect((await get("emberdeep/rules/fen-part")).statusCode).toBe(404);
});

test("shows GM and setting entries once the warning is accepted", async () => {
  expect(added(await get("emberdeep/rules?warned=1"))).toEqual(["open-rule", "drying", "gm-part", "fen-part"]);
  const found = (await get("emberdeep/rules?q=secret&warned=1")).json() as { id: string; audience?: string }[];
  expect(found).toHaveLength(4);
  expect(found.filter((hit) => hit.audience === "gm").map((hit) => hit.id).sort()).toEqual(["gm-child", "gm-part"]);
  const entry = (await get("emberdeep/rules/open-rule?warned=1")).json();
  expect(entry.sections.map((s: { id: string }) => s.id)).toEqual(["gm-child", "fen-child"]);
  expect(entry.connected.map((c: { id: string }) => c.id)).toEqual(["drying", "gm-part", "fen-part"]);
  expect((await get("emberdeep/rules/gm-part?warned=1")).json()).toMatchObject({ audience: "gm" });
  expect((await get("emberdeep/rules/fen-part?warned=1")).statusCode).toBe(200);
});

test("shows the latest version as imported, without any campaign's changes", async () => {
  expect((await get("emberdeep/rules/drying")).json().title).toBe("Drying off");
  await createSystemStore(db).save({
    ...definition,
    ruleEntries: [...entries, rule("newer", { title: "Newer rule" })],
  });
  expect((await get("emberdeep/rules/newer")).statusCode).toBe(200);

  const campaign = crypto.randomUUID();
  await db.query(
    "INSERT INTO campaigns (id, name, system_id, definition_version, room_code) VALUES ($1, 'c', 'emberdeep', 1, 'ROOM01')",
    [campaign],
  );
  await db.query("INSERT INTO rule_overrides (campaign_id, entry_id, off, body) VALUES ($1, 'drying', true, $2)", [
    campaign,
    JSON.stringify({ title: "CAMPAIGNWORDS", summary: "CAMPAIGNWORDS", audience: "player" }),
  ]);
  const entry = await get("emberdeep/rules/drying?warned=1");
  expect(entry.body).not.toContain("CAMPAIGNWORDS");
  expect(entry.json()).not.toHaveProperty("off");
  expect((await get("emberdeep/rules?q=campaignwords")).json()).toEqual([]);
});

test("forgets a removed book, also when the next import gets its version number again", async () => {
  expect((await get("emberdeep/rules/drying")).statusCode).toBe(200);
  await db.query("DELETE FROM definitions WHERE system_id = 'emberdeep'");
  expect((await get("emberdeep/rules/drying")).statusCode).toBe(404);

  const hidden = entries.map((entry) => (entry.id === "drying" ? { ...entry, audience: "gm" } : entry));
  expect(await createSystemStore(db).save({ ...definition, ruleEntries: hidden })).toMatchObject({ version: 1 });
  expect((await get("emberdeep/rules/drying")).statusCode).toBe(404);

  // And when nothing was read in between.
  await db.query("DELETE FROM definitions WHERE system_id = 'emberdeep'");
  await createSystemStore(db).save({ ...definition, ruleEntries: entries });
  expect((await get("emberdeep/rules/drying")).statusCode).toBe(200);
});

test("answers an unknown book or entry with 404", async () => {
  expect((await get("nothing/rules")).statusCode).toBe(404);
  expect((await get("nothing/rules/drying")).statusCode).toBe(404);
  expect((await get("emberdeep/rules/nothing")).statusCode).toBe(404);
  expect((await get("%00/rules")).statusCode).toBe(404);
});

test("limits how often one address may ask", async () => {
  let last = 0;
  for (let asked = 0; asked <= 240; asked += 1) last = (await get("emberdeep/rules?q=lantern")).statusCode;
  expect(last).toBe(429);
});

test("lists the book as a tree, with hidden parts only after the warning", async () => {
  type Node = { id: string; audience?: string; children: Node[] };
  const tree = (await get("emberdeep/contents")).json() as { sections: Node[]; terms: Node[] };
  const open = tree.sections.find((node) => node.id === "open-rule");
  expect(open?.children).toEqual([]);
  expect(tree.terms.map((node) => node.id)).toContain("drying");
  expect(JSON.stringify(tree)).not.toContain("SECRET");

  const all = (await get("emberdeep/contents?warned=1")).json() as { sections: Node[]; terms: Node[] };
  const whole = all.sections.find((node) => node.id === "open-rule");
  expect(whole?.children.map((node) => [node.id, node.audience])).toEqual([["gm-child", "gm"], ["fen-child", undefined]]);
  expect((await get("nowhere/contents")).statusCode).toBe(404);
});

test("an entry brings the sections below it, and none the reader may not see", async () => {
  const closed = (await get("emberdeep/rules/open-rule")).json();
  expect(closed).toMatchObject({ parts: [], path: [], mentions: [{ id: "drying", title: "Drying off" }] });
  const open = (await get("emberdeep/rules/open-rule?warned=1")).json();
  expect(open.parts.map((part: { id: string }) => part.id)).toEqual(["gm-child", "fen-child"]);
  expect(open.parts[0]).toMatchObject({ depth: 1, pictures: [] });
  expect((await get("emberdeep/rules/gm-child?warned=1")).json().path).toEqual([{ id: "open-rule", title: "Open rule" }]);
});
