import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { type Command, type SessionView, validateDefinition } from "@hireling/shared";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, expect, test } from "vitest";
import WebSocket from "ws";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import { testDb } from "./helpers.js";

const definition = JSON.parse(readFileSync(new URL("../definitions/srd-5-2-1.json", import.meta.url), "utf8"));

let app: FastifyInstance;
let admin: string;
let socket: WebSocket | undefined;

beforeEach(async () => {
  const db = await testDb();
  app = await buildApp({ db });
  const auth = createAdminAuth(db);
  admin = `hireling_admin=${(await auth.claim((await auth.issueSetupCode()) ?? "", "correct horse battery"))?.session}`;
  await app.listen({ port: 0, host: "127.0.0.1" });
});
afterEach(async () => {
  socket?.terminate();
  await app.close();
});

const post = (url: string, payload: object, cookie = "") =>
  app.inject({ method: "POST", url, payload, headers: { cookie } });
const tableCookie = (response: { cookies: { name: string; value: string }[] }) =>
  `hireling_table=${response.cookies.find((c) => c.name === "hireling_table")?.value}`;

async function phone(cookie: string) {
  const port = (app.server.address() as AddressInfo).port;
  socket = new WebSocket(`ws://127.0.0.1:${port}/api/table/socket`, { headers: { cookie } });
  const messages: { view?: SessionView; id?: string; type: string }[] = [];
  socket.on("message", (data) => messages.push(JSON.parse(String(data))));
  const until = async <T>(find: () => T | undefined): Promise<T> => {
    for (let i = 0; i < 300; i++) {
      const found = find();
      if (found !== undefined) return found;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error("timed out");
  };
  await until(() => messages[0]);
  const view = () => [...messages].reverse().find((m) => m.view)?.view as SessionView;
  return {
    view,
    until,
    async send(command: Command) {
      const id = crypto.randomUUID();
      socket?.send(JSON.stringify({ type: "command", id, command }));
      return until(() => messages.find((m) => m.id === id));
    },
  };
}

test("every bundled rule connects to another and sits in a group the list can open", () => {
  type Rule = { id: string; parent?: string; edges: { to: string }[] };
  const rules: Rule[] = definition.ruleEntries;
  const linked = new Set(rules.flatMap((r) => r.edges.map((e) => e.to)));
  const roots = rules.filter((r) => r.parent === undefined);
  expect(rules.filter((r) => !r.edges.length && !linked.has(r.id) && !roots.includes(r))).toEqual([]);
  expect(roots.length).toBeLessThan(10);
});

test("the bundled definition is valid and carries its attribution", () => {
  expect(validateDefinition(definition)).toMatchObject({ ok: true });
  expect(definition.system.attribution).toContain("System Reference Document 5.2.1");
  expect(definition.system.attribution).toContain("creativecommons.org/licenses/by/4.0");
  expect(definition.attributes).toHaveLength(6);
  expect(definition.skills).toHaveLength(18);
  expect(definition.conditions).toHaveLength(15);
  const slots = definition.pools.filter((pool: { id: string }) => pool.id.startsWith("spell-slots"));
  expect(slots.map((pool: { id: string }) => pool.id)).toEqual(Array.from({ length: 9 }, (_, n) => `spell-slots-${n + 1}`));
});

test("a session runs on the bundled definition with no book and no engine change", async () => {
  expect((await post("/api/admin/systems/bundled/srd-5-2-1", {}, admin)).statusCode).toBe(201);
  const created = await post("/api/campaigns", { name: "Demo", systemId: "srd-5-2-1", password: "the lantern road" }, admin);
  expect(created.statusCode).toBe(201);
  const joined = tableCookie(await post("/api/join", { roomCode: created.json().roomCode }));
  const claimed = await post(
    "/api/table/claim",
    { playerName: "p", newCharacter: { name: "Wren", pools: { "hit-points": 12, "spell-slots-1": 3 } } },
    joined,
  );
  expect(claimed.statusCode).toBe(204);

  const shown = (await app.inject({ url: "/api/table/definition", headers: { cookie: joined } })).json();
  expect(shown.system.attribution).toBe(definition.system.attribution);
  expect((await app.inject("/api/systems")).json()[0].attribution).toBe(definition.system.attribution);
  const rule = await app.inject({ url: "/api/table/rules/frightened", headers: { cookie: joined } });
  expect(rule.json().text).toContain("Disadvantage");

  const wren = await phone(joined);
  const id = (await wren.until(() => wren.view()?.characters[0])).id;
  const target = { kind: "character", id } as const;
  const commands: Command[] = [
    { type: "attribute.set", character: id, attribute: "wisdom", value: 14 },
    { type: "skill.set", character: id, skill: "perception", value: 4 },
    { type: "condition.add", target, condition: "frightened" },
    { type: "pool.change", target, pool: "hit-points", delta: 5 },
    { type: "pool.change", target, pool: "spell-slots-1", delta: -1 },
    { type: "test.declare", who: { character: id }, test: "ability-check", skill: "perception" },
  ];
  for (const command of commands) expect((await wren.send(command)).type).toBe("ack");

  const [character] = (await wren.until(() => (wren.view().tests.length ? wren.view() : undefined))).characters;
  expect(character?.pools["hit-points"]).toMatchObject({ value: 5, max: 12 });
  expect(character?.pools["spell-slots-1"]).toMatchObject({ value: 2, max: 3 });
  expect(character?.conditions).toMatchObject([{ condition: "frightened" }]);
  const [declared] = wren.view().tests;
  expect(declared).toMatchObject({ test: "ability-check", skill: "perception" });
  expect((await wren.send({ type: "test.outcome", declared: declared?.id ?? "", outcome: "passed" })).type).toBe("ack");
});
