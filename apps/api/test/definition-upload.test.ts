import { readFileSync } from "node:fs";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, expect, test } from "vitest";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import { testDb } from "./helpers.js";

const fragment = JSON.parse(readFileSync(new URL("../../../fixtures/systems/d20-fragment.json", import.meta.url), "utf8"));

let app: FastifyInstance;
let cookie: string;

beforeEach(async () => {
  const db = await testDb();
  app = await buildApp({ db });
  const auth = createAdminAuth(db);
  cookie = `hireling_admin=${(await auth.claim((await auth.issueSetupCode()) ?? "", "correct horse battery"))?.session}`;
});
afterEach(() => app.close());

const upload = (payload: string | object, headers: Record<string, string> = { cookie }) =>
  app.inject({
    method: "POST",
    url: "/api/admin/systems",
    headers: { "content-type": "application/json", ...headers },
    payload: typeof payload === "string" ? payload : JSON.stringify(payload),
  });
const installed = async () => (await app.inject("/api/systems")).json() as { id: string }[];
const changed = (change: (copy: typeof fragment) => void) => {
  const copy = structuredClone(fragment);
  change(copy);
  return copy;
};

test("only the admin installs, lists or uploads definitions", async () => {
  expect((await upload(fragment, {})).statusCode).toBe(401);
  // Refused before the body is looked at.
  expect((await upload("{", {})).statusCode).toBe(401);
  expect((await app.inject("/api/admin/systems/bundled")).statusCode).toBe(401);
  expect((await app.inject({ method: "POST", url: "/api/admin/systems/bundled/srd-5-2-1" })).statusCode).toBe(401);
  expect(await installed()).toEqual([]);
});

test("a valid file is installed, and installing it again adds a version", async () => {
  expect((await upload(fragment)).json()).toEqual({ systemId: "emberdeep", version: 1 });
  expect((await upload(fragment)).json()).toEqual({ systemId: "emberdeep", version: 2 });
  expect(await installed()).toEqual([{ id: "emberdeep", name: "Emberdeep" }]);
});

test("a bundled definition is listed and installed once it is asked for", async () => {
  const list = async () => (await app.inject({ url: "/api/admin/systems/bundled", headers: { cookie } })).json();
  expect(await list()).toMatchObject([{ id: "srd-5-2-1", installed: false }]);
  const install = (id: string) =>
    app.inject({ method: "POST", url: `/api/admin/systems/bundled/${id}`, headers: { cookie } });
  expect((await install("..%2F..%2Fpackage")).statusCode).toBe(404);
  expect((await install("srd-5-2-1")).statusCode).toBe(201);
  expect(await list()).toMatchObject([{ installed: true }]);
});

test("what does not validate is refused with a readable message", async () => {
  const refused = await upload(changed((d) => (d.skills[0].attribute = "luck")));
  expect(refused.statusCode).toBe(422);
  expect(refused.json().error).toBe(
    'This is not a valid definition file. skill climb: unknown attributes id "luck".',
  );
  expect((await upload([])).json().error).toContain("must be object");
  expect((await upload({})).json().error).toContain("And ");
  expect((await upload("{")).json().error).toBe("The file is not JSON that can be read.");
  expect(await installed()).toEqual([]);
});

const nested = (depth: number) => "[".repeat(depth) + "]".repeat(depth);

test.each([
  ["a file over the size limit", () => `"${"a".repeat(10 * 1024 * 1024)}"`, 413, "too large"],
  ["very deep nesting", () => nested(100_000), 422, "nested too deeply"],
  ["a list without end", () => ({ ...fragment, skills: Array(1001).fill({}) }), 422, "more than 1000 entries"],
  ["too many values", () => ({ a: Array(600).fill(Array(1000).fill(1)) }), 422, "too many values"],
  ["a long id", () => changed((d) => (d.keywords[0].id = "a".repeat(81))), 422, "an id is longer"],
  ["a reserved id", () => changed((d) => (d.keywords[0].id = "constructor")), 422, "cannot be an id"],
  ["a long name", () => changed((d) => (d.system.name = "a".repeat(501))), 422, "a name is longer"],
  ["a long text", () => changed((d) => (d.ruleEntries[0].summary = "a".repeat(100_001))), 422, "a text is longer"],
  ["a NUL", () => changed((d) => (d.system.name = "a\u0000")), 422, "control characters"],
  ["half a surrogate pair", () => changed((d) => (d.system.name = "a\ud800")), 422, "control characters"],
  ["a prototype key", () => '{"__proto__": {"polluted": true}}', 400, "not JSON"],
])("%s is refused", async (_what, payload, status, words) => {
  const refused = await upload(payload());
  expect(refused.statusCode).toBe(status);
  expect(refused.json().error).toContain(words);
  expect(await installed()).toEqual([]);
});
