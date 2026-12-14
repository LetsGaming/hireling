import type { FastifyInstance } from "fastify";
import { beforeEach, expect, test } from "vitest";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import type { Db } from "../src/db/db.js";
import { testDb } from "./helpers.js";

let db: Db;
let app: FastifyInstance;
const password = "correct horse battery";

beforeEach(async () => {
  db = await testDb();
  app = await buildApp({ db });
});

const setupCode = async (): Promise<string> => {
  const code = await createAdminAuth(db).issueSetupCode();
  if (!code) throw new Error("an admin already exists");
  return code;
};
const post = (url: string, payload: object, cookie?: string) =>
  app.inject({ method: "POST", url, payload, ...(cookie ? { headers: { cookie } } : {}) });
const sessionOf = (response: { cookies: { name: string; value: string }[] }) =>
  `${response.cookies[0]?.name}=${response.cookies[0]?.value}`;
const state = async (cookie = "") =>
  (await app.inject({ method: "GET", url: "/api/admin/state", headers: { cookie } })).json();

test("reports health with a reachable database", async () => {
  expect((await app.inject("/api/health")).json()).toEqual({ status: "ok" });
});

test("only the setup code creates the admin, once", async () => {
  const code = await setupCode();
  expect((await post("/api/admin/setup", { code: "WRONG", password })).statusCode).toBe(403);
  const created = await post("/api/admin/setup", { code: code.toLowerCase(), password });
  expect(created.statusCode).toBe(204);
  expect(await state(sessionOf(created))).toEqual({ hasAdmin: true, signedIn: true });
  expect((await post("/api/admin/setup", { code, password })).statusCode).toBe(403);
  expect(await createAdminAuth(db).issueSetupCode()).toBeNull();
});

test("a short password is refused", async () => {
  const code = await setupCode();
  expect((await post("/api/admin/setup", { code, password: "short" })).statusCode).toBe(400);
});

test("sign-in and sign-out", async () => {
  await createAdminAuth(db).claim(await setupCode(), password);
  expect((await post("/api/admin/login", { password: "nope nope nope" })).statusCode).toBe(401);
  const signedIn = await post("/api/admin/login", { password });
  expect(signedIn.statusCode).toBe(204);
  expect(signedIn.cookies.map((c) => [c.httpOnly, c.sameSite])).toEqual([
    [true, "Strict"],
    [true, "Strict"],
  ]);
  const cookie = sessionOf(signedIn);
  await post("/api/admin/logout", {}, cookie);
  expect((await state(cookie)).signedIn).toBe(false);
});

test("repeated failures lock the account, even for the right password, until the delay passes", async () => {
  let time = Date.now();
  const auth = createAdminAuth(db, () => new Date(time));
  await auth.claim(await setupCode(), password);
  for (let i = 0; i < 4; i++) await auth.login("wrong wrong wrong");
  expect(await auth.login(password)).toEqual({ ok: false, reason: "locked", retryAfter: 1 });
  time += 5_000;
  expect((await auth.login(password)).ok).toBe(true);
});

test("strangers failing on purpose cannot lock out a browser that signed in before", async () => {
  const auth = createAdminAuth(db);
  const tokens = await auth.claim(await setupCode(), password);
  for (let i = 0; i < 6; i++) await auth.login("wrong wrong wrong");
  expect(await auth.login(password)).toMatchObject({ ok: false, reason: "locked" });
  expect((await auth.login(password, tokens?.device)).ok).toBe(true);
});

test("parallel guesses are all counted", async () => {
  const auth = createAdminAuth(db);
  await auth.claim(await setupCode(), password);
  const results = await Promise.all(Array.from({ length: 8 }, () => auth.login("wrong wrong wrong")));
  expect(results.filter((r) => !r.ok && r.reason === "wrong-password")).toHaveLength(3);
});

test("cookies are secure over HTTPS, and the operator can force it either way", async () => {
  const code = await setupCode();
  const forced = await buildApp({ db, secureCookies: true });
  const created = await forced.inject({ method: "POST", url: "/api/admin/setup", payload: { code, password } });
  expect(created.cookies.map((c) => c.secure)).toEqual([true, true]);
  // The admin's cookies never follow the protocol: only an operator may give them to plain HTTP.
  const byDefault = await post("/api/admin/login", { password });
  expect(byDefault.cookies.map((c) => c.secure)).toEqual([true, true]);
  const plain = await buildApp({ db, secureCookies: false });
  const signedIn = await plain.inject({ method: "POST", url: "/api/admin/login", payload: { password } });
  expect(signedIn.cookies.map((c) => c.secure)).toEqual([undefined, undefined]);
});

test("sign-in attempts are rate limited per address", async () => {
  const codes: number[] = [];
  for (let i = 0; i < 12; i++) codes.push((await post("/api/admin/login", { password: "x" })).statusCode);
  expect(codes.at(-1)).toBe(429);
});

test("a locked sign-in says how long to wait", async () => {
  await createAdminAuth(db).claim(await setupCode(), password);
  for (let i = 0; i < 6; i++) await createAdminAuth(db).login("wrong wrong wrong");
  const refused = await post("/api/admin/login", { password });
  expect(refused.statusCode).toBe(429);
  expect(Number(refused.headers["retry-after"])).toBeGreaterThan(0);
  expect(Number(refused.headers["retry-after"])).toBeLessThanOrEqual(8);
});

test("a reset removes the admin and their sessions and gives a new setup code", async () => {
  const auth = createAdminAuth(db);
  const tokens = await auth.claim(await setupCode(), password);
  await db.query("INSERT INTO systems (id, name) VALUES ('s', 's')");

  const code = await auth.reset();

  expect(await state(`hireling_admin=${tokens?.session}`)).toEqual({ hasAdmin: false, signedIn: false });
  expect((await post("/api/admin/login", { password })).statusCode).toBe(401);
  expect((await db.query("SELECT 1 FROM admin_devices")).rows).toEqual([]);
  expect((await db.query("SELECT 1 FROM systems")).rows).toHaveLength(1);
  expect((await post("/api/admin/setup", { code, password: "another long password" })).statusCode).toBe(204);
});

test("a sign-in that runs while the admin is reset leaves no session behind", async () => {
  const auth = createAdminAuth(db);
  await auth.claim(await setupCode(), password);

  await Promise.all([auth.login(password), auth.reset()]);

  expect((await db.query("SELECT 1 FROM admin_sessions")).rows).toEqual([]);
  expect((await db.query("SELECT 1 FROM admin_devices")).rows).toEqual([]);
});
