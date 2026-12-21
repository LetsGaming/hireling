import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import type { Db } from "../src/db/db.js";
import { type Importer, ImporterError, type SheetImport } from "../src/imports/client.js";
import { createSystemStore } from "../src/systems/store.js";
import { testDb } from "./helpers.js";
import { definition } from "./session-fixtures.js";

const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const sheet = (name: string): SheetImport["characters"][number] => ({
  pages: [1, 2],
  data: {
    name,
    fields: { calling: "Warden" },
    portrait: `data:image/png;base64,${PIXEL}`,
    intro: "Keeps the lamp.",
    attributes: { might: 3 },
    abilities: [{ id: "sheet-lamp", label: "Lamp Vow", text: "text" }],
    items: [],
    background: [{ heading: "Secrets", text: `${name}-SECRET` }],
    pools: { "hit-points": { value: 0, max: 8 } },
  },
  skills: { climb: 4 },
  matches: [{ kind: "ability", index: 0, label: "Lamp Vow", confidence: 0.5, suggestions: [{ id: "lamplight-ward", label: "Lamplight Ward", confidence: 0.5 }] }],
  warnings: [],
});

let db: Db;
let app: FastifyInstance;
let dataDir: string;
let admin: string;

const importer = {
  sheetProfiles: async () => [{ id: "synthetic", name: "Synthetic" }],
  sheets: async () => ({ characters: [sheet("Wren"), sheet("Osk")] }),
} as unknown as Importer;

beforeEach(async () => {
  db = await testDb();
  dataDir = await mkdtemp(join(tmpdir(), "hireling-"));
  app = await buildApp({ db, imports: { importer, dataDir } });
  await createSystemStore(db).save(definition);
  const auth = createAdminAuth(db);
  admin = `hireling_admin=${(await auth.claim((await auth.issueSetupCode()) ?? "", "correct horse battery"))?.session}`;
});
afterEach(() => rm(dataDir, { recursive: true, force: true }));

const post = (url: string, payload: object, cookie = admin) =>
  app.inject({ method: "POST", url, payload, headers: { cookie } });

async function campaign() {
  const created = await post("/api/campaigns", { name: "Demo", systemId: "emberdeep", password: "the lantern road" });
  return {
    id: created.json().id as string,
    roomCode: created.json().roomCode as string,
    cookie: `hireling_table=${created.cookies.find((c) => c.name === "hireling_table")?.value}`,
  };
}

function upload(id: string, cookie = admin, content = "%PDF-1.7") {
  const boundary = "x";
  return app.inject({
    method: "POST",
    url: `/api/admin/campaigns/${id}/characters/import`,
    headers: { cookie, "content-type": `multipart/form-data; boundary=${boundary}` },
    payload: `--x\r\nContent-Disposition: form-data; name="profile"\r\n\r\nsynthetic\r\n--x\r\nContent-Disposition: form-data; name="file"; filename="a.pdf"\r\nContent-Type: application/pdf\r\n\r\n${content}\r\n--x--\r\n`,
  });
}

test("returns names and matches only, never what is on the sheets, and keeps no upload", async () => {
  const { id } = await campaign();
  const response = await upload(id);
  expect(response.statusCode).toBe(200);
  expect(response.json().characters.map((c: { name: string }) => c.name)).toEqual(["Wren", "Osk"]);
  for (const hidden of ["SECRET", "Keeps the lamp", PIXEL, "attributes"]) expect(response.body).not.toContain(hidden);
  expect(await readdir(dataDir)).toEqual([]);
  expect((await upload(id, "")).statusCode).toBe(401);
});

test("refuses what is not a PDF, and a file over the limit, in the words used everywhere", async () => {
  const { id } = await campaign();
  const wrong = await upload(id, admin, "plain words");
  expect([wrong.statusCode, wrong.json().error]).toEqual([415, "The file is not a PDF."]);
  const large = await upload(id, admin, `%PDF-${"x".repeat(50 * 1024 * 1024)}`);
  expect([large.statusCode, large.json().error]).toEqual([413, "The file is too large. The limit is 50 MB."]);
});

test("an importer that does not answer is told apart from a file it cannot read", async () => {
  const { id } = await campaign();
  const sheets = vi.spyOn(importer, "sheets");
  sheets.mockRejectedValueOnce(new ImporterError(0));
  const unreached = await upload(id);
  expect([unreached.statusCode, unreached.json().error]).toEqual([502, new ImporterError(0).message]);
  sheets.mockRejectedValueOnce(new ImporterError(422));
  const unread = await upload(id);
  expect([unread.statusCode, unread.json().error]).toEqual([422, "The sheets could not be read with this layout."]);
});

test("adds the chosen characters once, with resolved names and their portrait as a file", async () => {
  const { id, roomCode, cookie } = await campaign();
  const importId = (await upload(id)).json().id as string;
  const commit = () =>
    post(`/api/admin/character-imports/${importId}/commit`, {
      skip: [1],
      choices: [{ character: 0, kind: "ability", index: 0, id: "lamplight-ward" }],
    });
  expect((await commit()).json()).toEqual({ added: ["Wren"] });
  expect((await commit()).statusCode).toBe(404);

  const lobby = (await app.inject({ url: "/api/table", headers: { cookie } })).json();
  expect(lobby.characters).toHaveLength(1);
  const detail = await app.inject({ url: `/api/admin/campaigns/${id}`, headers: { cookie: admin } });
  expect(detail.json().characters).toMatchObject([{ name: "Wren", premade: true }]);
  const portrait = lobby.characters[0].portrait as string;
  expect(portrait).toMatch(/^\/api\/table\/portraits\//);
  expect((await app.inject({ url: portrait, headers: { cookie } })).rawPayload.toString("base64")).toBe(PIXEL);
  expect((await app.inject(portrait)).statusCode).toBe(404);

  const other = await campaign();
  expect((await app.inject({ url: portrait, headers: { cookie: other.cookie } })).statusCode).toBe(404);

  const events = await db.query<{ payload: string }>("SELECT payload::text AS payload FROM events WHERE type = 'character-added'");
  expect(events.rows[0]?.payload).toContain("lamplight-ward");
  expect(events.rows[0]?.payload).not.toContain(PIXEL);
  expect(events.rows[0]?.payload).toContain('"origin": "imported"');
  expect(roomCode).toBeTruthy();
});
