import { readFileSync } from "node:fs";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, expect, test } from "vitest";
import { GM_WARNING_HEADER } from "@hireling/shared";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import type { Db } from "../src/db/db.js";
import type { Importer, ImportDraft } from "../src/imports/client.js";
import { createSystemStore } from "../src/systems/store.js";
import { testDb } from "./helpers.js";

const fragment = JSON.parse(readFileSync(new URL("../../../fixtures/systems/d20-fragment.json", import.meta.url), "utf8"));
delete fragment.goal;
delete fragment.goalTables;
const rule = (id: string, over: object = {}) => ({ id, title: id, audience: "player", summary: "Words.", edges: [], ...over });
fragment.ruleEntries = [
  ...fragment.ruleEntries,
  rule("lantern"),
  rule("cellar", { audience: "gm" }),
  rule("fens", { setting: true }),
  rule("wick", { parent: "lantern" }),
  rule("soot", { parent: "lantern", audience: "gm" }),
];
const PICTURED = ["lantern", "cellar", "fens", "wick", "soot"];
const LISTS = ["attributes", "skills", "pools", "conditions", "testCategories", "keywords", "abilities", "entityTypes", "entities", "cardFields", "ruleEntries"];

const draft = (open: boolean): ImportDraft => ({
  definition: fragment,
  entries: LISTS.flatMap((list) =>
    (fragment[list] as { id: string }[]).map(({ id }) => ({ list_name: list, id, confidence: "high" as const })),
  ),
  missing_goal_values: [],
  public_images: open,
  pictures: PICTURED.map((entry, at) => ({ number: at + 1, entry, page: 1, width: 100, height: 80 })),
});

let db: Db;
let app: FastifyInstance;
let dataDir: string;
let admin: string;
let publicImages: boolean;

const importer = {
  profiles: async () => [{ id: "synthetic", name: "Synthetic" }],
  createJob: async () => ({ id: "j1", profile: "synthetic", status: "queued" as const, steps: [] }),
  job: async () => ({ id: "j1", profile: "synthetic", status: "done" as const, steps: [] }),
  draft: async () => draft(publicImages),
  remove: async () => undefined,
  playerEdition: async () => false,
  playerEditionWithoutSetting: async () => false,
  picture: async (_id: string, number: number, target: string) => {
    await writeFile(target, `picture ${number}`);
    return true;
  },
} as unknown as Importer;

beforeEach(async () => {
  publicImages = false;
  db = await testDb();
  dataDir = await mkdtemp(join(tmpdir(), "hireling-"));
  app = await buildApp({ db, imports: { importer, dataDir } });
  const auth = createAdminAuth(db);
  const tokens = await auth.claim((await auth.issueSetupCode()) ?? "", "correct horse battery");
  admin = `hireling_admin=${tokens?.session}`;
});
afterEach(async () => {
  await app.close();
  await rm(dataDir, { recursive: true, force: true });
});

const get = (url: string, cookie = "", headers: Record<string, string> = {}) =>
  app.inject({ method: "GET", url, headers: { cookie, ...headers } });
const post = (url: string, payload?: object, cookie = admin) =>
  app.inject({ method: "POST", url, headers: { cookie }, ...(payload ? { payload } : {}) });

/** A book imported, reviewed and saved. Returns the import and each picture's id by its entry. */
async function saved() {
  const boundary = "x-boundary";
  const payload = [
    `--${boundary}\r\nContent-Disposition: form-data; name="profile"\r\n\r\nsynthetic\r\n`,
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="b.pdf"\r\n`,
    `Content-Type: application/pdf\r\n\r\n%PDF-1.7\r\n--${boundary}--\r\n`,
  ].join("");
  const headers = { cookie: admin, "content-type": `multipart/form-data; boundary=${boundary}` };
  const { id } = (await app.inject({ method: "POST", url: "/api/admin/imports", headers, payload })).json();
  const base = `/api/admin/imports/${id}`;
  await get(base, admin);
  await post(`${base}/accept-high`);
  await post(`${base}/accept-rest`);
  await post(`${base}/accept-gm-unseen`);
  const { systemId } = (await post(`${base}/seed`)).json();
  const { rows } = await db.query<{ entry: string; id: string }>("SELECT entry, id::text AS id FROM book_pictures");
  return { id: id as string, base, system: systemId as string, of: Object.fromEntries(rows.map((r) => [r.entry, r.id])) };
}

const library = (system: string, path: string) => get(`/api/library/${system}/${path}`);

async function campaign(system: string) {
  const created = await post("/api/campaigns", { name: "Friday", systemId: system, password: "the lantern road" });
  const { id, roomCode } = created.json() as { id: string; roomCode: string };
  const joined = await post("/api/join", { roomCode }, "");
  const table = joined.cookies.find((c) => c.name === "hireling_table");
  expect(table).toBeDefined();
  return { id, cookie: `hireling_table=${table?.value}` };
}

test("keeps the pictures under its own names with the book, and removes them with it", async () => {
  const book = await saved();
  const files = (await readdir(dataDir)).filter((file) => file.endsWith(".picture.jpg"));
  expect(files.sort()).toEqual(Object.values(book.of).map((id) => `${book.id}.${id}.picture.jpg`).sort());
  expect((await app.inject({ method: "DELETE", url: book.base, headers: { cookie: admin } })).statusCode).toBe(204);
  expect((await readdir(dataDir)).filter((file) => file.endsWith(".picture.jpg"))).toEqual([]);
});

test("the library serves no picture of a book whose licence does not allow it", async () => {
  const book = await saved();
  for (const [entry, picture] of Object.entries(book.of)) {
    for (const warned of ["", "?warned=1"]) {
      expect((await library(book.system, `pictures/${picture}${warned}`)).statusCode).toBe(404);
      expect((await library(book.system, `rules/${entry}${warned}`)).json().pictures ?? []).toEqual([]);
    }
  }
});

test("the library hides GM and setting pictures until the warning, as their entries", async () => {
  publicImages = true;
  const book = await saved();
  expect((await library(book.system, "rules/lantern")).json().pictures).toEqual([
    { id: book.of["lantern"], width: 100, height: 80 },
  ]);
  const open = await library(book.system, `pictures/${book.of["lantern"]}`);
  expect([open.statusCode, open.headers["content-type"], open.body]).toEqual([200, "image/jpeg", "picture 1"]);
  for (const entry of ["cellar", "fens"]) {
    expect((await library(book.system, `pictures/${book.of[entry]}`)).statusCode).toBe(404);
    expect((await library(book.system, `pictures/${book.of[entry]}?warned=1`)).statusCode).toBe(200);
  }
  expect((await library("elsewhere", `pictures/${book.of["lantern"]}`)).statusCode).toBe(404);
  expect((await library(book.system, "pictures/..%2F..%2Fsecret")).statusCode).toBeGreaterThanOrEqual(400);
  expect((await library(book.system, "pictures/1")).statusCode).toBe(400);
});

test("a campaign phone gets the pictures of the entries it may read, and no other phone does", async () => {
  const book = await saved();
  const mine = await campaign(book.system);
  const table = (entry: string, cookie = mine.cookie) => get(`/api/table/pictures/${book.of[entry]}`, cookie);

  expect((await get("/api/table/rules/lantern", mine.cookie)).json().pictures).toHaveLength(1);
  expect((await table("lantern")).body).toBe("picture 1");
  expect((await table("fens")).statusCode).toBe(200);
  expect((await table("cellar")).statusCode).toBe(404);
  // No warning from a phone that does not manage the campaign.
  expect((await get(`/api/table/pictures/${book.of["cellar"]}?peek=${mine.id}`, mine.cookie)).statusCode).toBe(403);
  const managed = await get(`/api/table/pictures/${book.of["cellar"]}?peek=${mine.id}`, `${mine.cookie}; ${admin}`);
  expect(managed.statusCode).toBe(200);
  const peeked = await get("/api/table/rules/cellar", `${mine.cookie}; ${admin}`, { [GM_WARNING_HEADER]: mine.id });
  expect(peeked.json().pictures).toHaveLength(1);

  expect((await table("lantern", "")).statusCode).toBe(401);
  await createSystemStore(db).save({ ...fragment, system: { ...fragment.system, id: "other" } });
  const theirs = await campaign("other");
  expect((await table("lantern", theirs.cookie)).statusCode).toBe(404);
  expect((await get("/api/table/rules/lantern", theirs.cookie)).json().pictures).toEqual([]);

  await db.query("UPDATE campaigns SET setting_closed = true WHERE id = $1", [mine.id]);
  expect((await table("fens")).statusCode).toBe(404);
});

test("only the admin reads a picture in the review, and a removed one is gone everywhere", async () => {
  publicImages = true;
  const book = await saved();
  const listed = (await get(`${book.base}/entries`, admin)).json() as { id: string; pictures?: unknown[] }[];
  expect(listed.find((e) => e.id === "lantern")?.pictures).toHaveLength(1);
  // The unopened GM entry tells nothing of what it shows.
  expect(JSON.stringify(listed)).not.toContain(book.of["cellar"]);
  const url = `${book.base}/pictures/${book.of["lantern"]}`;
  expect((await get(url)).statusCode).toBe(401);
  expect((await get(url, admin)).body).toBe("picture 1");
  expect((await app.inject({ method: "DELETE", url, headers: { cookie: admin } })).statusCode).toBe(204);
  expect((await get(url, admin)).statusCode).toBe(404);
  expect((await library(book.system, `pictures/${book.of["lantern"]}`)).statusCode).toBe(404);
  expect((await library(book.system, "rules/lantern")).json().pictures).toEqual([]);
  expect((await readdir(dataDir)).filter((file) => file.includes(book.of["lantern"] ?? "?"))).toEqual([]);
});

test("at start, clears picture files that no stored picture names, and keeps the rest", async () => {
  const book = await saved();
  const stray = `${book.id}.${crypto.randomUUID()}.picture.jpg`;
  await writeFile(join(dataDir, stray), "left over");
  await app.close();
  app = await buildApp({ db, imports: { importer, dataDir } });
  await app.ready();
  const files = await readdir(dataDir);
  expect(files).not.toContain(stray);
  expect(files.filter((file) => file.endsWith(".picture.jpg"))).toHaveLength(PICTURED.length);
});

test("the sections printed inside an entry bring their own pictures, and a hidden one brings nothing", async () => {
  const book = await saved();
  const mine = await campaign(book.system);
  const lantern = (await get("/api/table/rules/lantern", mine.cookie)).json();
  expect(lantern.parts).toEqual([expect.objectContaining({ id: "wick", pictures: [expect.objectContaining({ id: book.of["wick"] })] })]);
  expect(JSON.stringify(lantern)).not.toContain(book.of["soot"]);
  const tree = (await get("/api/table/contents", mine.cookie)).json();
  expect(tree.sections.find((node: { id: string }) => node.id === "lantern").children.map((node: { id: string }) => node.id)).toEqual(["wick"]);
  expect((await get("/api/table/contents")).statusCode).toBe(401);

  publicImages = true;
  const open = await saved();
  const read = (await library(open.system, "rules/lantern?warned=1")).json();
  expect(read.parts.map((part: { id: string; pictures: unknown[] }) => [part.id, part.pictures.length])).toEqual([["wick", 1], ["soot", 1]]);
});

test("the admin opens a book's pictures to readers without a campaign, and closes them again", async () => {
  const book = await saved();
  const shown = async () => (await library(book.system, "rules/lantern")).json().pictures.length;
  const set = (on: boolean, cookie = admin) =>
    app.inject({ method: "PUT", url: `${book.base}/public-pictures`, headers: { cookie }, payload: { on } });
  expect(await shown()).toBe(0);
  expect((await set(true, "")).statusCode).toBe(401);
  expect((await set(true)).statusCode).toBe(204);
  expect(await shown()).toBe(1);
  expect((await library(book.system, `pictures/${book.of["lantern"]}`)).statusCode).toBe(200);
  const listed = (await get("/api/admin/imports", admin)).json() as { id: string; publicPictures: boolean; pictures: number }[];
  expect(listed.find((item) => item.id === book.id)).toMatchObject({ publicPictures: true, pictures: PICTURED.length });
  expect((await set(false)).statusCode).toBe(204);
  expect(await shown()).toBe(0);
  expect((await library(book.system, `pictures/${book.of["lantern"]}`)).statusCode).toBe(404);
});
