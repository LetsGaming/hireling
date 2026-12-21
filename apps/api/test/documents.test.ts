import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { settingId, withDocuments } from "../src/lookup/documents.js";
import { afterEach, beforeEach, expect, test } from "vitest";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import type { Db } from "../src/db/db.js";
import { type Importer, ImporterError } from "../src/imports/client.js";
import type { ReferenceDocument, ReferenceSection } from "../src/lookup/documents.js";
import { createSystemStore } from "../src/systems/store.js";
import { testDb } from "./helpers.js";
import { definition } from "./session-fixtures.js";

const section = (title: string, text: string, level = 1, page = 2): ReferenceSection => ({ title, text, level, page });

const setting: Omit<ReferenceDocument, "secret"> = {
  kind: "setting",
  name: "Coast book",
  sections: [
    section("Ferrywoman Ansa", "HIDDEN rows at night.", 1),
    section("Her Price", "HIDDEN a story.", 2),
    section("Old Tollgate", "HIDDEN black piles.", 1, 3),
    section("Crew", "HIDDEN first crew.", 2),
    section("Crew", "HIDDEN second crew.", 2),
    section("Frightened", "HIDDEN local saying.", 1),
    section("Barge", "HIDDEN flat hull.", 1),
  ],
};

const ruled = definition.ruleEntries.find((entry) => entry.audience === "player") as (typeof definition.ruleEntries)[number];
const gmRuled = { id: "the-pact", title: "The Pact", audience: "gm" as const, summary: "SEALED pact.", edges: [] };
const chapter = {
  id: "the-fens",
  title: "The Fens",
  audience: "player" as const,
  setting: true as const,
  summary: "CHAPTER fens.",
  edges: [],
};
const variant: Omit<ReferenceDocument, "secret"> = {
  kind: "variant",
  name: "House rules",
  sections: [
    section(ruled.title.toUpperCase(), "Reworded by the house."),
    section("The pact", "VARIANT-ON-GM words."),
    section("the fens", "VARIANT-ON-CHAPTER words."),
    section("Night Watch", "Added by the house."),
    // The title of a setting entry: the variant must neither reword nor show that entry.
    section("Barge", "A barge holds six."),
  ],
};

let brings: Omit<ReferenceDocument, "secret">;
let app: FastifyInstance;
let db: Db;
let dataDir: string;
let admin: string;
/** The status the importer fails with, while set. */
let failing: number | undefined;

beforeEach(async () => {
  brings = setting;
  failing = undefined;
  db = await testDb();
  dataDir = await mkdtemp(join(tmpdir(), "hireling-documents-"));
  const adventure = {
    audience: "gm",
    title: "Invented",
    scenes: [
      {
        audience: "gm",
        title: "The crossing",
        page: 1,
        text: "Ask ferrywoman Ansa about the old Tollgate. The crew waits by a barge.",
        npcs: [{ audience: "gm", name: "frightened" }],
        tests: [],
        facts: [],
      },
    ],
  };
  const importer = {
    adventure: async () => adventure,
    reference: async () => {
      if (failing !== undefined) throw new ImporterError(failing);
      return { kind: brings.kind, sections: brings.sections };
    },
    referenceProfiles: async () => [],
  } as unknown as Importer;
  app = await buildApp({ db, imports: { importer, dataDir } });
  await createSystemStore(db).save({ ...definition, ruleEntries: [...definition.ruleEntries, gmRuled, chapter] });
  const auth = createAdminAuth(db);
  admin = `hireling_admin=${(await auth.claim((await auth.issueSetupCode()) ?? "", "correct horse battery"))?.session}`;
});
afterEach(() => rm(dataDir, { recursive: true, force: true }));

const call = (method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: object, cookie = admin) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });
const get = (url: string, cookie: string) => call("GET", url, undefined, cookie);

const form = (url: string, method: "POST" | "PUT", content = "%PDF-1.7 doc", name = "Named", cookie = admin) => {
  const part = (field: string, value: string) =>
    `--b\r\nContent-Disposition: form-data; name="${field}"\r\n\r\n${value}\r\n`;
  return app.inject({
    method,
    url,
    headers: { cookie, "content-type": "multipart/form-data; boundary=b" },
    payload: `${part("profile", "p")}${part("name", name)}--b\r\nContent-Disposition: form-data; name="file"; filename="a.pdf"\r\n\r\n${content}\r\n--b--\r\n`,
  });
};

/** The server's own key for a document's entry ids, which no request can ask for. */
const secretOf = async (document: string) =>
  (await db.query<{ secret: string }>("SELECT secret FROM reference_documents WHERE id = $1", [document])).rows[0]
    ?.secret as string;

async function add(campaign: string, document: Omit<ReferenceDocument, "secret">): Promise<string> {
  brings = document;
  const made = await form(`/api/admin/campaigns/${campaign}/documents`, "POST", undefined, document.name);
  expect(made.statusCode).toBe(201);
  return made.json().id as string;
}

async function table() {
  const made = await call("POST", "/api/campaigns", { name: "Demo", systemId: "emberdeep", password: "the lantern road" });
  const { id, roomCode } = made.json() as { id: string; roomCode: string };
  const device = (response: typeof made) =>
    `hireling_table=${response.cookies.find((c) => c.name === "hireling_table")?.value}`;
  const gm = device(made);
  await call("POST", "/api/table/claim", { playerName: "g", gm: true }, gm);
  const player = device(await call("POST", "/api/join", { roomCode }, ""));
  await call("POST", "/api/table/claim", { playerName: "p", newCharacter: { name: "Ash", pools: { "hit-points": 8 } } }, player);
  return { id, gm, player };
}

const SECRET = /HIDDEN|SEALED|VARIANT-ON-GM|ferrywoman|ansa|her price|tollgate|crew|coast book|doc-x-/i;
const QUERIES = ["", "?q=a", "?q=hidden", "?q=ferrywoman", "?q=crew", "?q=coast", "?q=pact", "?q=frightened", "?q=barge"];

test("a document is uploaded, replaced and deleted, and every answer holds counts only", async () => {
  const { id } = await table();
  const base = `/api/admin/campaigns/${id}/documents`;
  expect((await form(base, "POST", "MZ no pdf")).statusCode).toBe(415);
  expect((await form(base, "POST", undefined, "x".repeat(61))).statusCode).toBe(400);
  expect((await form(`/api/admin/campaigns/${crypto.randomUUID()}/documents`, "POST")).statusCode).toBe(404);
  const made = await form(base, "POST", undefined, "Coast book");
  expect(made.json()).toEqual({ id: expect.any(String), kind: "setting", name: "Coast book", sections: 7 });
  const document = `${base}/${made.json().id}`;
  expect((await get(base, admin)).json()).toEqual([made.json()]);
  expect(await readdir(dataDir)).toEqual([]);

  brings = variant;
  expect((await form(document, "PUT")).statusCode).toBe(409);
  brings = { ...setting, sections: setting.sections.slice(0, 1) };
  expect((await form(document, "PUT", undefined, "Coast book 2")).json()).toMatchObject({ sections: 1 });
  expect((await get(base, admin)).json()).toHaveLength(1);
  expect(await readdir(dataDir)).toEqual([]);

  const other = await table();
  expect((await form(`/api/admin/campaigns/${other.id}/documents/${made.json().id}`, "PUT")).statusCode).toBe(404);
  expect((await call("DELETE", `/api/admin/campaigns/${other.id}/documents/${made.json().id}`)).statusCode).toBe(404);
  expect((await call("DELETE", document)).statusCode).toBe(204);
  expect((await get(base, admin)).json()).toEqual([]);
});

test("an importer that does not answer is told apart from a file it cannot read", async () => {
  const { id } = await table();
  const base = `/api/admin/campaigns/${id}/documents`;
  failing = 0;
  const unreached = await form(base, "POST");
  expect([unreached.statusCode, unreached.json().error]).toEqual([502, new ImporterError(0).message]);
  failing = 422;
  const unread = await form(base, "POST");
  expect([unread.statusCode, unread.json().error]).toEqual([422, "The document could not be read with this profile."]);
});

test("no player route tells anything of a setting book, and none changes a document", async () => {
  const { id, player } = await table();
  const stored = await add(id, setting);
  const secret = await secretOf(stored);
  await add(id, variant);
  for (const query of QUERIES) {
    const found = await get(`/api/table/rules${query}`, player);
    expect(found.statusCode).toBe(200);
    expect(found.body, query).not.toMatch(SECRET);
  }
  const unknown = await get("/api/table/rules/nothing", player);
  const at = (title: string, nth?: number) => settingId(secret, title, nth);
  for (const entry of [at("Ferrywoman Ansa"), at("Her Price"), at("crew", 2), at("Barge"), "the-pact"]) {
    const asked = await get(`/api/table/rules/${entry}`, player);
    expect([asked.statusCode, asked.body]).toEqual([unknown.statusCode, unknown.body]);
    // With the admin's cookie on the same phone the seat still decides.
    expect((await get(`/api/table/rules/${entry}`, `${player}; ${admin}`)).statusCode).toBe(404);
  }
  for (const url of ["/api/table", "/api/table/definition", "/api/table/journal", "/api/table/assets?q=a", "/api/table/adventure"]) {
    expect((await get(url, player)).body, url).not.toMatch(SECRET);
  }
  const base = `/api/admin/campaigns/${id}/documents`;
  expect((await get(base, player)).statusCode).toBe(401);
  expect((await get("/api/admin/reference-profiles", player)).statusCode).toBe(401);
  expect((await form(base, "POST", undefined, "Mine", player)).statusCode).toBe(401);
  expect((await form(`${base}/${stored}`, "PUT", undefined, "Mine", player)).statusCode).toBe(401);
  expect((await call("DELETE", `${base}/${stored}`, undefined, player)).statusCode).toBe(401);

  expect((await call("PUT", `/api/table/rules/${at("Barge")}`, { off: true }, player)).statusCode).toBe(403);
  expect((await call("DELETE", `/api/table/rules/${at("Barge")}`, undefined, player)).statusCode).toBe(403);
  // An admin who plays cannot find out which names the book holds by trying to change them.
  const both = `${player}; ${admin}`;
  const words = { body: { title: "Guess", summary: "Guess.", audience: "player" } };
  for (const change of [{ off: false }, words]) {
    const real = await call("PUT", `/api/table/rules/${at("Barge")}`, change, both);
    const made = await call("PUT", `/api/table/rules/${at("No such")}`, change, both);
    expect([real.statusCode, real.body]).toEqual([made.statusCode, made.body]);
    expect(real.statusCode).toBe(404);
  }
  expect((await call("DELETE", `/api/table/rules/${at("Barge")}`, undefined, both)).statusCode).toBe(404);
});

test("a variant rewords by title, keeps the readers of what it rewords and adds the rest", async () => {
  const { id, player, gm } = await table();
  await add(id, variant);
  const view = (await get(`/api/table/rules/${ruled.id}`, player)).json();
  expect(view).toMatchObject({
    title: ruled.title,
    text: "Reworded by the house.",
    source: { kind: "variant", name: "House rules", page: 2 },
    original: { title: ruled.title, summary: ruled.summary },
  });
  expect(view.changed).toBeUndefined();
  expect((await get("/api/table/rules/doc-variant-night-watch", player)).json()).toMatchObject({
    text: "Added by the house.",
    source: { name: "House rules" },
  });
  expect((await get("/api/table/rules/the-pact", player)).statusCode).toBe(404);
  expect((await get("/api/table/rules?q=pact", player)).json()).toEqual([]);
  expect((await get("/api/table/rules/the-pact", gm)).json()).toMatchObject({
    text: "VARIANT-ON-GM words.",
    audience: "gm",
    original: { summary: "SEALED pact." },
  });

  // Closed, the reworded setting chapter stays closed.
  expect((await get("/api/table/rules/the-fens", player)).json().text).toBe("VARIANT-ON-CHAPTER words.");
  expect((await call("PUT", "/api/table/rules/the-fens", { off: true }, gm)).statusCode).toBe(204);
  await db.query("UPDATE campaigns SET setting_closed = true WHERE id = $1", [id]);
  expect((await get("/api/table/rules/the-fens", player)).statusCode).toBe(404);
  expect((await get("/api/table/rules?q=fens", player)).body).toBe("[]");
  expect((await get("/api/table/rules/the-fens", gm)).statusCode).toBe(200);
});

test("the book comes first, then variants in turn, then what the GM wrote", async () => {
  const { id, player, gm } = await table();
  const first = await add(id, variant);
  await add(id, { kind: "variant", name: "Later", sections: [section(ruled.title, "Later words.")] });
  const url = `/api/table/rules/${ruled.id}`;
  expect((await get(url, player)).json()).toMatchObject({ text: "Later words.", source: { name: "Later" } });
  await call("PUT", url, { body: { title: ruled.title, summary: "GM words.", audience: "player" } }, gm);
  expect((await get(url, player)).json()).toMatchObject({
    summary: "GM words.",
    changed: true,
    source: { name: "Later" },
    original: { summary: ruled.summary },
  });
  await call("DELETE", url, undefined, gm);
  expect((await get(url, player)).json().text).toBe("Later words.");
  await call("DELETE", `/api/admin/campaigns/${id}/documents/${first}`);
  expect((await get("/api/table/rules/doc-variant-night-watch", player)).statusCode).toBe(404);
});

test("the GM finds setting entries as parts of one another, and words shared by the GM name no book", async () => {
  const { id, player, gm } = await table();
  const stored = await add(id, setting);
  const secret = await secretOf(stored);
  const [ferry, price] = [settingId(secret, "Ferrywoman Ansa"), settingId(secret, "Her Price")];
  const top = (await get(`/api/table/rules/${ferry}`, gm)).json();
  expect(top).toMatchObject({
    audience: "gm",
    source: { kind: "setting", name: "Coast book", page: 2 },
    sections: [{ id: price, title: "Her Price" }],
    book: false,
  });
  expect(top.page).toBeUndefined();
  expect((await get(`/api/table/rules/${price}`, gm)).json().partOf.id).toBe(ferry);

  const words = { body: { title: "The ferry", summary: "What all know.", audience: "player" } };
  expect((await call("PUT", `/api/table/rules/${ferry}`, words, gm)).statusCode).toBe(204);
  const shared = await get(`/api/table/rules/${ferry}`, player);
  expect(shared.json()).toMatchObject({ summary: "What all know.", sections: [] });
  expect(shared.json().original).toBeUndefined();
  expect(shared.json().source).toBeUndefined();
  expect(shared.body).not.toMatch(/HIDDEN|coast book|her price|ferrywoman|ansa/i);
  expect((await get("/api/table/rules?q=ferry", player)).body).not.toMatch(/HIDDEN|coast book/i);
});

test("a scene names the setting entries that one title leads to", async () => {
  const { id, gm, player } = await table();
  const book = await secretOf(await add(id, setting));
  await form(`/api/admin/campaigns/${id}/adventure`, "POST");
  const scene = (await get("/api/table/adventure", gm)).json().scenes[0];
  expect(scene.npcs[0].entry).toBe(settingId(book, "Frightened"));
  // "crew" is in lower case and held twice, "a barge" is a common word here.
  expect(scene.links).toEqual([
    { id: settingId(book, "Ferrywoman Ansa"), title: "Ferrywoman Ansa" },
    { id: settingId(book, "Old Tollgate"), title: "Old Tollgate" },
  ]);
  expect((await get("/api/table/adventure", player)).statusCode).toBe(404);
});

test("a document's plain words are not read as marks", () => {
  const sections = [{ title: "Founding", text: "1986. *Founded*", page: 1, level: 1 }];
  const [variant] = withDocuments([], [{ secret: "s", kind: "variant", name: "v", sections }]);
  expect(variant).toMatchObject({ summary: "1986. *Founded*", text: "1986\\. \\*Founded\\*" });
});
