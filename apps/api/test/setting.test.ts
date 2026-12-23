import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SystemDefinition } from "@hireling/shared";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, expect, test } from "vitest";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import type { Db } from "../src/db/db.js";
import type { Importer, ImportDraft, ImportJob } from "../src/imports/client.js";
import { testDb } from "./helpers.js";

const fragment: SystemDefinition = JSON.parse(
  readFileSync(new URL("../../../fixtures/systems/d20-fragment.json", import.meta.url), "utf8"),
);

const lore = (id: string, title: string, over: Partial<SystemDefinition["ruleEntries"][number]> = {}) => ({
  id,
  title,
  audience: "player" as const,
  setting: true as const,
  summary: `${title} hidden lore.`,
  text: `${title} hidden lore.`,
  page: 3,
  edges: [],
  ...over,
});

const unmarked = <T extends object>(entry: T): Omit<T, "setting"> => {
  const rest = { ...entry } as T & { setting?: true };
  delete rest.setting;
  return rest;
};

/** A book whose setting chapter holds a section, one inside it, and links in both directions. */
function book(marked: boolean): SystemDefinition {
  const entries = [
    ...fragment.ruleEntries.map((entry) =>
      entry.id === "frightened" ? { ...entry, edges: [{ type: "reference" as const, to: "marsh" }] } : entry,
    ),
    lore("marsh", "Marsh", { edges: [{ type: "modifies", to: "frightened" }] }),
    lore("tollgate", "Tollgate", { parent: "marsh", edges: [{ type: "reference", to: "saving-throw-rule" }] }),
    lore("bog-secret", "Bog secret", { audience: "gm" }),
  ];
  return {
    ...fragment,
    conditions: fragment.conditions.map((condition) => ({ ...condition, ruleEntry: "marsh" })),
    pools: fragment.pools.map((pool, i) => (i === 0 ? { ...pool, ruleEntry: "tollgate" } : pool)),
    ruleEntries: marked ? entries : entries.map(unmarked),
    items: [
      { id: "warhook", label: "Warhook", kind: "weapon-melee", traits: [], stats: { Damage: "1d8" }, skill: "climb" },
      { id: "fen-blade", label: "Fen blade", traits: [], stats: { Damage: "1d4" }, ...(marked ? { setting: true as const } : {}) },
      { id: "bog-knife", label: "Bog knife", traits: [], stats: { Damage: "1d6" }, ruleEntry: "bog-secret" },
    ],
  };
}

const LISTS = Object.keys(fragment).filter((key) => key !== "system" && key !== "goal") as (keyof Omit<SystemDefinition, "system" | "goal">)[];
const draftOf = (definition: SystemDefinition): ImportDraft => ({
  definition: definition as unknown as ImportDraft["definition"],
  entries: LISTS.flatMap((list) =>
    (definition[list] ?? []).map(({ id }) => ({ list_name: list, id, confidence: "high" as const })),
  ),
  missing_goal_values: [],
  pictures: [],
  public_images: false,
});

const job: ImportJob = { id: "j1", profile: "synthetic", status: "done", steps: [] };
let db: Db;
let app: FastifyInstance;
let dataDir: string;
let admin: string;
/** What the next import brings. */
let brings: { marked: boolean; withoutSetting: boolean; definition?: SystemDefinition };

const importer: Importer = {
  profiles: async () => [],
  sheetProfiles: async () => [],
  sheets: async () => ({ characters: [] }),
  adventureProfiles: async () => [],
  adventure: async () => ({ audience: "gm", title: "", scenes: [] }),
  referenceProfiles: async () => [],
  reference: async () => ({ kind: "setting", sections: [] }),
  createJob: async () => ({ ...job, status: "queued" }),
  checkProfile: async () => ({ id: "own", name: "Own" }),
  job: async () => job,
  draft: async () => draftOf(brings.definition ?? book(brings.marked)),
  remove: async () => undefined,
  playerEdition: async (_id, target) => {
    await writeFile(target, "%PDF-1.7 players");
    return true;
  },
  picture: async () => false,
  playerEditionWithoutSetting: async (_id, target) => {
    if (brings.withoutSetting) await writeFile(target, "%PDF-1.7 closed");
    return brings.withoutSetting;
  },
};

beforeEach(async () => {
  brings = { marked: true, withoutSetting: true };
  db = await testDb();
  dataDir = await mkdtemp(join(tmpdir(), "hireling-"));
  app = await buildApp({ db, imports: { importer, dataDir } });
  const auth = createAdminAuth(db);
  admin = `hireling_admin=${(await auth.claim((await auth.issueSetupCode()) ?? "", "correct horse battery"))?.session}`;
});
afterEach(() => rm(dataDir, { recursive: true, force: true }));

const call = (method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: object, cookie = admin) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });

async function upload(): Promise<string> {
  const body = [
    '--b\r\nContent-Disposition: form-data; name="profile"\r\n\r\nsynthetic\r\n',
    '--b\r\nContent-Disposition: form-data; name="file"; filename="book.pdf"\r\n',
    "Content-Type: application/pdf\r\n\r\n%PDF-1.7 full\r\n--b--\r\n",
  ].join("");
  const sent = await app.inject({
    method: "POST",
    url: "/api/admin/imports",
    headers: { cookie: admin, "content-type": "multipart/form-data; boundary=b" },
    payload: body,
  });
  const base = `/api/admin/imports/${sent.json().id as string}`;
  await call("GET", base);
  return base;
}

async function save(base: string): Promise<string> {
  for (const step of ["accept-high", "accept-gm-unseen", "accept-rest"]) await call("POST", `${base}/${step}`);
  return ((await call("POST", `${base}/seed`)).json() as { systemId: string }).systemId;
}

/** A campaign with one player and one GM phone. */
async function table() {
  const systemId = await save(await upload());
  const made = await call("POST", "/api/campaigns", { name: "Reading", systemId, password: "the lantern road" });
  const device = (response: typeof made) =>
    `hireling_table=${response.cookies.find((c) => c.name === "hireling_table")?.value}`;
  const gm = device(made);
  await call("POST", "/api/table/claim", { playerName: "Gwen", gm: true }, gm);
  const id = made.json().id as string;
  const { roomCode } = (await call("GET", `/api/admin/campaigns/${id}`)).json() as { roomCode: string };
  const player = device(await call("POST", "/api/join", { roomCode }, ""));
  return { id, gm, player };
}

const close = (id: string, open = false, cookie = admin) =>
  call("PUT", `/api/admin/campaigns/${id}/setting`, { open }, cookie);

const HIDDEN = /marsh|tollgate|hidden lore/i;
const get = async (url: string, cookie: string) => call("GET", url, undefined, cookie);

test("players read the setting chapter until the admin closes it", async () => {
  const { id, player } = await table();
  expect((await get("/api/table/rules/marsh", player)).statusCode).toBe(200);
  expect((await get("/api/table/book", player)).body).toBe("%PDF-1.7 players");
  expect((await call("GET", `/api/admin/campaigns/${id}`)).json().setting).toEqual({
    open: true,
    known: true,
    book: true,
  });
});

test("closed, no route tells a player anything of the setting chapter", async () => {
  const { id, player, gm } = await table();
  // Rewritten before the switch, so that there is an "original" to ask for.
  await call("PUT", "/api/table/rules/marsh", { body: { title: "Marsh", summary: "House words.", audience: "player" } }, gm);
  await call("PUT", "/api/table/rules/tollgate", { off: true }, gm);
  expect((await close(id)).statusCode).toBe(204);

  for (const query of ["", "?q=marsh", "?q=tollgate", "?q=hidden%20lore", "?q=house", "?q=a"]) {
    const found = await get(`/api/table/rules${query}`, player);
    expect(found.statusCode).toBe(200);
    expect(found.body, query).not.toMatch(HIDDEN);
  }
  const unknown = await get("/api/table/rules/nothing", player);
  for (const entry of ["marsh", "tollgate"]) {
    const asked = await get(`/api/table/rules/${entry}`, player);
    expect([asked.statusCode, asked.body]).toEqual([unknown.statusCode, unknown.body]);
  }
  for (const entry of ["frightened", "saving-throw-rule"]) {
    const view = await get(`/api/table/rules/${entry}`, player);
    expect(view.statusCode).toBe(200);
    expect(view.body, entry).not.toMatch(HIDDEN);
  }
  const definition = await get("/api/table/definition", player);
  expect(definition.body).not.toMatch(HIDDEN);
  // A table's numbers come with the item. An item of the closed chapter does not come at all.
  // Of an item whose section only the game master reads, only the name arrives.
  expect(definition.json().items).toEqual([
    { id: "warhook", label: "Warhook", kind: "weapon-melee", stats: { Damage: "1d8" }, skill: "climb" },
    { id: "bog-knife", label: "Bog knife" },
  ]);
  expect((await get("/api/table/definition", gm)).body).toContain('"Damage":"1d6"');
  for (const url of ["/api/table", "/api/table/assets?q=a", "/api/table/journal"]) {
    expect((await get(url, player)).body, url).not.toMatch(HIDDEN);
  }
  expect((await get("/api/table/book", player)).body).toBe("%PDF-1.7 closed");
  expect((await get("/api/table/book?page=3", player)).headers["location"]).toMatch(/^\/api\/table\/book#page=\d+$/);

  // Neither a player nor an admin cookie on a player's phone changes what that phone reads.
  expect((await call("PUT", "/api/table/rules/marsh", { off: false }, player)).statusCode).toBe(403);
  expect((await call("DELETE", "/api/table/rules/marsh", undefined, player)).statusCode).toBe(403);
  expect((await close(id, true, player)).statusCode).toBe(401);
  expect((await get("/api/table/rules/marsh", `${player}; ${admin}`)).statusCode).toBe(404);
  expect((await get(`/api/admin/campaigns/${id}`, player)).statusCode).toBe(401);
});

test("closed, the GM still reads all of it, and a phone that leaves the seat does not", async () => {
  const { id, gm } = await table();
  await close(id);
  expect((await get("/api/table/rules/marsh", gm)).statusCode).toBe(200);
  expect((await get("/api/table/rules?q=tollgate", gm)).body).toMatch(/Tollgate/);
  expect((await get("/api/table/definition", gm)).body).toContain('"ruleEntry":"marsh"');
  expect((await get("/api/table/book", gm)).body).toBe("%PDF-1.7 players");
  expect((await get("/api/table/rules/marsh", gm)).json().book).toBe(true);

  await call("POST", "/api/table/leave", {}, gm);
  expect((await get("/api/table/rules/marsh", gm)).statusCode).toBe(404);
  expect((await get("/api/table/book", gm)).body).toBe("%PDF-1.7 closed");
});

test("serves no book at all when there is none without the chapter", async () => {
  brings.withoutSetting = false;
  const { id, player, gm } = await table();
  expect((await call("GET", `/api/admin/campaigns/${id}`)).json().setting).toMatchObject({ known: true, book: false });
  expect((await close(id)).statusCode).toBe(204);
  expect((await get("/api/table/book", player)).statusCode).toBe(404);
  expect((await get("/api/table/book?page=3", player)).statusCode).toBe(404);
  expect((await get("/api/table/rules/frightened", player)).json().book).toBe(false);
  expect((await get("/api/table/book", gm)).statusCode).toBe(200);
});

test("a book that does not say which part it is cannot be closed, and nothing of it is hidden", async () => {
  brings = { marked: false, withoutSetting: false };
  const { id, player } = await table();
  expect((await call("GET", `/api/admin/campaigns/${id}`)).json().setting).toEqual({
    open: true,
    known: false,
    book: false,
  });
  expect((await close(id)).statusCode).toBe(409);
  expect((await get("/api/table/rules/marsh", player)).statusCode).toBe(200);
});

test("a closed campaign does not move to a version that would open the chapter again", async () => {
  const { id, player } = await table();
  await close(id);
  brings = { marked: false, withoutSetting: false };
  await save(await upload());
  expect((await call("POST", `/api/admin/campaigns/${id}/update`)).statusCode).toBe(409);
  expect((await get("/api/table/rules/marsh", player)).statusCode).toBe(404);

  await close(id, true);
  expect((await call("POST", `/api/admin/campaigns/${id}/update`)).statusCode).toBe(200);
});

test("no edit, old or new, takes the mark off an entry or puts it on one", async () => {
  brings.marked = false;
  const before = await upload();
  // An edit made before the importer marked anything is applied again to the next import.
  const edit = { title: "Marsh", audience: "player", summary: "Reviewed.", edges: [] };
  await call("PUT", `${before}/entries/ruleEntries/marsh`, edit);

  brings.marked = true;
  const base = await upload();
  const stored = async (entry: string) =>
    (await call("GET", `${base}/entries/ruleEntries/${entry}`)).json().body as { setting?: boolean; summary: string };
  expect(await stored("marsh")).toMatchObject({ setting: true, summary: "Reviewed." });
  await call("PUT", `${base}/entries/ruleEntries/marsh`, edit);
  expect((await stored("marsh")).setting).toBe(true);
  await call("PUT", `${base}/entries/ruleEntries/frightened`, { ...edit, title: "Frightened", setting: true });
  expect((await stored("frightened")).setting).toBeUndefined();
});

test("removing an import removes the copy without the chapter too", async () => {
  const base = await upload();
  expect(await readdir(dataDir)).toHaveLength(3);
  await call("DELETE", base);
  expect(await readdir(dataDir)).toEqual([]);
});

/** Imports the book as given and moves the campaign to it. */
async function upgrade(id: string, definition: SystemDefinition): Promise<void> {
  brings = { marked: true, withoutSetting: true, definition };
  await save(await upload());
  expect((await call("POST", `/api/admin/campaigns/${id}/update`)).statusCode).toBe(200);
}

test("closed, a rewritten section stays hidden after a newer book drops the original", async () => {
  const { id, player, gm } = await table();
  const rewrite = { body: { title: "Marsh rewritten", audience: "player", summary: "Rewritten lore." } };
  expect((await call("PUT", "/api/table/rules/marsh", rewrite, gm)).statusCode).toBe(204);
  await close(id);
  await upgrade(id, { ...book(true), ruleEntries: book(true).ruleEntries.filter((entry) => entry.id !== "marsh") });
  expect((await get("/api/table/rules/marsh", player)).statusCode).toBe(404);
  expect((await get("/api/table/rules?q=rewritten", player)).body).not.toContain("Rewritten");
  expect((await get("/api/table/rules/marsh", gm)).statusCode).toBe(200);
});

test("closed, items, abilities and keywords of the chapter are not offered to players", async () => {
  const { id, player, gm } = await table();
  const base = book(true);
  await close(id);
  await upgrade(id, {
    ...base,
    keywords: [...base.keywords, { id: "mirefolk", label: "Mirefolk", setting: true }],
    abilities: [...base.abilities, { id: "mire-step", label: "Mire Step", triggers: [], setting: true }],
    items: [...base.items, { id: "eel-spear", label: "Eel Spear", kind: "weapon", traits: [], stats: {}, setting: true }],
  });
  for (const name of ["Mirefolk", "Mire Step", "Eel Spear"]) {
    expect((await get("/api/table/definition", player)).body).not.toContain(name);
    expect((await get("/api/table/definition", gm)).body).toContain(name);
  }
});
