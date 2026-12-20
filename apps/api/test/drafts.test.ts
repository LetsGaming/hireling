import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join as joinPath } from "node:path";
import { originOf, type SessionView } from "@hireling/shared";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, expect, test } from "vitest";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import type { Db } from "../src/db/db.js";
import type { Importer } from "../src/imports/client.js";
import { createSessions } from "../src/session/service.js";
import { createSystemStore } from "../src/systems/store.js";
import { testDb } from "./helpers.js";
import { definition } from "./session-fixtures.js";

const PASSWORD = "the lantern road";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

const system = {
  ...definition,
  entityTypes: [...definition.entityTypes, { id: "calling", label: "Calling", attributes: [], pools: [] }],
  entities: [
    ...definition.entities,
    {
      id: "reed-walker",
      type: "calling",
      label: "Reed Walker",
      preset: true as const,
      audience: "player" as const,
      attributes: { might: 4 },
      abilities: ["lamplight-ward"],
      pools: { "hit-points": { max: 11 } },
      keywords: [],
    },
  ],
};

let db: Db;
let app: FastifyInstance;
let dataDir: string;
let admin: string;

beforeEach(async () => {
  db = await testDb();
  dataDir = await mkdtemp(joinPath(tmpdir(), "hireling-"));
  app = await buildApp({ db, imports: { importer: {} as Importer, dataDir } });
  await createSystemStore(db).save(system);
  const auth = createAdminAuth(db);
  admin = `hireling_admin=${(await auth.claim((await auth.issueSetupCode()) ?? "", "correct horse battery"))?.session}`;
});
afterEach(async () => {
  await app.close();
  await rm(dataDir, { recursive: true, force: true });
});

type Method = "GET" | "POST" | "PUT" | "DELETE";

function phone(extra = "") {
  const jar = new Map<string, string>();
  const header = () => [...[...jar].map(([name, value]) => `${name}=${value}`), extra].filter(Boolean).join("; ");
  async function call(method: Method, url: string, payload?: object | Buffer, headers: Record<string, string> = {}) {
    const response = await app.inject({
      method,
      url,
      headers: { cookie: header(), ...headers },
      ...(payload ? { payload } : {}),
    });
    for (const cookie of response.cookies) {
      if (cookie.value) jar.set(cookie.name, cookie.value);
      else jar.delete(cookie.name);
    }
    return response;
  }
  return { jar, call, header };
}
type Phone = ReturnType<typeof phone>;

async function campaign(name = "Demo") {
  const creator = phone(admin);
  const created = await creator.call("POST", "/api/campaigns", { name, systemId: "emberdeep", password: PASSWORD });
  const { id, roomCode } = created.json() as { id: string; roomCode: string };
  return { id, roomCode, creator };
}
async function joined(roomCode: string) {
  const p = phone();
  await p.call("POST", "/api/join", { roomCode });
  return p;
}

const picture = (p: Phone, url: string, content: Buffer = PNG) =>
  p.call(
    "POST",
    url,
    Buffer.concat([
      Buffer.from('--x\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n'),
      content,
      Buffer.from("\r\n--x--\r\n"),
    ]),
    { "content-type": "multipart/form-data; boundary=x" },
  );

const draft = async (p: Phone, url = "/api/table/draft") => p.call("GET", url);
const save = (p: Phone, payload: object, url = "/api/table/draft") => p.call("PUT", url, payload);
const done = (p: Phone, payload: object = { playerName: "Ada" }) => p.call("POST", "/api/table/draft/done", payload);
const lobby = async (p: Phone) => (await p.call("GET", "/api/table")).json();

async function sessionView(campaignId: string): Promise<SessionView> {
  const { rows } = await db.query<{ id: string }>("SELECT id FROM game_sessions WHERE campaign_id = $1", [campaignId]);
  return createSessions(db).view(rows[0]?.id as string, { seat: "", kind: "gm" });
}

const story = [{ heading: "Secrets", text: "DRAFT-SECRET" }];
const full = {
  name: "Ash",
  fields: { calling: "Warden", keywords: ["Quiet"] },
  intro: "Keeps the lamp.",
  attributes: { might: 3 },
  skills: { climb: 4 },
  own: [{ kind: "skill", label: "Whistling", value: 2 }],
  abilities: [{ id: "lamplight-ward", label: "Lamplight Ward" }, { label: "Hand-written", text: "does a thing" }],
  items: [{ label: "Billhook", note: "two" }],
  background: story,
  pools: { "hit-points": { max: 9 }, "own-luck": { max: 3, label: "Luck" } },
};

test("a draft is kept, updated part by part, and discarded", async () => {
  const { roomCode } = await campaign();
  const p = await joined(roomCode);
  expect((await draft(p)).statusCode).toBe(404);
  expect((await save(p, full)).statusCode).toBe(200);
  const first = (await draft(p)).json();
  expect(first).toMatchObject({
    name: "Ash",
    background: story,
    pools: { "hit-points": { value: 0, max: 9 }, "own-luck": { value: 3, max: 3, label: "Luck" } },
  });
  expect(first.own[0].id).toMatch(/^own-/);
  expect(first.abilities[1].id).toMatch(/^free-/);
  // What a save does not name stays; what it names is replaced; a returned part can be sent back.
  await save(p, { name: "Ash Reed", items: [], pools: first.pools, abilities: first.abilities, own: first.own });
  expect((await draft(p)).json()).toEqual({ ...first, name: "Ash Reed", items: [] });
  expect((await p.call("DELETE", "/api/table/draft")).statusCode).toBe(204);
  expect((await draft(p)).statusCode).toBe(404);
});

test("a preset fills the sheet in, and another choice fills it again", async () => {
  const { roomCode } = await campaign();
  const p = await joined(roomCode);
  const started = await save(p, { name: "Ash", preset: "reed-walker" });
  expect(started.json()).toMatchObject({
    preset: "reed-walker",
    attributes: { might: 4 },
    abilities: [{ id: "lamplight-ward" }],
    pools: { "hit-points": { value: 0, max: 11 } },
    fields: { calling: "Reed Walker" },
  });
  await save(p, { name: "Ash", attributes: { might: 1 } });
  expect((await draft(p)).json().attributes).toEqual({ might: 1 });
  await save(p, { name: "Ash", preset: "" });
  const cleared = (await draft(p)).json();
  expect(cleared).toMatchObject({ attributes: {}, abilities: [] });
  expect(cleared.preset).toBeUndefined();
  expect((await save(p, { name: "Ash", preset: "constructor" })).statusCode).toBe(404);
});

test("a draft takes only what the system and the sheet commands allow", async () => {
  const { roomCode } = await campaign();
  const p = await joined(roomCode);
  for (const bad of [
    {},
    { name: " " },
    { name: "x".repeat(121) },
    { name: "Ash", attributes: { luck: 1 } },
    { name: "Ash", attributes: { might: 1000 } },
    { name: "Ash", skills: { swim: 1 } },
    { name: "Ash", fields: { portrait: "x" } },
    { name: "Ash", pools: { "resolve-dice": { max: 1 } } },
    { name: "Ash", pools: { "own-x": { max: 1 } } },
    { name: "Ash", abilities: [{ id: "unknown", label: "x" }] },
    { name: "Ash", abilities: [{ label: "x", text: "y".repeat(2001) }] },
    { name: "Ash", items: [{ id: "unknown", label: "x" }] },
  ]) {
    expect((await save(p, bad)).statusCode, JSON.stringify(bad)).toBe(400);
  }
  expect((await draft(p)).statusCode).toBe(404);
  // What a draft has no place for is dropped.
  const extra = { name: "Ash", portrait: "/x", origin: "imported", background: [{ heading: "h", text: "t", gmHidden: true }] };
  const kept = (await save(p, extra)).json();
  expect(kept.background).toEqual([{ heading: "h", text: "t" }]);
  expect(kept).not.toHaveProperty("portrait");
  expect(kept).not.toHaveProperty("origin");
});

test("a draft takes blocks with options, whose text is what is kept of them", async () => {
  const { roomCode } = await campaign();
  const p = await joined(roomCode);
  const block = {
    heading: "Bonds",
    text: "something else",
    choices: [{ text: "To the ferry.", kept: false }],
    choose: 1,
    most: 1,
  };
  const kept = (await save(p, { name: "Ash", background: [block] })).json();
  expect(kept.background).toEqual([{ ...block, text: "" }]);
  expect((await done(p)).statusCode).toBe(201);
});

test("a draft is seen by nobody else", async () => {
  const { id, roomCode, creator } = await campaign();
  const other = await campaign("Other");
  const owner = await joined(roomCode);
  await save(owner, full);
  await picture(owner, "/api/table/draft/portrait");
  const portrait = (await draft(owner)).json().portrait as string;
  expect((await owner.call("GET", portrait)).rawPayload).toEqual(PNG);

  const stranger = await joined(roomCode);
  await creator.call("POST", "/api/table/claim", { playerName: "GM", gm: true });
  for (const p of [stranger, creator]) {
    expect((await draft(p)).statusCode).toBe(404);
    expect((await p.call("GET", portrait)).statusCode).toBe(404);
    expect((await done(p)).statusCode).toBe(404);
    expect((await p.call("DELETE", "/api/table/draft")).statusCode).toBe(404);
    const seen = JSON.stringify([
      await lobby(p),
      (await p.call("GET", "/api/table/campaigns")).json(),
      (await p.call("GET", `/api/admin/campaigns/${id}`)).json(),
    ]);
    expect(seen).not.toMatch(/Ash|DRAFT-SECRET|Keeps the lamp/);
  }
  expect((await draft(creator, `/api/admin/campaigns/${id}/draft`)).statusCode).toBe(404);
  expect(JSON.stringify(await sessionView(id))).not.toContain("Ash");
  expect((await db.query("SELECT 1 FROM events WHERE type = 'character-added'")).rows).toEqual([]);
  // The id of the picture opens nothing through the party's portraits.
  const file = (await db.query<{ id: string }>("SELECT id FROM files")).rows[0]?.id;
  expect((await stranger.call("GET", `/api/table/portraits/${file}`)).statusCode).toBe(404);
  // The same phone in another campaign has no draft there.
  await owner.call("POST", "/api/join", { roomCode: other.roomCode });
  expect((await draft(owner)).statusCode).toBe(404);
  // Its picture is named for the campaign the phone has left.
  expect((await owner.call("GET", portrait)).statusCode).toBe(409);
});

test("switching campaigns keeps the draft", async () => {
  const first = await campaign("First");
  const second = await campaign("Second");
  const p = await joined(first.roomCode);
  await save(p, { name: "Ash" });
  await p.call("POST", "/api/join", { roomCode: second.roomCode });
  await save(p, { name: "Birch" });
  expect((await p.call("POST", `/api/table/campaigns/${first.id}/switch`)).statusCode).toBe(204);
  expect((await draft(p)).json().name).toBe("Ash");
});

test("discarding or replacing a picture removes its file", async () => {
  const { roomCode } = await campaign();
  const p = await joined(roomCode);
  expect((await picture(p, "/api/table/draft/portrait")).statusCode).toBe(404);
  await save(p, { name: "Ash" });
  expect((await picture(p, "/api/table/draft/portrait", Buffer.from("no"))).statusCode).toBe(415);
  await picture(p, "/api/table/draft/portrait");
  await picture(p, "/api/table/draft/portrait");
  expect(await readdir(dataDir)).toHaveLength(1);
  expect((await p.call("DELETE", "/api/table/draft/portrait")).statusCode).toBe(204);
  expect(await readdir(dataDir)).toEqual([]);
  expect((await draft(p)).json().portrait).toBeUndefined();
  await picture(p, "/api/table/draft/portrait");
  await p.call("DELETE", "/api/table/draft");
  expect(await readdir(dataDir)).toEqual([]);
  expect((await db.query("SELECT 1 FROM files")).rows).toEqual([]);
});

test("Done adds one character held by the phone, which gives up the seat it had only then", async () => {
  const { id, roomCode } = await campaign();
  const p = await joined(roomCode);
  await p.call("POST", "/api/table/claim", { playerName: "Ada", newCharacter: { name: "Old", pools: {} } });
  await save(p, full);
  await picture(p, "/api/table/draft/portrait");
  expect((await lobby(p)).characters).toMatchObject([{ name: "Old", mine: true }]);

  const finished = await done(p, { playerName: "Ada", pin: "123456" });
  expect(finished.statusCode).toBe(201);
  const seen = await lobby(p);
  expect(seen.characters).toMatchObject([
    { name: "Old", heldBy: null },
    { id: finished.json().id, name: "Ash", mine: true, pin: true, heldBy: "Ada", intro: "Keeps the lamp." },
  ]);
  expect((await p.call("GET", seen.characters[1].portrait)).rawPayload).toEqual(PNG);
  const added = (await sessionView(id)).characters.find((c) => c.name === "Ash");
  expect(added).toMatchObject({ background: story, skills: { climb: 4 }, items: [{ label: "Billhook", note: "two" }] });
  const events = await db.query<{ actor: string | null; payload: { data: { origin?: string; preset?: string } } }>(
    "SELECT actor, payload FROM events WHERE type = 'character-added' AND payload->>'id' = $1",
    [finished.json().id],
  );
  expect(events.rows).toHaveLength(1);
  expect(events.rows[0]?.actor).toBeNull();
  expect(events.rows[0]?.payload.data.origin).toBe("entered");
  expect((await draft(p)).statusCode).toBe(404);
  expect((await done(p)).statusCode).toBe(404);
});

test("Done without a seat takes one", async () => {
  const { roomCode } = await campaign();
  const p = await joined(roomCode);
  await save(p, { name: "Ash" });
  expect((await done(p)).statusCode).toBe(201);
  expect((await lobby(p)).characters).toMatchObject([{ name: "Ash", mine: true, pin: false }]);
});

test("a manager's Done leaves the character for a player, and keeps the manager's own seat", async () => {
  const { id, roomCode } = await campaign();
  const manager = await joined(roomCode);
  await manager.call("POST", "/api/table/unlock", { password: PASSWORD });
  await manager.call("POST", "/api/table/claim", { playerName: "Mo", newCharacter: { name: "Mine", pools: {} } });
  const url = `/api/admin/campaigns/${id}/draft`;
  expect((await save(manager, full, url)).statusCode).toBe(200);
  await picture(manager, `${url}/portrait`);
  const portrait = (await draft(manager, url)).json().portrait as string;
  expect((await manager.call("GET", portrait)).rawPayload).toEqual(PNG);
  expect((await manager.call("POST", `${url}/done`)).statusCode).toBe(201);
  expect((await lobby(manager)).characters).toMatchObject([
    { name: "Mine", mine: true },
    { name: "Ash", heldBy: null },
  ]);
  expect((await lobby(manager)).characters[1].played).toBeUndefined();
  expect((await db.query("SELECT 1 FROM seats")).rows).toHaveLength(1);
});

test("the admin without a table cookie keeps a draft, and only managers reach the manager routes", async () => {
  const { id, roomCode } = await campaign();
  const url = `/api/admin/campaigns/${id}/draft`;
  const boss = phone(admin);
  expect((await save(boss, { name: "Ash" }, url)).statusCode).toBe(200);
  expect((await draft(boss, url)).json().name).toBe("Ash");
  expect((await draft(phone(admin), url)).statusCode).toBe(404);
  expect((await boss.call("POST", `${url}/done`)).statusCode).toBe(201);

  const player = await joined(roomCode);
  expect((await save(player, { name: "Ash" }, url)).statusCode).toBe(401);
  expect((await draft(player, url)).statusCode).toBe(401);
  expect((await save(boss, { name: "Ash" }, `/api/admin/campaigns/${crypto.randomUUID()}/draft`)).statusCode).toBe(404);
});

test("a ready-made character can be read before taking it, without any story", async () => {
  const { id, roomCode } = await campaign();
  const url = `/api/admin/campaigns/${id}/draft`;
  const boss = phone(admin);
  await save(boss, { ...full, background: story }, url);
  const character = (await boss.call("POST", `${url}/done`)).json().id as string;
  const preview = `/api/table/characters/${character}/preview`;

  const p = await joined(roomCode);
  const seen = await p.call("GET", preview);
  expect(seen.statusCode).toBe(200);
  expect(Object.keys(seen.json()).sort()).toEqual(
    ["abilities", "attributes", "fields", "id", "intro", "items", "name", "own", "pools", "skills"],
  );
  expect(seen.json().pools).toEqual({ "hit-points": { max: 9 }, "own-luck": { max: 3, label: "Luck" } });
  expect(seen.body).not.toContain("DRAFT-SECRET");

  const other = await campaign("Other");
  expect((await (await joined(other.roomCode)).call("GET", preview)).statusCode).toBe(404);
  expect((await phone().call("GET", preview)).statusCode).toBe(401);

  await p.call("POST", "/api/table/claim", { playerName: "Ada", character });
  expect((await p.call("GET", preview)).statusCode).toBe(403);
  await p.call("POST", "/api/table/leave");
  expect((await p.call("GET", preview)).statusCode).toBe(403);
});

test("a character from before origins reads as imported when it has blocks with options", () => {
  expect(originOf({ background: [{ heading: "h", text: "t" }] })).toBe("entered");
  expect(originOf({ background: [{ heading: "h", text: "t", choices: [] }] })).toBe("imported");
  expect(originOf({ origin: "entered", background: [{ heading: "h", text: "t", choices: [] }] })).toBe("entered");
});

test("a Done that fails keeps the draft and its picture", async () => {
  const { roomCode } = await campaign();
  const p = await joined(roomCode);
  await save(p, { name: "Ash" });
  await picture(p, "/api/table/draft/portrait");
  const before = (await draft(p)).json();
  await db.exec(`
    CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RAISE EXCEPTION ''refused''; END';
    CREATE TRIGGER refuse BEFORE INSERT ON seats FOR EACH ROW EXECUTE FUNCTION refuse();
  `);
  expect((await done(p)).statusCode).toBe(500);
  expect((await draft(p)).json()).toEqual(before);
  expect((await p.call("GET", before.portrait)).rawPayload).toEqual(PNG);
  expect((await db.query("SELECT kind FROM files")).rows).toEqual([{ kind: "draft-portrait" }]);
});

test("the definition a manager fills a sheet from links no rule and is theirs alone", async () => {
  const { id, roomCode, creator } = await campaign();
  const url = `/api/admin/campaigns/${id}/draft/definition`;
  const known = (await creator.call("GET", url)).json() as { presets: { id: string }[] };
  expect(known.presets.map((preset) => preset.id)).toContain("reed-walker");
  expect(JSON.stringify(known)).not.toContain("ruleEntry");
  expect((await (await joined(roomCode)).call("GET", url)).statusCode).toBe(401);
});

/** Runs `then` right after the first statement that starts with `sql`, as a request arriving in between would. */
function between(sql: string, then: () => Promise<unknown>) {
  const real = db.query.bind(db);
  let armed = true;
  db.query = (async (text: string, params?: unknown[]) => {
    const result = await real(text, params);
    if (armed && text.startsWith(sql)) {
      armed = false;
      await then();
    }
    return result;
  }) as Db["query"];
}

test("a save that Done or discard overtakes leaves no partial draft behind", async () => {
  const { roomCode } = await campaign();
  const p = await joined(roomCode);
  await save(p, { name: "Ash" });
  between("SELECT body, portrait_id", () => db.query("DELETE FROM character_drafts"));
  expect((await save(p, { name: "Ash", intro: "late" })).statusCode).toBe(404);
  expect((await db.query("SELECT 1 FROM character_drafts")).rows).toEqual([]);
});

test("Done completes a draft that lacks parts", async () => {
  const { id, roomCode } = await campaign();
  const p = await joined(roomCode);
  await save(p, { name: "Ash" });
  await db.query(`UPDATE character_drafts SET body = '{"name":"Ash"}'`);
  expect((await done(p)).statusCode).toBe(201);
  expect((await sessionView(id)).characters).toMatchObject([
    { name: "Ash", fields: {}, attributes: {}, abilities: [], items: [], background: [], pools: {} },
  ]);
});

test("a failure after the character was added does not bring the draft back", async () => {
  const { id, roomCode } = await campaign();
  const p = await joined(roomCode);
  await save(p, { name: "Ash" });
  await picture(p, "/api/table/draft/portrait");
  // The connection drops as soon as the character's event is committed.
  const transaction = db.transaction.bind(db);
  db.transaction = (async (work) => {
    let added = false;
    const result = await transaction((tx) =>
      work({
        ...tx,
        query: (async (text: string, params?: unknown[]) => {
          added ||= text.includes("INSERT INTO events");
          return tx.query(text, params);
        }) as Db["query"],
      }),
    );
    if (added) throw new Error("after");
    return result;
  }) as Db["transaction"];
  expect((await done(p)).statusCode).toBe(201);
  db.transaction = transaction;
  expect((await draft(p)).statusCode).toBe(404);
  expect((await db.query("SELECT kind FROM files")).rows).toEqual([{ kind: "portrait" }]);
  expect((await sessionView(id)).characters).toHaveLength(1);
});

test("a failed Done beside a newer draft drops its own picture", async () => {
  const { roomCode } = await campaign();
  const p = await joined(roomCode);
  await save(p, { name: "Ash" });
  await picture(p, "/api/table/draft/portrait");
  await db.exec(`
    CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RAISE EXCEPTION ''refused''; END';
    CREATE TRIGGER refuse BEFORE INSERT ON seats FOR EACH ROW EXECUTE FUNCTION refuse();
  `);
  between("DELETE FROM character_drafts", () => save(p, { name: "Birch" }));
  expect((await done(p)).statusCode).toBe(500);
  expect((await draft(p)).json().name).toBe("Birch");
  expect((await db.query("SELECT 1 FROM files")).rows).toEqual([]);
  expect(await readdir(dataDir)).toEqual([]);
});

test("an id is named once in a list", async () => {
  const { roomCode } = await campaign();
  const p = await joined(roomCode);
  const twice = <T>(entry: T) => [entry, entry];
  for (const part of [
    { own: twice({ id: "own-a", kind: "skill", label: "x", value: 1 }) },
    { abilities: twice({ id: "lamplight-ward", label: "x" }) },
    { items: twice({ id: "free-a", label: "x" }) },
  ]) {
    expect((await save(p, { name: "Ash", ...part })).statusCode, JSON.stringify(part)).toBe(400);
  }
  // Items without an id may repeat.
  expect((await save(p, { name: "Ash", items: twice({ label: "Rope" }) })).statusCode).toBe(200);
});

test("another preset takes back the card fields the old one filled, unless they were changed", async () => {
  const { roomCode } = await campaign();
  const p = await joined(roomCode);
  await save(p, { name: "Ash", preset: "reed-walker", fields: { keywords: ["Quiet"] } });
  expect((await save(p, { name: "Ash", preset: "" })).json().fields).toEqual({ keywords: ["Quiet"] });
  await save(p, { name: "Ash", preset: "reed-walker" });
  // The web app sends the fields it holds, the old preset's value among them.
  const resent = await save(p, { name: "Ash", preset: "", fields: { calling: "Reed Walker", keywords: ["Loud"] } });
  expect(resent.json().fields).toEqual({ keywords: ["Loud"] });
  await save(p, { name: "Ash", preset: "reed-walker" });
  await save(p, { name: "Ash", fields: { calling: "Lamplighter" } });
  expect((await save(p, { name: "Ash", preset: "" })).json().fields).toEqual({ calling: "Lamplighter" });
  expect((await save(p, { name: "Ash", preset: "reed-walker" })).json().fields).toEqual({ calling: "Lamplighter" });
});

test("the definition a manager fills a sheet from keeps a closed setting out", async () => {
  await createSystemStore(db).save({
    ...system,
    keywords: [...system.keywords, { id: "mirefolk", label: "Mirefolk", setting: true as const }],
  });
  const { id, creator } = await campaign();
  const url = `/api/admin/campaigns/${id}/draft/definition`;
  expect((await creator.call("GET", url)).body).toContain("Mirefolk");
  await db.query("UPDATE campaigns SET setting_closed = true WHERE id = $1", [id]);
  expect((await creator.call("GET", url)).body).not.toContain("Mirefolk");
});

test("a table draft request meant for another campaign is refused, Done of a stale tab too", async () => {
  const first = await campaign("First");
  const second = await campaign("Second");
  const phone = await joined(first.roomCode);
  const meant = (id: string) => ({ "x-hireling-draft-campaign": id });
  const call = (method: Method, url: string, id: string, payload?: object) =>
    phone.call(method, url, payload, meant(id));
  expect((await call("PUT", "/api/table/draft", first.id, { name: "Pim", intro: "Secret." })).statusCode).toBe(200);
  await phone.call("POST", "/api/join", { roomCode: second.roomCode });
  expect((await call("PUT", "/api/table/draft", second.id, { name: "Other" })).statusCode).toBe(200);

  for (const [method, url, payload] of [
    ["GET", "/api/table/draft"],
    ["PUT", "/api/table/draft", { name: "Pim", intro: "Secret." }],
    ["DELETE", "/api/table/draft"],
    ["POST", "/api/table/draft/done", { playerName: "Ada" }],
    ["GET", "/api/table/draft/portrait"],
    ["DELETE", "/api/table/draft/portrait"],
    ["GET", `/api/table/draft/portrait?campaign=${first.id}`],
  ] as [Method, string, object?][]) {
    const answer = url.includes("?")
      ? await phone.call(method, url)
      : await call(method, url, first.id, payload);
    expect([method, url, answer.statusCode]).toEqual([method, url, 409]);
  }
  const upload = await phone.call("POST", "/api/table/draft/portrait", Buffer.from("x"), {
    ...meant(first.id),
    "content-type": "multipart/form-data; boundary=x",
  });
  expect(upload.statusCode).toBe(409);
  const kept = (await call("GET", "/api/table/draft", second.id)).json() as { name: string; intro?: string };
  expect(kept).toMatchObject({ name: "Other" });
  expect(kept.intro).toBeUndefined();
  expect((await lobby(phone)).mine).toBeNull();
});
