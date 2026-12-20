import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, expect, test } from "vitest";
import WebSocket from "ws";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import { digest } from "../src/auth/secrets.js";
import type { Db } from "../src/db/db.js";
import { createSystemStore } from "../src/systems/store.js";
import { testDb } from "./helpers.js";
import { definition } from "./session-fixtures.js";

const PASSWORD = "the lantern road";

let db: Db;
let app: FastifyInstance;
let admin: string;

beforeEach(async () => {
  db = await testDb();
  app = await buildApp({ db });
  await createSystemStore(db).save(definition);
  const auth = createAdminAuth(db);
  admin = `hireling_admin=${(await auth.claim((await auth.issueSetupCode()) ?? "", "correct horse battery"))?.session}`;
});
afterEach(() => app.close());

type Method = "GET" | "POST" | "PUT" | "DELETE";

/** A browser that keeps what it is told to keep, and drops what it is told to drop. */
function phone(initial: Record<string, string> = {}) {
  const jar = new Map(Object.entries(initial));
  const header = () => [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
  async function call(method: Method, url: string, payload?: object, extra = "") {
    const response = await app.inject({
      method,
      url,
      headers: { cookie: [header(), extra].filter(Boolean).join("; ") },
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

async function campaign(name: string) {
  const creator = phone();
  const created = await creator.call("POST", "/api/campaigns", { name, systemId: "emberdeep", password: PASSWORD }, admin);
  const { id, roomCode } = created.json() as { id: string; roomCode: string };
  return { id, roomCode, creator };
}
const join = (p: Phone, roomCode: string) => p.call("POST", "/api/join", { roomCode });
const claim = (p: Phone, payload: object) => p.call("POST", "/api/table/claim", { playerName: "p", ...payload });
const character = (name: string) => ({ newCharacter: { name, pools: { "hit-points": 8 } } });
const list = async (p: Phone) => (await p.call("GET", "/api/table/campaigns")).json();
const lobby = async (p: Phone) => (await p.call("GET", "/api/table")).json();
const switchTo = async (p: Phone, id: string) => (await p.call("POST", `/api/table/campaigns/${id}/switch`)).statusCode;
const remove = async (p: Phone, id: string) => (await p.call("DELETE", `/api/table/campaigns/${id}`)).statusCode;
const heldSeats = async () =>
  (await db.query("SELECT 1 FROM seats s WHERE EXISTS (SELECT 1 FROM devices d WHERE d.seat_id = s.id)")).rows.length;

async function twoSeats() {
  const first = await campaign("First");
  const second = await campaign("Second");
  const p = phone();
  await join(p, first.roomCode);
  await claim(p, character("Ash"));
  await join(p, second.roomCode);
  await claim(p, { gm: true }).then(async (refused) => {
    expect(refused.statusCode).toBe(403);
    await p.call("POST", "/api/table/unlock", { password: PASSWORD });
    expect((await claim(p, { gm: true })).statusCode).toBe(204);
  });
  return { first, second, p };
}

test("a phone keeps both seats and switches both ways", async () => {
  const { first, second, p } = await twoSeats();
  expect(await heldSeats()).toBe(2);
  expect(await list(p)).toEqual([
    { id: first.id, name: "First", active: false, seat: "player", character: "Ash" },
    { id: second.id, name: "Second", active: true, seat: "gm" },
  ]);
  expect(await switchTo(p, first.id)).toBe(204);
  expect(await lobby(p)).toMatchObject({ campaign: { id: first.id }, manages: false });
  expect((await lobby(p)).characters).toMatchObject([{ name: "Ash", mine: true }]);
  expect(await switchTo(p, second.id)).toBe(204);
  expect(await lobby(p)).toMatchObject({ campaign: { id: second.id }, manages: true, hasGm: true });
  expect(await heldSeats()).toBe(2);
});

test("switching rotates the token, and joining a held campaign switches to it", async () => {
  const { first, second, p } = await twoSeats();
  const before = p.jar.get("hireling_table") as string;
  expect(await switchTo(p, first.id)).toBe(204);
  const inFirst = p.jar.get("hireling_table") as string;
  expect((await phone({ hireling_table: before }).call("GET", "/api/table")).statusCode).toBe(401);
  expect((await join(p, second.roomCode)).statusCode).toBe(204);
  expect((await phone({ hireling_table: inFirst }).call("GET", "/api/table")).statusCode).toBe(401);
  expect(await lobby(p)).toMatchObject({ campaign: { id: second.id }, manages: true, hasGm: true });
  // The two creators, and one device per campaign for this phone.
  expect((await db.query("SELECT 1 FROM devices")).rows).toHaveLength(4);
  const { rows } = await db.query("SELECT 1 FROM devices WHERE phone_hash = $1", [digest(p.jar.get("hireling_phone") ?? "")]);
  expect(rows).toHaveLength(2);
});

test("creating a campaign keeps the seat of the previous one", async () => {
  const first = await campaign("First");
  const p = phone();
  await join(p, first.roomCode);
  await claim(p, character("Ash"));
  await p.call("POST", "/api/campaigns", { name: "Mine", systemId: "emberdeep", password: PASSWORD }, admin);
  expect(await list(p)).toMatchObject([
    { name: "First", active: false, seat: "player" },
    { name: "Mine", active: true, seat: null },
  ]);
  expect(await heldSeats()).toBe(1);
});

test("a PIN can still be first set after the phone switched away and back", async () => {
  const { first, p } = await twoSeats();
  await switchTo(p, first.id);
  expect((await p.call("POST", "/api/table/pin", { pin: "123456" })).statusCode).toBe(204);
});

test("switching closes the socket of the previous campaign", async () => {
  const { first, p } = await twoSeats();
  await app.listen({ port: 0, host: "127.0.0.1" });
  const port = (app.server.address() as AddressInfo).port;
  const socket = new WebSocket(`ws://127.0.0.1:${port}/api/table/socket`, { headers: { cookie: p.header() } });
  const closed = new Promise<number>((resolve) => socket.on("close", resolve));
  await new Promise((resolve) => socket.once("message", resolve));
  expect(await switchTo(p, first.id)).toBe(204);
  expect(await closed).toBe(4401);
});

test("a phone with only the old table cookie is taken in without joining again", async () => {
  const { id, roomCode } = await campaign("Old");
  const old = phone();
  await join(old, roomCode);
  await claim(old, character("Ash"));
  await db.query("UPDATE devices SET phone_hash = NULL");
  old.jar.delete("hireling_phone");
  const table = old.jar.get("hireling_table");

  expect(await list(old)).toEqual([{ id, name: "Old", active: true, seat: "player", character: "Ash" }]);
  expect(old.jar.has("hireling_phone")).toBe(true);
  expect(old.jar.get("hireling_table")).toBe(table);
  expect((await db.query("SELECT 1 FROM devices WHERE seat_id IS NOT NULL AND phone_hash IS NOT NULL")).rows).toHaveLength(1);
});

test("an old phone that joins a second campaign at once keeps the first", async () => {
  const first = await campaign("First");
  const second = await campaign("Second");
  const old = phone();
  await join(old, first.roomCode);
  await claim(old, character("Ash"));
  await db.query("UPDATE devices SET phone_hash = NULL");
  old.jar.delete("hireling_phone");

  await join(old, second.roomCode);
  expect(await list(old)).toMatchObject([
    { id: first.id, seat: "player", active: false },
    { id: second.id, seat: null, active: true },
  ]);
});

test("removing a campaign frees the seat, keeps the character and ends management", async () => {
  const { first, second, p } = await twoSeats();
  expect(await remove(p, second.id)).toBe(204);
  expect(p.jar.has("hireling_table")).toBe(false);
  expect(await list(p)).toMatchObject([{ id: first.id, active: false }]);
  expect(await heldSeats()).toBe(1);
  expect(await switchTo(p, second.id)).toBe(404);
  await join(p, second.roomCode);
  expect(await lobby(p)).toMatchObject({ manages: false, mine: null });
  expect((await p.call("GET", `/api/admin/campaigns/${second.id}`)).statusCode).toBe(401);

  // Removing one that is not in use leaves the one in use alone.
  expect(await remove(p, first.id)).toBe(204);
  expect(await lobby(p)).toMatchObject({ campaign: { id: second.id } });
  expect((await lobby(second.creator)).manages).toBe(true);
  await join(p, first.roomCode);
  expect((await lobby(p)).characters).toMatchObject([{ name: "Ash", heldBy: null }]);
});

test("a removed phone that returns is still the one that may set its character's first PIN", async () => {
  const { first, p } = await twoSeats();
  const id = (await switchTo(p, first.id), (await lobby(p)).characters[0].id as string);
  await remove(p, first.id);
  await join(p, first.roomCode);
  expect((await claim(p, { character: id })).statusCode).toBe(204);
  expect((await p.call("POST", "/api/table/pin", { pin: "123456" })).statusCode).toBe(204);
});

test("another phone cannot see, switch to or remove your campaign", async () => {
  const { first, second, p } = await twoSeats();
  const stranger = phone();
  await join(stranger, first.roomCode);
  expect(await list(stranger)).toEqual([{ id: first.id, name: "First", active: true, seat: null }]);
  expect(await switchTo(stranger, second.id)).toBe(404);
  expect(await remove(stranger, second.id)).toBe(404);
  expect(await switchTo(phone(), second.id)).toBe(404);
  expect(await remove(phone(), second.id)).toBe(404);
  expect(await list(phone())).toEqual([]);
  expect(await heldSeats()).toBe(2);
  expect(await lobby(p)).toMatchObject({ campaign: { id: second.id }, manages: true });
});

const aged = (name: string, days: number) =>
  expect.objectContaining({ name, maxAge: days * 24 * 3600, httpOnly: true, sameSite: "Strict", path: "/api" });

test("the list renews both cookies, and a lobby answer only the phone's", async () => {
  const { first, p } = await twoSeats();
  // A lobby answer that arrives after a switch must not write the old table cookie back.
  expect((await p.call("GET", "/api/table")).cookies).toEqual([aged("hireling_phone", 365)]);
  expect((await p.call("GET", "/api/table/campaigns")).cookies).toEqual(
    expect.arrayContaining([aged("hireling_table", 180), aged("hireling_phone", 365)]),
  );
  // With no campaign in use there is still the phone to keep.
  await remove(p, (await lobby(p)).campaign.id);
  expect((await p.call("GET", "/api/table/campaigns")).cookies.map((c) => c.name)).toEqual(["hireling_phone"]);
  expect(await list(p)).toMatchObject([{ id: first.id }]);
});

test("a changed password also reaches a campaign the phone is not using", async () => {
  const { first, second, p } = await twoSeats();
  await switchTo(p, first.id);
  const changed = await second.creator.call("PUT", `/api/admin/campaigns/${second.id}/password`, {
    password: "a different lantern",
  });
  expect(changed.statusCode).toBe(204);
  expect(await switchTo(p, second.id)).toBe(204);
  expect(await lobby(p)).toMatchObject({ manages: false, mine: null });
});

test("the admin changing a password keeps it on the admin's own phone, in use or not", async () => {
  const { first, second, p } = await twoSeats();
  await switchTo(p, first.id);
  const changed = await p.call("PUT", `/api/admin/campaigns/${second.id}/password`, { password: "a different lantern" }, admin);
  expect(changed.statusCode).toBe(204);
  await switchTo(p, second.id);
  expect(await lobby(p)).toMatchObject({ manages: true, hasGm: true });
  expect((await lobby(second.creator)).manages).toBe(false);
});

const phonesOfDevices = async () =>
  (await db.query<{ phone_hash: string | null }>("SELECT phone_hash FROM devices ORDER BY token_hash")).rows;

test("a linked device's table cookie does not move it to the phone cookie sent with it", async () => {
  const { first, second, p } = await twoSeats();
  const stranger = phone();
  await join(stranger, first.roomCode);
  const thief = phone({
    hireling_table: p.jar.get("hireling_table") as string,
    hireling_phone: stranger.jar.get("hireling_phone") as string,
  });
  const before = await phonesOfDevices();
  await thief.call("GET", "/api/table");
  expect(await list(thief)).toMatchObject([{ id: first.id, active: false }]);
  expect(await switchTo(thief, second.id)).toBe(404);
  expect(await phonesOfDevices()).toEqual(before);

  // Even a join with the copy, which retires its token, leaves the campaign on its own phone.
  await join(thief, first.roomCode);
  expect(await switchTo(p, second.id)).toBe(204);
  expect(await lobby(p)).toMatchObject({ campaign: { id: second.id }, manages: true, hasGm: true });
});

test("first requests sent together by an old phone give it one phone cookie", async () => {
  const { id, roomCode } = await campaign("Old");
  const old = phone();
  await join(old, roomCode);
  await db.query("UPDATE devices SET phone_hash = NULL");
  const table = old.jar.get("hireling_table") as string;
  const answers = await Promise.all(
    ["/api/table", "/api/table/campaigns", "/api/table"].map((url) => phone({ hireling_table: table }).call("GET", url)),
  );
  const given = answers.map((a) => a.cookies.find((c) => c.name === "hireling_phone")?.value);
  expect(given[0]).toBeTruthy();
  expect(new Set(given).size).toBe(1);
  expect(await list(phone({ hireling_table: table, hireling_phone: given[0] as string }))).toMatchObject([
    { id, active: true },
  ]);
});

test("a phone cookie the server does not know is replaced", async () => {
  const { roomCode } = await campaign("First");
  const p = phone({ hireling_phone: "planted" });
  await join(p, roomCode);
  expect(p.jar.get("hireling_phone")).not.toBe("planted");
  expect((await db.query("SELECT 1 FROM devices WHERE phone_hash = $1", [digest("planted")])).rows).toEqual([]);
});

test("over HTTPS the phone cookie is bound to this host, and the plain name is ignored", async () => {
  const first = await campaign("First");
  const second = await campaign("Second");
  const attacker = phone();
  await join(attacker, first.roomCode);
  const known = attacker.jar.get("hireling_phone") as string;

  await app.close();
  app = await buildApp({ db, secureCookies: true });
  const victim = phone({ hireling_phone: known });
  const joined = await join(victim, second.roomCode);
  expect(joined.cookies).toContainEqual(
    expect.objectContaining({ name: "__Host-hireling_phone", path: "/", secure: true, httpOnly: true }),
  );
  expect(victim.jar.get("__Host-hireling_phone")).not.toBe(known);
  expect(await list(victim)).toMatchObject([{ id: second.id }]);
  expect(await list(phone({ hireling_phone: known }))).toEqual([]);
});

test("behind a proxy that hides HTTPS, the host-bound cookie is still read", async () => {
  const { id, roomCode } = await campaign("First");
  const p = phone();
  await join(p, roomCode);
  const bound = phone({ "__Host-hireling_phone": p.jar.get("hireling_phone") as string });
  expect(await list(bound)).toMatchObject([{ id }]);
});

test("a removed campaign closes its socket and a copy of its cookie is signed out", async () => {
  const { second, p } = await twoSeats();
  const copy = p.jar.get("hireling_table") as string;
  await app.listen({ port: 0, host: "127.0.0.1" });
  const port = (app.server.address() as AddressInfo).port;
  const socket = new WebSocket(`ws://127.0.0.1:${port}/api/table/socket`, { headers: { cookie: p.header() } });
  const closed = new Promise<number>((resolve) => socket.on("close", resolve));
  await new Promise((resolve) => socket.once("message", resolve));
  expect(await remove(p, second.id)).toBe(204);
  expect(await closed).toBe(4401);
  expect((await phone({ hireling_table: copy }).call("GET", "/api/table")).statusCode).toBe(401);
});

test("a revived device starts without a seat or the right to manage", async () => {
  const { second, p } = await twoSeats();
  await remove(p, second.id);
  await db.query(
    `UPDATE devices SET manages = true, seat_id = (SELECT id FROM seats WHERE kind = 'gm') WHERE removed`,
  );
  await join(p, second.roomCode);
  expect(await lobby(p)).toMatchObject({ manages: false, mine: null });
});

test("freeing a seat keeps the manager's own phone's device, also one not in use", async () => {
  const { first, second, p } = await twoSeats();
  await switchTo(p, first.id);
  const freed = await p.call("POST", `/api/admin/campaigns/${second.id}/free`, { gm: true }, admin);
  expect(freed.statusCode).toBe(204);
  expect(await list(p)).toMatchObject([
    { id: first.id, seat: "player" },
    { id: second.id, seat: null },
  ]);
});
