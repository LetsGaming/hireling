import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { beforeEach, expect, test } from "vitest";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import type { Importer } from "../src/imports/client.js";
import { createSystemStore } from "../src/systems/store.js";
import { testDb } from "./helpers.js";
import { definition } from "./session-fixtures.js";

let app: FastifyInstance;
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

beforeEach(async () => {
  const db = await testDb();
  dataDir = await mkdtemp(join(tmpdir(), "hireling-adventure-"));
  const importer = { adventure: async () => adventure, adventureProfiles: async () => [] } as unknown as Importer;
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
  const created = await call("POST", "/api/campaigns", { name: "Demo", systemId: "emberdeep" });
  const { id, roomCode } = created.json() as { id: string; roomCode: string };
  expect((await upload(id, "MZ no pdf")).statusCode).toBe(415);
  const done = await upload(id, "%PDF-1.7 test");
  expect(done.json()).toEqual({ scenes: 1, threats: 1, tests: 1, facts: 1 });
  expect(done.body).not.toContain("SECRET");
  expect(await readdir(dataDir)).toEqual([]);
  expect((await call("GET", `/api/admin/campaigns/${id}/adventure`)).body).not.toContain("SECRET");

  const gm = cookieOf(created);
  const player = cookieOf(await call("POST", "/api/join", { roomCode }, ""));
  await call("POST", "/api/table/claim", { playerName: "p", newCharacter: { name: "Ash", pools: { "hit-points": 8 } } }, player);
  expect((await call("GET", "/api/table/adventure", undefined, player)).statusCode).toBe(404);
  await call("POST", "/api/table/claim", { playerName: "g", gm: true }, gm);
  const read = (await call("GET", "/api/table/adventure", undefined, gm)).json();
  expect(read.scenes[0]).toMatchObject({ title: "SECRET-SCENE", npcs: [{ name: foe, count: 2 }] });

  expect((await call("DELETE", `/api/admin/campaigns/${id}/adventure`)).statusCode).toBe(204);
  expect((await call("GET", "/api/table/adventure", undefined, gm)).statusCode).toBe(404);
});
