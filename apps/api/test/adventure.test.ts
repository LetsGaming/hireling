import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { beforeEach, expect, test } from "vitest";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import { type Importer, ImporterError } from "../src/imports/client.js";
import { createSystemStore } from "../src/systems/store.js";
import { testDb } from "./helpers.js";
import { definition } from "./session-fixtures.js";

let app: FastifyInstance;
let db: Awaited<ReturnType<typeof testDb>>;
let dataDir: string;
let admin: string;

const foe = definition.entities[0]?.label as string;
const adventure = {
  audience: "gm",
  title: "SECRET-TITLE",
  scenes: [
    {
      audience: "gm",
      title: "SECRET-SCENE",
      page: 3,
      text: "SECRET-TEXT",
      npcs: [{ audience: "gm", name: foe, count: 2 }],
      tests: [{ audience: "gm", category: "saving-throw", difficulty: 12 }],
      facts: [{ audience: "gm", title: "SECRET-FACT", text: "SECRET-FACT-TEXT" }],
    },
  ],
};

const cookieOf = (response: { cookies: { name: string; value: string }[] }) =>
  `hireling_table=${response.cookies.find((c) => c.name === "hireling_table")?.value}`;
const call = (method: "GET" | "POST" | "DELETE", url: string, payload?: object, cookie = admin) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });

/** The status the importer fails with, while set. */
let failing: number | undefined;

beforeEach(async () => {
  db = await testDb();
  dataDir = await mkdtemp(join(tmpdir(), "hireling-adventure-"));
  failing = undefined;
  const importer = {
    adventure: async () => {
      if (failing !== undefined) throw new ImporterError(failing);
      return adventure;
    },
    adventureProfiles: async () => [],
  } as unknown as Importer;
  app = await buildApp({ db, imports: { importer, dataDir } });
  await createSystemStore(db).save(definition);
  const auth = createAdminAuth(db);
  admin = `hireling_admin=${(await auth.claim((await auth.issueSetupCode()) ?? "", "correct horse battery"))?.session}`;
});

const upload = (id: string, content: string) =>
  app.inject({
    method: "POST",
    url: `/api/admin/campaigns/${id}/adventure`,
    headers: { cookie: admin, "content-type": "multipart/form-data; boundary=b" },
    payload: `--b\r\nContent-Disposition: form-data; name="profile"\r\n\r\nsynthetic\r\n--b\r\nContent-Disposition: form-data; name="file"; filename="a.pdf"\r\n\r\n${content}\r\n--b--\r\n`,
  });

test("the uploader learns only counts; the GM reads it, a player is told there is nothing", async () => {
  const created = await call("POST", "/api/campaigns", { name: "Demo", systemId: "emberdeep", password: "the lantern road" });
  const { id, roomCode } = created.json() as { id: string; roomCode: string };
  const none = await call("GET", `/api/admin/campaigns/${id}/adventure`);
  expect([none.statusCode, none.body]).toEqual([204, ""]);
  expect((await upload(id, "MZ no pdf")).statusCode).toBe(415);
  const done = await upload(id, "%PDF-1.7 test");
  expect(done.json()).toEqual({ scenes: 1, threats: 1, tests: 1, facts: 1 });
  expect(done.body).not.toContain("SECRET");
  expect(await readdir(dataDir)).toEqual([]);
  expect((await call("GET", `/api/admin/campaigns/${id}/adventure`)).body).not.toContain("SECRET");
  const detail = await call("GET", `/api/admin/campaigns/${id}`);
  expect(detail.json()).toMatchObject({ adventure: true });
  expect(detail.body).not.toContain("SECRET");

  const gm = cookieOf(created);
  const player = cookieOf(await call("POST", "/api/join", { roomCode }, ""));
  await call("POST", "/api/table/claim", { playerName: "p", newCharacter: { name: "Ash", pools: { "hit-points": 8 } } }, player);
  expect((await call("GET", "/api/table/adventure", undefined, player)).statusCode).toBe(404);
  await call("POST", "/api/table/claim", { playerName: "g", gm: true }, gm);
  const read = (await call("GET", "/api/table/adventure", undefined, gm)).json();
  expect(read.scenes[0]).toMatchObject({ title: "SECRET-SCENE", npcs: [{ name: foe, count: 2 }] });

  expect((await call("DELETE", `/api/admin/campaigns/${id}/adventure`)).statusCode).toBe(204);
  expect((await call("GET", "/api/table/adventure", undefined, gm)).statusCode).toBe(404);
  expect((await call("GET", `/api/admin/campaigns/${id}`)).json()).toMatchObject({ adventure: false });
});

test("an importer that does not answer is told apart from a file it cannot read", async () => {
  const created = await call("POST", "/api/campaigns", { name: "Demo", systemId: "emberdeep", password: "the lantern road" });
  const { id } = created.json() as { id: string };
  failing = 0;
  const unreached = await upload(id, "%PDF-1.7 test");
  expect([unreached.statusCode, unreached.json().error]).toEqual([502, new ImporterError(0).message]);
  failing = 422;
  const unread = await upload(id, "%PDF-1.7 test");
  expect([unread.statusCode, unread.json().error]).toEqual([422, "The adventure could not be read with this profile."]);
});

test("the server sets a scene up in one step, once, only for the GM, and makes no fact of its text", async () => {
  const created = await call("POST", "/api/campaigns", { name: "Demo", systemId: "emberdeep", password: "the lantern road" });
  const { id, roomCode } = created.json() as { id: string; roomCode: string };
  await upload(id, "%PDF-1.7 test");
  const gm = cookieOf(created);
  await call("POST", "/api/table/claim", { playerName: "g", gm: true }, gm);
  const player = cookieOf(await call("POST", "/api/join", { roomCode }, ""));
  await call("POST", "/api/table/claim", { playerName: "p", newCharacter: { name: "Ash", pools: { "hit-points": 8 } } }, player);

  const open = (cookie: string, index = 0) => call("POST", `/api/table/adventure/scenes/${index}/open`, {}, cookie);
  expect((await open(player)).statusCode).toBe(404);
  expect((await open(gm, 7)).statusCode).toBe(404);
  const [first, second] = await Promise.all([open(gm), open(gm)]);
  expect([first.statusCode, second.statusCode]).toEqual([204, 204]);
  const added = await db.query<{ type: string }>(
    "SELECT type FROM events WHERE type IN ('scene-added', 'npc-added', 'fact-added') ORDER BY position",
  );
  expect(added.rows.map((r) => r.type)).toEqual(["scene-added", "npc-added", "npc-added"]);
});
