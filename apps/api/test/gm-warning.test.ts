import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GM_WARNING_HEADER } from "@hireling/shared";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, expect, test } from "vitest";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import type { Importer } from "../src/imports/client.js";
import { createSystemStore } from "../src/systems/store.js";
import { testDb } from "./helpers.js";
import { definition } from "./session-fixtures.js";

const PASSWORD = "the lantern road";

const adventure = {
  audience: "gm",
  title: "SECRET-TITLE",
  scenes: [{ audience: "gm", title: "SECRET-SCENE", page: 3, text: "SECRET-TEXT", npcs: [], tests: [], facts: [] }],
};

let app: FastifyInstance;
let db: Awaited<ReturnType<typeof testDb>>;
let admin: string;

beforeEach(async () => {
  db = await testDb();
  const importer = { adventure: async () => adventure, adventureProfiles: async () => [] } as unknown as Importer;
  app = await buildApp({ db, imports: { importer, dataDir: await mkdtemp(join(tmpdir(), "hireling-warned-")) } });
  await createSystemStore(db).save({ ...definition, ruleEntries: [...definition.ruleEntries, chapter] });
  const auth = createAdminAuth(db);
  admin = `hireling_admin=${(await auth.claim((await auth.issueSetupCode()) ?? "", "correct horse battery"))?.session}`;
});
afterEach(() => app.close());

type Method = "GET" | "POST" | "PUT" | "DELETE";
/** `accepted` is the campaign whose warning the sender states to have accepted. */
const call = (method: Method, url: string, cookie: string, accepted?: string, payload?: object) =>
  app.inject({
    method,
    url,
    headers: { cookie, ...(accepted === undefined ? {} : { [GM_WARNING_HEADER]: accepted }) },
    ...(payload ? { payload } : {}),
  });
const tableCookie = (response: { cookies: { name: string; value: string }[] }) =>
  `hireling_table=${response.cookies.find((c) => c.name === "hireling_table")?.value}`;

const chapter = {
  id: "the-fens",
  title: "The Fens",
  audience: "player" as const,
  setting: true as const,
  summary: "CHAPTER fens.",
  edges: [],
};

const secretRule = { body: { title: "Secret door", summary: "SECRET-RULE behind the hearth.", audience: "gm" } };
const openRule = { body: { title: "Open door", summary: "Everyone sees it.", audience: "player" } };

/** A campaign with a seated GM, a stored adventure and a GM-only rule. */
async function campaign() {
  const created = await call("POST", "/api/campaigns", admin, undefined, {
    name: "Demo",
    systemId: "emberdeep",
    password: PASSWORD,
  });
  const { id, roomCode } = created.json() as { id: string; roomCode: string };
  const gm = tableCookie(created);
  const join = async () => tableCookie(await call("POST", "/api/join", "", undefined, { roomCode }));
  expect((await call("POST", "/api/table/claim", gm, undefined, { playerName: "g", gm: true })).statusCode).toBe(204);
  expect((await call("PUT", "/api/table/rules/secret-door", gm, undefined, secretRule)).statusCode).toBe(204);
  const upload = await app.inject({
    method: "POST",
    url: `/api/admin/campaigns/${id}/adventure`,
    headers: { cookie: admin, "content-type": "multipart/form-data; boundary=b" },
    payload: `--b\r\nContent-Disposition: form-data; name="profile"\r\n\r\nsynthetic\r\n--b\r\nContent-Disposition: form-data; name="file"; filename="a.pdf"\r\n\r\n%PDF-1.7 test\r\n--b--\r\n`,
  });
  expect(upload.statusCode).toBe(200);
  /** A phone that entered the password and holds no GM seat: without a seat, or playing a character. */
  const manager = async (playing: boolean) => {
    const phone = await join();
    expect((await call("POST", "/api/table/unlock", phone, undefined, { password: PASSWORD })).statusCode).toBe(204);
    if (playing) {
      const claim = { playerName: "p", newCharacter: { name: "Ash", pools: { "hit-points": 8 } } };
      expect((await call("POST", "/api/table/claim", phone, undefined, claim)).statusCode).toBe(204);
    }
    return phone;
  };
  return { id, gm, join, manager };
}

const reads = ["/api/table/adventure", "/api/table/rules/secret-door", "/api/table/rules?q=secret"];

async function seesNothing(cookie: string, accepted: string | undefined, status: number[]) {
  for (const url of reads) {
    const answer = await call("GET", url, cookie, accepted);
    expect(answer.body, url).not.toContain("SECRET");
    expect(status, url).toContain(answer.statusCode);
  }
}

test("a manager without the GM seat reads GM content only with the accepted warning", async () => {
  const { id, manager } = await campaign();
  for (const phone of [await manager(false), await manager(true)]) {
    // The rule search answers with an empty list, the others with "not found".
    await seesNothing(phone, undefined, [200, 404]);
    for (const url of reads) {
      const answer = await call("GET", url, phone, id);
      expect(answer.statusCode, url).toBe(200);
      expect(answer.body, url).toContain("SECRET");
    }
    expect((await call("GET", "/api/table/rules/secret-door", phone, id)).json()).toMatchObject({ audience: "gm" });
    await seesNothing(phone, undefined, [200, 404]);
  }
});

test("accepting the warning helps nobody without the right, and no other campaign", async () => {
  const one = await campaign();
  const two = await campaign();
  const player = await one.join();
  await seesNothing(player, one.id, [403]);
  await seesNothing("", one.id, [401, 404]);
  const manager = await one.manager(false);
  await seesNothing(manager, two.id, [403]);
  await seesNothing(manager, "accepted", [403]);
  await seesNothing(await two.manager(false), one.id, [403]);
});

test("a phone without the right changes nothing by stating the warning", async () => {
  const one = await campaign();
  const two = await campaign();
  const stored = async () =>
    (await db.query("SELECT campaign_id, entry_id, off, body FROM rule_overrides ORDER BY campaign_id, entry_id")).rows;
  const before = await stored();
  for (const phone of [await one.join(), await two.manager(false)]) {
    for (const url of ["/api/table/rules/secret-door", "/api/table/rules/the-fens"]) {
      expect((await call("PUT", url, phone, one.id, { off: true })).statusCode).toBe(403);
      expect((await call("DELETE", url, phone, one.id)).statusCode).toBe(403);
    }
  }
  expect(await stored()).toEqual(before);
});

test("an entry of a closed setting chapter is GM material, to read and to change", async () => {
  const { id, manager } = await campaign();
  await db.query("UPDATE campaigns SET setting_closed = true WHERE id = $1", [id]);
  const phone = await manager(true);
  const url = "/api/table/rules/the-fens";
  expect((await call("GET", url, phone)).statusCode).toBe(404);
  expect((await call("GET", "/api/table/rules?q=fens", phone)).body).toBe("[]");
  expect((await call("GET", url, phone, id)).body).toContain("CHAPTER");
  expect((await call("GET", "/api/table/rules?q=fens", phone, id)).body).toContain("CHAPTER");
  expect((await call("PUT", url, phone, undefined, { off: true })).statusCode).toBe(403);
  expect((await call("DELETE", url, phone)).statusCode).toBe(403);
  expect((await call("PUT", url, phone, id, { off: true })).statusCode).toBe(204);
  expect((await call("DELETE", url, phone, id)).statusCode).toBe(204);
});

test("the admin needs the accepted warning too", async () => {
  const { id, join } = await campaign();
  const both = `${await join()}; ${admin}`;
  await seesNothing(both, undefined, [200, 404]);
  expect((await call("GET", "/api/table/adventure", both, id)).body).toContain("SECRET");
  expect((await call("PUT", "/api/table/rules/secret-door", both, undefined, { off: true })).statusCode).toBe(403);
  expect((await call("PUT", "/api/table/rules/secret-door", both, id, { off: true })).statusCode).toBe(204);
});

test("a GM-only rule changes only with the accepted warning; a player rule changes as before", async () => {
  const { id, manager } = await campaign();
  const phone = await manager(true);
  const url = "/api/table/rules/secret-door";
  const stored = async () => (await db.query("SELECT entry_id, off, body FROM rule_overrides ORDER BY entry_id")).rows;
  const before = await stored();
  for (const change of [{ off: true }, openRule]) {
    expect((await call("PUT", url, phone, undefined, change)).statusCode).toBe(403);
  }
  expect((await call("DELETE", url, phone)).statusCode).toBe(403);
  expect((await call("PUT", "/api/table/rules/new-secret", phone, undefined, secretRule)).statusCode).toBe(403);
  expect(await stored()).toEqual(before);

  expect((await call("PUT", "/api/table/rules/open-door", phone, undefined, openRule)).statusCode).toBe(204);
  expect((await call("PUT", "/api/table/rules/open-door", phone, undefined, { off: true })).statusCode).toBe(204);
  expect((await call("DELETE", "/api/table/rules/open-door", phone)).statusCode).toBe(204);

  expect((await call("PUT", url, phone, id, { off: true })).statusCode).toBe(204);
  expect((await call("GET", url, phone, id)).json()).toMatchObject({ off: true });
  expect((await call("DELETE", url, phone, id)).statusCode).toBe(204);
});

test("the warning changes nothing of the running session or of what play requests answer", async () => {
  const { id, manager } = await campaign();
  const phone = await manager(true);
  const play = async () =>
    Promise.all(
      ["/api/table", "/api/table/definition", "/api/table/rules?q=door", "/api/table/journal"].map(
        async (url) => (await call("GET", url, phone)).body,
      ),
    );
  const before = await play();
  for (const url of reads) await call("GET", url, phone, id);
  expect((await call("POST", "/api/table/adventure/scenes/0/open", phone, id, {})).statusCode).toBe(404);
  expect(await play()).toEqual(before);
});
