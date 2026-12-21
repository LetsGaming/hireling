// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createMemoryHistory } from "vue-router";

let calls: string[] = [];
let sockets = 0;
let mounted: VueWrapper | undefined;
let replies: Record<string, { status?: number; body?: unknown }>;

const hit = { id: "drying", title: "Drying off", summary: "Ends being soaked.", page: 4 };
const entry = {
  id: "soaked",
  title: "Soaked",
  summary: "Slows you.",
  text: "Slows you until dry.",
  page: 7,
  book: false,
  sections: [],
  connected: [{ type: "reference", direction: "to", id: "drying", title: "Drying off" }],
};

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  calls = [];
  sockets = 0;
  replies = {
    "/api/systems": { body: [{ id: "demo", name: "Demo book" }, { id: "second", name: "Second book" }] },
    "/api/library/demo/rules?q=": { body: [hit] },
    "/api/library/demo/rules?q=&warned=1": { body: [hit, { ...hit, id: "cellar", title: "Cellar", audience: "gm" }] },
    "/api/library/demo/rules/soaked": { body: entry },
    "/api/library/demo/rules/cellar": { status: 404, body: { error: "Not found." } },
    "/api/library/demo/rules/cellar?warned=1": { body: { ...entry, id: "cellar", title: "Cellar", audience: "gm" } },
    "/api/admin/state": { body: { hasAdmin: true, signedIn: true } },
    "/api/table": { status: 401, body: { error: "Join with a room code first." } },
    "/api/table/campaigns": { body: [] },
  };
  vi.stubGlobal(
    "WebSocket",
    class {
      constructor() {
        sockets += 1;
      }
      close() {}
    },
  );
  vi.stubGlobal("fetch", async (path: string) => {
    calls.push(path);
    const reply = replies[path];
    if (!reply) throw new Error(`no reply for ${path}`);
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
  });
});
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  vi.unstubAllGlobals();
});

async function open(path: string) {
  const [{ default: App }, { createAppRouter }] = await Promise.all([
    import("../src/App.vue"),
    import("../src/router.ts"),
  ]);
  const router = createAppRouter(createMemoryHistory());
  await router.push(path);
  mounted = mount(App, { global: { plugins: [router] }, attachTo: document.body });
  await flushPromises();
  return { app: mounted, router };
}

const hrefs = (app: VueWrapper) => app.findAll("a").map((a) => a.attributes("href"));
const show = (app: VueWrapper) => app.get(".chapters button");
const tableCalls = () => calls.filter((path) => path.startsWith("/api/table"));

test("the start screen offers the rulebooks before anything else", async () => {
  const { app } = await open("/");
  const links = hrefs(app);
  expect(links).toContain("/books/second");
  expect(links.indexOf("/books/demo")).toBeLessThan(links.indexOf("/join"));
  expect(app.get(".start h2").text()).toBe("Rulebooks");
});

test("only the books stand under the rulebooks heading", async () => {
  const { app } = await open("/");
  const under = (title: string) =>
    app.findAll(".start section").find((section) => section.get("h2").text() === title);
  expect(under("Rulebooks")?.findAll("a").map((a) => a.attributes("href"))).toEqual(["/books/demo", "/books/second"]);
  expect(under("Campaigns")?.findAll("a").map((a) => a.attributes("href"))).toEqual(["/join", "/campaigns/new"]);
  expect(under("This server")?.findAll("a").map((a) => a.attributes("href"))).toEqual(["/admin"]);
});

test("a book is browsed and searched without a campaign, and offers to start one", async () => {
  const { app } = await open("/books/demo");
  expect(app.get("h1").text()).toBe("Demo book");
  expect(hrefs(app)).toContain("/books/demo/drying");
  expect(hrefs(app)).toContain("/campaigns/new?system=demo");
  expect(tableCalls()).toEqual([]);
  expect(sockets).toBe(0);
});

test("GM and setting chapters are asked for only after the warning", async () => {
  const { app, router } = await open("/books/demo");
  expect(app.text()).not.toContain("Cellar");
  expect(calls.some((path) => path.includes("warned"))).toBe(false);
  await show(app).trigger("click");
  await flushPromises();
  expect(hrefs(app)).toContain("/books/demo/cellar");
  expect(app.get('a[href="/books/demo/cellar"]').text()).toContain("GM only");
  expect(app.get('a[href="/books/demo/drying"]').text()).not.toContain("GM only");

  await router.push("/books/demo/cellar");
  await flushPromises();
  expect(app.get("h1").text()).toBe("Cellar");
  expect(app.text()).toContain("GM only");
});

test("a linked term leads on inside the book", async () => {
  const { app } = await open("/books/demo/soaked");
  expect(app.text()).toContain("Slows you until dry.");
  expect(hrefs(app)).toContain("/books/demo/drying");
  expect(app.text()).not.toContain("Open book page");
  expect(tableCalls()).toEqual([]);
  expect(sockets).toBe(0);
});

test("an entry of a hidden chapter opens after the warning", async () => {
  const { app } = await open("/books/demo/cellar");
  expect(app.text()).toContain("hidden chapter");
  await show(app).trigger("click");
  await flushPromises();
  expect(app.get("h1").text()).toBe("Cellar");
});

test("a book that is not there is said so", async () => {
  replies["/api/library/gone/rules?q="] = { status: 404, body: { error: "Not found." } };
  const { app } = await open("/books/gone");
  expect(app.text()).toContain("There is no rulebook at that address.");
});

test("a campaign started from a book has that book chosen", async () => {
  const { app } = await open("/campaigns/new?system=second");
  expect((app.get("select").element as HTMLSelectElement).value).toBe("second");
});
