// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from "vitest";
import { ApiError, request } from "../src/admin/api.ts";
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

/** A server holding one draft, whose answers a test can take away. */
function server() {
  const sent: { method: string; body: Record<string, unknown> }[] = [];
  const is = {
    kept: null as Record<string, unknown> | null,
    offline: false,
    /** Done is carried out and its answer lost. */
    lost: false,
    refuses: undefined as string | undefined,
    characters: [] as { id: string; name: string }[],
    /** What Done answers when it fails on the server. */
    fails: 0,
  };
  vi.stubGlobal("fetch", async (path: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    sent.push({ method, body });
    if (is.offline) throw new TypeError("offline");
    const answer = (status: number, json: unknown) => new Response(JSON.stringify(json), { status });
    const none = () => answer(404, { error: "not-found" });
    if (path === "/api/table") return answer(200, { characters: is.characters });
    if (method === "DELETE") {
      if (!is.kept) return none();
      is.kept = null;
      return new Response(null, { status: 204 });
    }
    if (path.endsWith("/done")) {
      if (!is.kept) return none();
      is.characters.push({ id: "pim", name: String(is.kept["name"]) });
      is.kept = null;
      if (is.fails) return answer(is.fails, { error: "Broken." });
      if (is.lost) throw new TypeError("offline");
      return answer(201, { id: "pim" });
    }
    if (method === "PUT") {
      if (is.refuses && is.refuses in body) return answer(400, { error: "invalid" });
      is.kept = { ...is.kept, ...body };
    }
    return is.kept ? answer(200, is.kept) : none();
  });
  const done = () => request("POST", "/api/table/draft/done", { json: {} });
  return { is, sent, done, puts: () => sent.filter((s) => s.method === "PUT").map((s) => s.body) };
}

async function started() {
  const at = server();
  const store = createDraftStore("/api/table/draft");
  store.send(name("Pim"), definition);
  await store.save();
  return { ...at, store };
}

const rope = { type: "entry.add", character: "", kind: "item", label: "Rope" } as const;
const intro = { type: "character.intro", character: "", text: "Rows." } as const;

test("saves again after a draft is discarded", async () => {
  const { store, puts } = await started();
  await store.discard();
  store.send(name("Pam"), definition);
  await store.save();
  expect(puts().at(-1)).toEqual({ name: "Pam" });
});

test("a Done whose answer is lost counts as added, and nothing is saved for it again", async () => {
  const { store, is, puts, done } = await started();
  is.lost = true;
  await expect(store.finish(done)).resolves.toBe(false);
  expect(store.state).toMatchObject({ added: "Pim", stored: false, draft: { name: "" } });
  expect(puts()).toHaveLength(1);
});

test("a Done that cannot be checked holds every save until the draft has been read", async () => {
  const { store, is, puts, done } = await started();
  await expect(
    store.finish(async () => {
      await done();
      is.offline = true;
      throw new ApiError(0, "");
    }),
  ).rejects.toThrow();
  store.send(rope, definition);
  await store.save();
  is.offline = false;
  await store.save();
  expect(puts()).toHaveLength(1);
  expect(store.state.added).toBe("Pim");
});

test("a Done that never arrived keeps the draft and saves on", async () => {
  const { store, puts } = await started();
  await expect(store.finish(() => Promise.reject(new ApiError(0, "")))).rejects.toThrow();
  store.send(rope, definition);
  await store.save();
  expect(puts()).toHaveLength(2);
  expect(store.state.added).toBe("");
});

test("counts as unsaved while a save is on its way and before there is a name", async () => {
  const slow = slowServer();
  const store = createDraftStore("/api/table/draft");
  store.send(intro, definition);
  expect(store.unsaved).toBe(true);
  store.send(name("Pim"), definition);
  await settle();
  expect(store.unsaved).toBe(true);
  slow.answer();
  await store.save();
  expect(store.unsaved).toBe(false);
});

test("says that ready-made values are still to come until the preset is saved", async () => {
  const { store, is } = await started();
  is.offline = true;
  store.preset("reed");
  await store.save();
  expect(store.state.filling).toBe(true);
  is.offline = false;
  await store.save();
  expect(store.state.filling).toBe(false);
});

test("a refused part is named and does not hold up the others", async () => {
  const { store, is, puts, done } = await started();
  is.refuses = "items";
  store.send(rope, definition);
  await store.save();
  expect(store.state.problem).toContain("Items");
  store.send(intro, definition);
  await store.save();
  expect(puts().at(-1)).toEqual({ name: "Pim", intro: "Rows." });
  expect(store.state.problem).toContain("Items");
  await expect(store.finish(done)).resolves.toBe(false);
  is.refuses = undefined;
  store.send({ ...rope, label: "Oar" }, definition);
  await store.save();
  expect(store.state.problem).toBe("");
  await expect(store.finish(done)).resolves.toBe(true);
});

test("a picture without a connection says that one is needed", async () => {
  const { store, is } = await started();
  is.offline = true;
  await expect(store.portrait(new File(["x"], "a.png"))).rejects.toThrow("needs a connection");
});

test("a Done the server failed after adding the character counts as added", async () => {
  const { store, is, done } = await started();
  is.fails = 502;
  await expect(store.finish(done)).resolves.toBe(false);
  expect(store.state).toMatchObject({ added: "Pim", discarded: "" });
});

test("a Done for a draft discarded elsewhere does not say that it was added", async () => {
  const { store, is, done } = await started();
  is.characters.push({ id: "old", name: "Pim" });
  store.knows(["old"]);
  is.kept = null;
  await expect(store.finish(done)).resolves.toBe(false);
  expect(store.state).toMatchObject({ added: "", discarded: "Pim", draft: { name: "" } });
});

test("discard asks the server even without a draft seen there, and takes not found for done", async () => {
  const { sent } = server();
  const store = createDraftStore("/api/table/draft");
  await expect(store.discard()).resolves.toBe(true);
  expect(sent.map((s) => s.method)).toEqual(["DELETE"]);
});

test("nothing is sent for a campaign the phone has left, and it is sent on the way back", async () => {
  server();
  const headers: (string | undefined)[] = [];
  const through = fetch;
  vi.stubGlobal("fetch", (path: string, init: RequestInit = {}) => {
    headers.push((init.headers as Record<string, string> | undefined)?.["x-hireling-draft-campaign"]);
    return through(path, init);
  });
  localStorage.setItem("hireling.campaign", "c1");
  const store = createDraftStore("/api/table/draft", "c1");
  store.send(name("Pim"), definition);
  await store.save();
  localStorage.setItem("hireling.campaign", "c2");
  store.send(intro, definition);
  await store.save();
  expect(headers).toEqual(["c1"]);
  expect(store.unsaved).toBe(true);
  expect(store.state.problem).toContain("another campaign");
  localStorage.setItem("hireling.campaign", "c1");
  await store.save();
  expect(headers).toEqual(["c1", "c1"]);
  expect(store.state.problem).toBe("");
  localStorage.clear();
});
