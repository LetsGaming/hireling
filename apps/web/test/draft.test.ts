// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from "vitest";
import { createDraftStore } from "../src/table/add/draft.ts";
import { definition } from "./table-data.ts";

afterEach(() => vi.unstubAllGlobals());

/** A server whose saves answer only when let through. */
function slowServer() {
  const asked: string[] = [];
  const waiting: (() => void)[] = [];
  vi.stubGlobal("fetch", async (path: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    asked.push(`${method} ${path}`);
    if (method === "PUT") await new Promise<void>((resolve) => waiting.push(resolve));
    return method === "DELETE"
      ? new Response(null, { status: 204 })
      : new Response(String(init.body ?? "{}"), { status: 200 });
  });
  return { asked, answer: () => waiting.shift()?.() };
}

const settle = () => new Promise((resolve) => setTimeout(resolve));
const name = (text: string) => ({ type: "character.name", character: "", name: text }) as const;

test.each(["finish", "discard"] as const)("%s waits for the save on its way, so that none follows it", async (way) => {
  const server = slowServer();
  const store = createDraftStore("/api/table/draft");
  store.send(name("Pim"), definition);
  await settle();
  server.answer();
  await settle();
  store.send(name("Pam"), definition);
  await settle();
  const last = () => fetch("/api/table/draft/done", { method: "POST" });
  const ended = way === "finish" ? store.finish(last) : store.discard();
  store.send(name("Late"), definition);
  await settle();
  expect(server.asked).toHaveLength(2);
  server.answer();
  await settle();
  server.answer();
  await ended;
  await settle();
  expect(server.asked.at(-1)).toBe(way === "finish" ? "POST /api/table/draft/done" : "DELETE /api/table/draft");
});

test("a save for a draft that was added or discarded elsewhere empties the form without a word", async () => {
  let gone = false;
  vi.stubGlobal("fetch", async (_path: string, init: RequestInit = {}) =>
    gone
      ? new Response(JSON.stringify({ error: "not-found" }), { status: 404 })
      : new Response(String(init.body ?? "{}"), { status: 200 }),
  );
  const store = createDraftStore("/api/table/draft");
  store.send(name("Pim"), definition);
  await store.save();
  gone = true;
  store.send(name("Pam"), definition);
  await store.save();
  expect(store.state).toMatchObject({ stored: false, problem: "", draft: { name: "" } });
  expect(store.unsaved).toBe(false);
});

test("a save refused while the draft is still there keeps what was typed", async () => {
  let refuse = false;
  vi.stubGlobal("fetch", async (_path: string, init: RequestInit = {}) =>
    refuse && init.method === "PUT"
      ? new Response(JSON.stringify({ error: "not-found" }), { status: 404 })
      : new Response(String(init.body ?? '{"name":"Pim"}'), { status: 200 }),
  );
  const store = createDraftStore("/api/table/draft");
  store.send(name("Pim"), definition);
  await store.save();
  refuse = true;
  store.send(name("Pam"), definition);
  await store.save();
  expect(store.state.draft.name).toBe("Pam");
  expect(store.state.problem).not.toBe("");
});

test("a rulebook item taken twice keeps its link once", () => {
  vi.stubGlobal("fetch", async () => new Response("{}", { status: 200 }));
  const store = createDraftStore("/api/table/draft");
  const add = { type: "entry.add", character: "", kind: "item", label: "Rope", ref: "rope" } as const;
  store.send(add, definition);
  store.send(add, definition);
  expect(store.state.draft.items).toEqual([{ id: "rope", label: "Rope" }, { label: "Rope" }]);
});
