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
  expect(signedIn.headers["set-cookie"]).toMatch(/HttpOnly.*SameSite=Strict|SameSite=Strict.*HttpOnly/);
  const cookie = sessionOf(signedIn);
  await post("/api/admin/logout", {}, cookie);
  expect((await state(cookie)).signedIn).toBe(false);
});

test("repeated failures lock the account, even for the right password, until the delay passes", async () => {
  let time = Date.now();
  const auth = createAdminAuth(db, () => new Date(time));
  await auth.claim(await setupCode(), password);
  for (let i = 0; i < 4; i++) await auth.login("wrong wrong wrong");
  expect(await auth.login(password)).toEqual({ ok: false, reason: "locked" });
  time += 5_000;
  expect((await auth.login(password)).ok).toBe(true);
});

test("sign-in attempts are rate limited per address", async () => {
  const codes: number[] = [];
  for (let i = 0; i < 12; i++) codes.push((await post("/api/admin/login", { password: "x" })).statusCode);
  expect(codes.at(-1)).toBe(429);
});
