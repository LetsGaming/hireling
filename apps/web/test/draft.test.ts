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
