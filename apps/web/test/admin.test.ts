// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createMemoryHistory } from "vue-router";
import App from "../src/App.vue";
import type { ReviewEntry } from "../src/admin/entries.ts";
import { createAppRouter } from "../src/router.ts";
import { device } from "../src/table/device.ts";
import { gmBody, reviewEntries, steps } from "./admin-data.ts";

type Reply = { status?: number; body?: unknown; headers?: Record<string, string> };
type Handler = Reply | ((url: URL, init: RequestInit) => Reply | Promise<Reply>);
interface Call {
  method: string;
  path: string;
  search: string;
  init: RequestInit;
}

let calls: Call[] = [];
let lastUpload: FakeXhr["upload"] | undefined;

/** Sends through the stubbed fetch, and lets a test report upload progress. */
class FakeXhr {
  upload: { onprogress: ((event: object) => void) | null } = { onprogress: null };
  status = 0;
  responseText = "";
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  private headers = new Headers();
  private controller = new AbortController();
  private method = "";
  private url = "";
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  send(body: FormData) {
    lastUpload = this.upload;
    void fetch(this.url, { method: this.method, body, signal: this.controller.signal }).then(
      async (response) => {
        this.status = response.status;
        this.headers = response.headers;
        this.responseText = await response.text();
        this.onload?.();
      },
      () => (this.controller.signal.aborted ? undefined : this.onerror?.()),
    );
  }
  abort() {
    this.controller.abort();
    this.onabort?.();
  }
  getResponseHeader(name: string) {
    return this.headers.get(name);
  }
}
let mounted: VueWrapper | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const signedIn: Record<string, Handler> = { "GET /api/admin/state": { body: { hasAdmin: true, signedIn: true } } };
test("the admin menu opens a help page that points to the setup guide", async () => {
  mockApi({ ...signedIn });
  const router = createAppRouter(createMemoryHistory());
  await router.push("/admin/help");
  mounted = mount(App, { global: { plugins: [router] }, attachTo: document.body });
  await flushPromises();
  expect(mounted.get("h1").text()).toBe("Help");
  expect(mounted.get('a[href$="/docs/setup.md"]').text()).toContain("Setup guide");
  expect(mounted.find('.admin-links a[href="/admin/help"]').exists()).toBe(true);
});

const done = { id: "j1", profile: "synthetic", status: "done", error: null, steps: steps("done", "done", "done", "done", "done"), counts: { pending: 16, accepted: 0, skipped: 0 }, fileName: "rules.pdf", playerEdition: true };

function mockApi(routes: Record<string, Handler>) {
  calls = [];
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const url = new URL(input, "http://localhost");
    const method = init.method ?? "GET";
    calls.push({ method, path: url.pathname, search: url.search, init });
    const key = `${method} ${url.pathname}`;
    const handler = routes[key] ?? (["GET /api/admin/imports", "GET /api/table/campaigns"].includes(key) ? { body: [] } : undefined);
    if (!handler) throw new Error(`no handler for ${method} ${url.pathname}`);
    const reply = typeof handler === "function" ? await handler(url, init) : handler;
    const status = reply.status ?? (reply.body === undefined ? 204 : 200);
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
      status,
      headers: { "content-type": "application/json", ...reply.headers },
    });
  });
}

async function open(path: string, routes: Record<string, Handler>) {
  mockApi(routes);
  const router = createAppRouter(createMemoryHistory());
  await router.push(path);
  await router.isReady();
  mounted = mount(App, { global: { plugins: [router] }, attachTo: document.body });
  await flushPromises();
  return { app: mounted, router };
}

const button = (app: VueWrapper, name: string | RegExp) => {
  const found = app
    .findAll("button")
    .find((b) => (typeof name === "string" ? b.text() === name : name.test(b.text())));
  if (!found) throw new Error(`no button ${name}: ${app.findAll("button").map((b) => b.text()).join(" | ")}`);
  return found;
};
const click = async (app: VueWrapper, name: string | RegExp) => {
  await button(app, name).trigger("click");
  await flushPromises();
};
const submit = async (app: VueWrapper) => {
  await app.get("form").trigger("submit");
  await flushPromises();
  // A form that leads to another screen loads it on demand.
  await vi.dynamicImportSettled();
  await flushPromises();
};
const sent = (method: string, path: string) => calls.filter((c) => c.method === method && c.path === path);
const json = (call: Call | undefined) => JSON.parse(String(call?.init.body));

describe("gate", () => {
  test("sends a new instance to setup", async () => {
    const { router } = await open("/admin", { "GET /api/admin/state": { body: { hasAdmin: false, signedIn: false } } });
    expect(router.currentRoute.value.name).toBe("setup");
  });

  test("sends a signed-out admin to sign-in and remembers the target", async () => {
    const { router } = await open("/admin/imports/j1", {
      "GET /api/admin/state": { body: { hasAdmin: true, signedIn: false } },
    });
    expect(router.currentRoute.value.name).toBe("sign-in");
    expect(router.currentRoute.value.query["next"]).toBe("/admin/imports/j1");
  });

  test("says so when the server does not answer", async () => {
    const { app } = await open("/admin", {
      "GET /api/admin/state": () => {
        throw new TypeError("offline");
      },
    });
    expect(app.text()).toContain("The server does not answer");
    expect(button(app, "Try again")).toBeTruthy();
  });
});

describe("unreachable", () => {
  test("disables the button while checking and says when there was still no answer", async () => {
    let answer: (() => void) | undefined;
    let slow = false;
    const { app } = await open("/admin", {
      "GET /api/admin/state": () =>
        new Promise<Reply>((_resolve, reject) => {
          answer = () => reject(new TypeError("offline"));
          if (!slow) answer();
        }),
    });
    slow = true;
    await click(app, "Try again");
    expect(button(app, "Checking").element.disabled).toBe(true);
    answer?.();
    await flushPromises();
    answer?.();
    await flushPromises();
    expect(app.get("[role=status].result").text()).toMatch(/Still no answer at \d\d:\d\d:\d\d/);
    expect(button(app, "Try again").element.disabled).toBe(false);
    expect(document.activeElement).toBe(button(app, "Try again").element);
  });
});

test("names each page in the browser title", async () => {
  const { router } = await open("/admin/sign-in", { "GET /api/admin/state": { body: { hasAdmin: true, signedIn: false } } });
  expect(document.title).toBe("Admin sign-in | Hireling");
  await router.push("/");
  expect(document.title).toBe("Start | Hireling");
  const titles = router.getRoutes().flatMap((route) => (route.name ? [route.meta["title"]] : []));
  expect(titles.every(Boolean)).toBe(true);
  expect(new Set(titles).size).toBe(titles.length);
});

describe("setup", () => {
  const fresh: Record<string, Handler> = { "GET /api/admin/state": { body: { hasAdmin: false, signedIn: false } } };
  const fill = async (app: VueWrapper, code: string, password: string, repeat: string) => {
    const [a, b, c] = app.findAll("input");
    await a?.setValue(code);
    await b?.setValue(password);
    await c?.setValue(repeat);
    await submit(app);
  };

  test("checks the password length and the repeat before asking the server", async () => {
    const { app } = await open("/admin/setup", fresh);
    await fill(app, "ABC", "short", "short");
    expect(app.get("[role=alert]").text()).toContain("at least 10 characters");
    await fill(app, "ABC", "long enough one", "long enough two");
    expect(app.get("[role=alert]").text()).toContain("do not match");
    expect(sent("POST", "/api/admin/setup")).toHaveLength(0);
  });

  test("shows a wrong code", async () => {
    const { app } = await open("/admin/setup", {
      ...fresh,
      "POST /api/admin/setup": { status: 403, body: { error: "The setup code is wrong or already used." } },
    });
    await fill(app, "ABC", "long enough one", "long enough one");
    expect(app.get("[role=alert]").text()).toContain("wrong or already used");
  });

  test("creates the admin and goes on to the checklist", async () => {
    let admin = false;
    const { app, router } = await open("/admin/setup", {
      "GET /api/admin/state": () => ({ body: { hasAdmin: admin, signedIn: admin } }),
      "POST /api/admin/setup": () => {
        admin = true;
        return {};
      },
      "GET /api/admin/import/profiles": { body: [] },
    });
    await fill(app, " abc ", "long enough one", "long enough one");
    expect(json(sent("POST", "/api/admin/setup")[0])).toEqual({ code: "abc", password: "long enough one" });
    expect(router.currentRoute.value.name).toBe("admin");
  });
});

describe("sign-in", () => {
  const out: Record<string, Handler> = { "GET /api/admin/state": { body: { hasAdmin: true, signedIn: false } } };
  const attempt = async (status: number, headers: Record<string, string> = {}) => {
    const { app } = await open("/admin/sign-in", {
      ...out,
      "POST /api/admin/login": { status, headers, body: { error: "Sign-in failed." } },
    });
    await app.get("input[type=password]").setValue("whatever it is");
    await submit(app);
    return app.get("[role=alert]").text();
  };

  test("names a wrong password", async () => {
    expect(await attempt(401)).toContain("Wrong password");
  });

  test("names the locked state, with the wait when the server says", async () => {
    expect(await attempt(429)).toContain("Too many attempts");
    mounted?.unmount();
    expect(await attempt(429, { "retry-after": "42" })).toContain("42 seconds");
  });

  test("shows when the lock ends and opens the button again then", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date(2026, 0, 1, 12, 0, 0));
    const text = await attempt(429, { "retry-after": "42" });
    expect(text).toContain("until 12:00:42");
    const signIn = () => button(mounted as VueWrapper, "Sign in").element;
    expect(signIn().disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(42_000);
    await flushPromises();
    expect(signIn().disabled).toBe(false);
    expect(mounted?.find("[role=alert]").exists()).toBe(false);
    expect(mounted?.text()).toContain("You can try again now");
  });

  test("goes back to the page that asked, and only to an admin page", async () => {
    for (const [next, name] of [
      ["/admin/imports/j1", "progress"],
      ["//elsewhere.example", "admin"],
    ]) {
      let session = false;
      const { app, router } = await open(`/admin/sign-in?next=${next}`, {
        "GET /api/admin/state": () => ({ body: { hasAdmin: true, signedIn: session } }),
        "POST /api/admin/login": () => {
          session = true;
          return {};
        },
        "GET /api/admin/imports/j1": { body: done },
        "GET /api/admin/import/profiles": { body: [] },
      });
      await app.get("input[type=password]").setValue("correct horse battery");
      await submit(app);
      expect(router.currentRoute.value.name).toBe(name);
      mounted?.unmount();
    }
  });
});

describe("upload", () => {
  const profiles: Record<string, Handler> = {
    ...signedIn,
    "GET /api/admin/import/profiles": { body: [{ id: "synthetic", name: "Synthetic rules book" }] },
  };
  const addProfile = async (app: VueWrapper) => {
    const input = app.get<HTMLInputElement>("input[name=profile-file]");
    Object.defineProperty(input.element, "files", { value: [new File(["id: mine"], "mine.yaml")], configurable: true });
    await input.trigger("change");
    await app.get(".book-profiles form").trigger("submit");
    await flushPromises();
  };

  test("adds a profile of one's own, chooses it and deletes it again", async () => {
    let own: { id: string; name: string; own: boolean }[] = [];
    const { app } = await open("/admin/import", {
      ...signedIn,
      "GET /api/admin/import/profiles": () => ({ body: [{ id: "synthetic", name: "Synthetic" }, ...own] }),
      "POST /api/admin/import/profiles": () => {
        own = [{ id: "mine", name: "My Book", own: true }];
        return { status: 201, body: { id: "mine", name: "My Book" } };
      },
      "DELETE /api/admin/import/profiles/mine": () => {
        own = [];
        return { status: 204 };
      },
    });
    await addProfile(app);
    expect((app.get("select[name=profile]").element as HTMLSelectElement).value).toBe("mine");
    expect(app.text()).toContain("My Book is ready to choose above.");

    const press = async (text: string) => {
      await app.findAll(".book-profiles button").find((b) => b.text().startsWith(text))?.trigger("click");
      await flushPromises();
    };
    await press("Delete");
    await press("Delete profile");
    expect(app.text()).toContain("My Book is deleted.");
    expect((app.get("select[name=profile]").element as HTMLSelectElement).value).toBe("");
  });

  test("says what is wrong with a profile that cannot be used", async () => {
    const { app } = await open("/admin/import", {
      ...profiles,
      "POST /api/admin/import/profiles": {
        status: 422,
        body: { error: "This profile cannot be used.", problems: ["layout: Field required"] },
      },
    });
    await addProfile(app);
    expect(app.get(".book-profiles [role=alert]").text()).toContain('The section "layout" is missing.');
  });

  const choose = async (app: VueWrapper, file = new File(["%PDF-1.7"], "book.pdf", { type: "application/pdf" })) => {
    await app.get("select[name=profile]").setValue("synthetic");
    const input = app.get<HTMLInputElement>("input[type=file]");
    Object.defineProperty(input.element, "files", { value: [file], configurable: true });
    await input.trigger("change");
  };

  test("asks for the book and then for a file, each at its field", async () => {
    const { app } = await open("/admin/import", profiles);
    expect((app.get("select[name=profile]").element as HTMLSelectElement).value).toBe("");
    expect(app.get("select[name=profile] option").text()).toBe("Choose your book");
    await submit(app);
    expect(app.get("[role=alert]").text()).toBe("Choose your book.");
    expect(app.get("select[name=profile]").attributes("aria-invalid")).toBe("true");
    await app.get("select[name=profile]").setValue("synthetic");
    await submit(app);
    expect(app.get("[role=alert]").text()).toContain("Choose a PDF");
    expect(app.get("input[name=file]").attributes("aria-invalid")).toBe("true");
  });

  test("sends the profile before the file and follows the job", async () => {
    const { app, router } = await open("/admin/import", {
      ...profiles,
      "POST /api/admin/imports": { status: 202, body: { id: "j1", status: "queued", steps: steps() } },
      "GET /api/admin/imports/j1": { body: done },
    });
    await choose(app);
    await submit(app);
    const form = sent("POST", "/api/admin/imports")[0]?.init.body as FormData;
    expect([...form.keys()]).toEqual(["profile", "file"]);
    expect(router.currentRoute.value.path).toBe("/admin/imports/j1");
  });

  test("shows the reason the server gives for a refused file", async () => {
    const { app } = await open("/admin/import", {
      ...profiles,
      "POST /api/admin/imports": { status: 415, body: { error: "Upload a PDF of at most 150 MB." } },
    });
    await choose(app);
    await submit(app);
    expect(app.get("[role=alert]").text()).toContain("at most 150 MB");
  });

  test("can cancel while the book is being sent", async () => {
    const { app, router } = await open("/admin/import", {
      ...profiles,
      "POST /api/admin/imports": (_url, init) =>
        new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new DOMException("", "AbortError")))),
    });
    await choose(app);
    await submit(app);
    expect(app.text()).toContain("Sending the book");
    await click(app, "Cancel upload");
    expect(app.text()).not.toContain("Sending the book");
    expect(app.find("[role=alert]").exists()).toBe(false);
    expect(router.currentRoute.value.name).toBe("import");
  });

  test("shows the whole name and size of the chosen file", async () => {
    const { app } = await open("/admin/import", profiles);
    await choose(app, new File([new Uint8Array(3 * 1024 * 1024)], "a-long-name-of-a-book.pdf"));
    expect(app.get(".file-chosen").text()).toBe("a-long-name-of-a-book.pdf, 3.0 MB");
  });

  test("shows how far the upload is, and keeps the focus on the way out", async () => {
    let finish: ((reply: Reply) => void) | undefined;
    const { app } = await open("/admin/import", {
      ...profiles,
      "POST /api/admin/imports": () => new Promise<Reply>((resolve) => (finish = resolve)),
    });
    await choose(app, new File([new Uint8Array(2 * 1024 * 1024)], "book.pdf"));
    await submit(app);
    expect(document.activeElement?.textContent?.trim()).toBe("Cancel upload");
    lastUpload?.onprogress?.({ lengthComputable: true, loaded: 45, total: 100 });
    await flushPromises();
    expect(app.text()).toContain("45% of 2.0 MB");
    expect(app.get("progress").attributes("value")).toBe("45");
    finish?.({ status: 500, body: { error: "Down." } });
    await flushPromises();
    await flushPromises();
    expect(app.get("[role=alert]").text()).toContain("Down.");
    expect(document.activeElement).toBe(app.get("[role=alert]").element);
  });

  test("offers to try again when the profiles cannot be read", async () => {
    let up = false;
    const { app } = await open("/admin/import", {
      ...signedIn,
      "GET /api/admin/import/profiles": () =>
        up ? { body: [{ id: "synthetic", name: "Synthetic" }] } : { status: 502, body: { error: "The importer answered 500." } },
    });
    expect(app.text()).toContain("The importer answered 500");
    up = true;
    await click(app, "Try again");
    expect(app.find("select").exists()).toBe(true);
  });
});

describe("earlier imports", () => {
  const listed = [
    { id: "j2", profile: "synthetic", status: "running", createdAt: "2026-12-12T10:00:00Z", fileName: null },
    { id: "j1", profile: "synthetic", status: "done", createdAt: "2026-12-11T10:00:00Z", fileName: "rules.pdf" },
  ];
  const routes = (extra: Record<string, Handler> = {}): Record<string, Handler> => ({
    ...signedIn,
    "GET /api/admin/import/profiles": { body: [{ id: "synthetic", name: "Synthetic rules book" }] },
    "GET /api/admin/imports": { body: listed },
    ...extra,
  });
  const items = (app: VueWrapper) => app.findAll(".imports > li");

  test("lists them with their state and a link", async () => {
    const { app } = await open("/admin/import", routes());
    expect(items(app)).toHaveLength(2);
    expect(items(app)[0]?.text()).toContain("Synthetic rules book");
    expect(items(app)[0]?.text()).toContain("Not finished");
    expect(items(app)[1]?.text()).toContain("Ready to review");
    expect(items(app)[1]?.get("a").text()).toContain("Review");
    expect(items(app)[1]?.get("a").attributes("href")).toBe("/admin/imports/j1/review");
  });

  test("removes a finished draft only once its file name is typed", async () => {
    const { app } = await open("/admin/import", routes({ "DELETE /api/admin/imports/j1": {} }));
    expect(items(app)[1]?.get("b").text()).toBe("rules.pdf");
    await click(app, "Delete import");
    await click(app, "Keep it");
    expect(sent("DELETE", "/api/admin/imports/j1")).toHaveLength(0);
    await items(app)[1]?.get("button").trigger("click");
    await flushPromises();
    expect(items(app)[1]?.text()).toContain('Delete "rules.pdf"?');
    expect(items(app)[1]?.text()).toContain("review work");
    expect(items(app)[1]?.text()).toContain("A rulebook saved from it is deleted too");
    expect(button(app, "Delete import").element.disabled).toBe(true);
    await items(app)[1]?.get("input").setValue("rules");
    expect(button(app, "Delete import").element.disabled).toBe(true);
    await items(app)[1]?.get("input").setValue("rules.pdf");
    await click(app, "Delete import");
    expect(sent("DELETE", "/api/admin/imports/j1")).toHaveLength(1);
    expect(items(app)).toHaveLength(1);
  });

  test("cancels a running one, and says so when that fails", async () => {
    const { app } = await open(
      "/admin/import",
      routes({ "DELETE /api/admin/imports/j2": { status: 500, body: { error: "Down." } } }),
    );
    await click(app, "Cancel import");
    await click(app, "Cancel import");
    expect(app.get("[role=alert]").text()).toContain("Down.");
    expect(items(app)).toHaveLength(2);
  });

  test("cancels from the progress screen", async () => {
    const { app, router } = await open("/admin/imports/j2", {
      ...routes({ "DELETE /api/admin/imports/j2": {} }),
      "GET /api/admin/imports/j2": { body: { ...done, id: "j2", status: "running", counts: null, steps: steps("running") } },
    });
    await click(app, "Cancel import");
    await click(app, "Cancel import");
    expect(sent("DELETE", "/api/admin/imports/j2")).toHaveLength(1);
    expect(router.currentRoute.value.name).toBe("import");
  });
});

describe("progress", () => {
  test("shows each step with its state and polls until done", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let finished = false;
    const { app } = await open("/admin/imports/j1", {
      ...signedIn,
      "GET /api/admin/imports/j1": () => ({
        body: finished ? done : { ...done, status: "running", counts: null, steps: steps("done", "running") },
      }),
    });
    const rows = app.findAll(".steps li").map((li) => li.text());
    expect(rows).toHaveLength(5);
    expect(rows[0]).toContain("Done");
    expect(rows[1]).toContain("Running");
    expect(rows[2]).toContain("Waiting");
    expect(app.text()).not.toContain("Next you check");
    finished = true;
    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();
    expect(app.text()).toContain("Next you check");
    const count = calls.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(count);
  });

  test("says how long ago the file was uploaded while it is read", async () => {
    const createdAt = new Date(Date.now() - 3 * 60_000 - 1000).toISOString();
    const { app } = await open("/admin/imports/j1", {
      ...signedIn,
      "GET /api/admin/imports": { body: [{ id: "j1", status: "running", createdAt }] },
      "GET /api/admin/imports/j1": { body: { ...done, status: "running", counts: null, steps: steps("running") } },
    });
    expect(app.text()).toContain("Uploaded 3 minutes ago.");
  });

  test.each([
    [5 * 60, "5 hours"],
    [5620, "3 days"],
  ])("counts an upload %i minutes old in %s", async (minutes, said) => {
    const createdAt = new Date(Date.now() - minutes * 60_000 - 1000).toISOString();
    const { app } = await open("/admin/imports/j1", {
      ...signedIn,
      "GET /api/admin/imports": { body: [{ id: "j1", status: "running", createdAt }] },
      "GET /api/admin/imports/j1": { body: { ...done, status: "running", counts: null, steps: steps("running") } },
    });
    expect(app.text()).toContain(`Uploaded ${said} ago.`);
  });

  test("shows why an import failed and offers another upload", async () => {
    const { app } = await open("/admin/imports/j1", {
      ...signedIn,
      "GET /api/admin/imports/j1": { body: { ...done, status: "failed", error: "The file has no text.", counts: null, steps: steps("failed") } },
    });
    expect(app.get("[role=alert]").text()).toContain("The file has no text");
    expect(app.text()).toContain("Back to upload");
  });

  test("keeps asking after the server could not be reached", async () => {
    let up = false;
    const { app } = await open("/admin/imports/j1", {
      ...signedIn,
      "GET /api/admin/imports/j1": () => (up ? { body: done } : { status: 502, body: { error: "The importer answered 503." } }),
    });
    expect(app.text()).toContain("The importer answered 503");
    up = true;
    await click(app, "Check again");
    expect(app.text()).toContain("Next you check");
  });

  test("says when there is no such import", async () => {
    const { app } = await open("/admin/imports/nope", {
      ...signedIn,
      "GET /api/admin/imports/nope": { status: 404, body: { error: "Not found." } },
    });
    expect(app.text()).toContain("There is no such import");
  });
});

describe("adding without a book", () => {
  const listed = (installed: boolean) => ({
    body: [{ id: "open", name: "Open game", attribution: "Text by someone, CC-BY-4.0.", installed }],
  });
  const choose = async (app: VueWrapper, content: string) => {
    const input = app.get("input[type=file]");
    Object.defineProperty(input.element, "files", { value: [new File([content], "game.json")], configurable: true });
    await input.trigger("change");
    await app.get("form").trigger("submit");
    await flushPromises();
  };

  test("installs the game that comes with the app in one tap, with its notice beside it", async () => {
    let installed = false;
    const { app } = await open("/admin/systems", {
      ...signedIn,
      "GET /api/admin/systems/bundled": () => listed(installed),
      "POST /api/admin/systems/bundled/open": () => {
        installed = true;
        return { status: 201, body: { systemId: "open", version: 1 } };
      },
    });
    expect(app.text()).toContain("Text by someone, CC-BY-4.0.");
    await click(app, /^Install Open game/);
    expect(app.get(".notice").text()).toContain("Open game is installed");
    expect(app.text()).not.toContain("Install Open game");
  });

  test("sends a chosen file and shows why the server refused it", async () => {
    const refused = "This is not a valid rulebook file. skill climb: unknown attributes id.";
    const { app } = await open("/admin/systems", {
      ...signedIn,
      "GET /api/admin/systems/bundled": listed(true),
      "POST /api/admin/systems": { status: 422, body: { error: refused } },
    });
    await choose(app, "not json");
    expect(app.get(".field-problem").text()).toContain("not JSON");
    expect(calls.filter((call) => call.method === "POST")).toEqual([]);
    await choose(app, `{"system":{}}`);
    expect(app.get(".field-problem").text()).toContain(refused);
    expect(calls.find((call) => call.method === "POST")?.init.body).toBe(`{"system":{}}`);
  });
});

describe("checklist", () => {
  test("goes on to Play, not to importing sheets, while no player has joined", async () => {
    const campaign = { name: "The causeway", roomCode: "ABC234", systemId: "emberdeep", system: "Emberdeep", version: 1, latest: 1, setting: { open: true, known: false, book: false }, seats: [], characters: [] };
    const { app } = await open("/admin", {
      ...signedIn,
      "GET /api/systems": { body: [{ id: "emberdeep", name: "Emberdeep" }] },
      "GET /api/admin/campaigns": { body: [{ id: "c1", name: "The causeway", roomCode: "ABC234" }] },
      "GET /api/admin/campaigns/c1": { body: campaign },
    });
    const next = app.findAll(".todo .is-next");
    expect(next.map((step) => step.get("h3").text())).toEqual(["Play"]);
    expect(next[0]?.get("a").attributes("href")).toBe("/admin/campaigns/c1");
  });
});

describe("review", () => {
  const base = "/api/admin/imports/j1";
  const api = (extra: Record<string, Handler> = {}, entries = reviewEntries()): Record<string, Handler> => ({
    ...signedIn,
    [`GET ${base}`]: { body: done },
    [`GET ${base}/entries`]: () => ({ body: structuredClone(entries) }),
    [`GET ${base}/entries/entities/marsh-wight`]: () => ({
      body: { ...entries.find((e) => e.id === "marsh-wight"), body: gmBody, reason: "statblock split over two columns", page: 5 },
    }),
    ...extra,
  });
  const review = (query = "", extra: Record<string, Handler> = {}, entries = reviewEntries()) =>
    open(`/admin/imports/j1/review${query}`, api(extra, entries));
  const rows = (app: VueWrapper) => app.findAll(".entry-row").map((row) => row.text());
  const row = async (app: VueWrapper, name: string | RegExp) => {
    const found = app.findAll(".entry-row").find((r) => (typeof name === "string" ? r.text().includes(name) : name.test(r.text())));
    if (!found) throw new Error(`no row ${name}`);
    await found.trigger("click");
    await flushPromises();
  };
  const detail = (app: VueWrapper) => app.get(".detail");


  test("lists doubtful first and gives a GM-only entry no name", async () => {
    const { app } = await review();
    expect(rows(app)[0]).toContain("GM-only entry");
    expect(rows(app)[0]).toContain("Low confidence");
    expect(rows(app)[1]).toContain("Frightened");
    expect(app.html()).not.toContain("Marsh");
    expect(app.html()).not.toContain("marsh-wight");
  });

  test("filters by kind, confidence and status", async () => {
    const { app } = await review();
    const [kind, confidence, status] = app.findAll("select");
    await kind?.setValue("ruleEntries");
    expect(rows(app)).toHaveLength(2);
    await confidence?.setValue("check");
    expect(rows(app)).toHaveLength(1);
    await status?.setValue("accepted");
    expect(rows(app)).toHaveLength(0);
    expect(app.text()).toContain("No entry matches these filters");
    await click(app, "Clear filters");
    expect(rows(app).length).toBeGreaterThan(5);
  });

  test("folds GM-only content and requests nothing until it is opened", async () => {
    const { app, router } = await review();
    await row(app, "GM-only entry");
    expect(router.currentRoute.value.fullPath).not.toContain("wight");
    expect(detail(app).text()).toContain("GM only");
    expect(detail(app).find("a").exists()).toBe(false);
    expect(calls.some((c) => c.search.includes("revealGm"))).toBe(false);

    await click(app, "Leave for the GM");
    expect(calls.some((c) => c.search.includes("revealGm"))).toBe(false);
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    expect(detail(app).get("h2").text()).toBe("Frightened");

    await row(app, "GM-only entry");
    await click(app, "Open anyway");
    expect(calls.at(-1)?.path).toBe(`${base}/entries/entities/marsh-wight`);
    expect(calls.at(-1)?.search).toBe("?revealGm=true");
    expect(detail(app).text()).toContain("Marsh Wight");

    await row(app, "Frightened");
    await row(app, "GM-only entry");
    expect(detail(app).text()).not.toContain("Marsh");
    expect(detail(app).text()).toContain("Open anyway");
  });

  test("accepts the GM entries unopened and shows only the count", async () => {
    let accepted = false;
    const { app } = await review("?entry=0", {
      [`GET ${base}/entries`]: () => ({
        body: reviewEntries().map((e) => (accepted && e.audience === "gm" ? { ...e, status: "accepted" } : e)),
      }),
      [`POST ${base}/accept-gm-unseen`]: () => {
        accepted = true;
        return { body: { accepted: 1 } };
      },
    });
    await click(app, "Accept unopened");
    expect(sent("POST", `${base}/accept-gm-unseen`)).toHaveLength(0);
    await click(app, "Accept 1 unopened");
    expect(app.text()).toContain("1 GM-only entry accepted unopened");
    expect(rows(app)[0]).toContain("Accepted");
    expect(calls.some((c) => c.search.includes("revealGm"))).toBe(false);
    expect(app.html()).not.toContain("Marsh");
    await row(app, "GM-only entry");
    expect(button(app, "Accept unopened").element.disabled).toBe(true);
  });

  test("links a player entry to the copy for players", async () => {
    const { app } = await review("?entry=1");
    const link = detail(app).get("a[target=_blank]");
    expect(link.attributes("href")).toBe(`${base}/book?edition=players#page=2`);
    expect(detail(app).findAll("a[target=_blank]")).toHaveLength(1);
    expect(link.text()).toContain("PDF page 2");
    expect(detail(app).get("dl").text()).toContain("Printed page2");
  });

  test("links the full book only for a GM entry that was opened", async () => {
    const { app } = await review("?entry=0");
    expect(app.html()).not.toContain("/book");
    await click(app, "Open anyway");
    expect(detail(app).get("a[target=_blank]").attributes("href")).toBe(`${base}/book#page=5`);
  });

  test("warns before the full book when there is no copy for players", async () => {
    const { app } = await review("?entry=1", { [`GET ${base}`]: { body: { ...done, playerEdition: false } } });
    expect(app.html()).not.toContain("/book");
    await click(app, "Open the full book");
    expect(detail(app).text()).toContain("GM chapters");
    expect(document.activeElement?.textContent?.trim()).toBe("Keep it closed");
    expect(detail(app).get("a[target=_blank]").attributes("href")).toBe(`${base}/book#page=2`);
  });

  test("shows of a folded entry only confidence, status and the seal", async () => {
    const stale = reviewEntries().map((e) => (e.audience === "gm" ? { ...e, page: 5, edited: true } : e));
    const { app } = await review("?entry=0", {}, stale);
    for (const text of [rows(app)[0] ?? "", detail(app).get(".meta").text()]) {
      expect(text).toContain("Low confidence");
      expect(text).toContain("Pending");
      expect(text).toContain("GM only");
      expect(text).not.toMatch(/Stat block|PDF page|Edited/);
    }
    const [kind] = app.findAll("select");
    expect(kind?.text()).not.toContain("Stat blocks");
    await kind?.setValue("ruleEntries");
    expect(rows(app).join()).not.toContain("GM-only");
  });

  test("moves to the heading after opening, to a field on edit and to the error on failure", async () => {
    const { app } = await review("?entry=0", {
      [`POST ${base}/entries/entities/marsh-wight/status`]: { status: 500, body: { error: "Down." } },
    });
    await click(app, "Open anyway");
    expect(document.activeElement?.textContent).toBe("Marsh Wight");
    await click(app, "Accept");
    expect(document.activeElement?.textContent).toContain("Down.");
    await click(app, "Edit");
    expect(document.activeElement).toBe(detail(app).get("form input").element);
  });

  test("moves to the safe answer of a question and back", async () => {
    const { app } = await review("?entry=0");
    const focused = () => document.activeElement?.textContent?.trim();
    for (const name of [/high-confidence/, "Finish", "Accept unopened"]) {
      await click(app, name);
      expect(focused()).toBe("Keep reviewing");
      await click(app, "Keep reviewing");
      expect(focused()).toBe(button(app, name).text());
    }
  });

  test("goes to the previous and next entry of the list", async () => {
    const { app } = await review("?entry=0");
    expect(button(app, "Previous entry").element.disabled).toBe(true);
    await click(app, "Next entry");
    expect(detail(app).get("h2").text()).toBe("Frightened");
    await click(app, "Previous entry");
    expect(detail(app).get("h2").text()).toBe("GM-only entry");
  });

  test("asks before unsaved changes are lost", async () => {
    const { app, router } = await review("?entry=1", { "GET /api/admin/import/profiles": { body: [] } });
    const change = async () => {
      await click(app, "Edit");
      await detail(app).get("textarea[name=summary]").setValue("Half written.");
    };
    await change();
    for (const leave of [
      () => app.findAll(".entry-row")[0]?.trigger("click"),
      () => button(app, "Back to the list").trigger("click"),
      () => void router.push({ name: "import" }),
    ]) {
      await leave();
      await flushPromises();
      expect(app.text()).toContain("unsaved changes");
      await click(app, "Keep editing");
      expect(router.currentRoute.value.fullPath).toBe("/admin/imports/j1/review?entry=1");
      expect(detail(app).get<HTMLTextAreaElement>("textarea[name=summary]").element.value).toBe("Half written.");
    }
    await app.findAll(".entry-row")[0]?.trigger("click");
    await flushPromises();
    await click(app, "Discard changes and leave");
    expect(detail(app).get("h2").text()).toBe("GM-only entry");
    expect(sent("PUT", `${base}/entries/ruleEntries/frightened`)).toHaveLength(0);
  });

  test("leaves an untouched edit without asking", async () => {
    const { app } = await review("?entry=1");
    await click(app, "Edit");
    await click(app, "Next entry");
    expect(app.text()).not.toContain("unsaved changes");
    expect(detail(app).get("h2").text()).not.toBe("Frightened");
  });

  test("edits links in rows, not as code", async () => {
    const { app } = await review("?entry=1", { [`PUT ${base}/entries/ruleEntries/frightened`]: {} });
    await click(app, "Edit");
    expect(detail(app).find("textarea[name=edges]").exists()).toBe(false);
    await click(app, "Add link");
    await detail(app).get("form").trigger("submit");
    await flushPromises();
    const empty = detail(app).get("[aria-invalid=true]");
    expect(empty.attributes("name")).toBe("edges.1.to");
    expect(document.activeElement).toBe(empty.element);
    expect(detail(app).get("[role=alert]").text()).toContain("Links, row 2");
    await empty.setValue("saving-throw");
    await detail(app).get("form").trigger("submit");
    await flushPromises();
    expect(json(sent("PUT", `${base}/entries/ruleEntries/frightened`)[0]).edges).toEqual([
      { type: "reference", to: "saving-throw-rule" },
      { type: "reference", to: "saving-throw" },
    ]);
  });

  describe("goal tables", () => {
    const goal = { label: "Vow", block: "Vows", pool: "spell-slots", amount: 1, die: 6, field: "calling" };
    const withGoal = (extra: Record<string, unknown> = {}) => ({
      [`GET ${base}`]: { body: { ...done, goal, missingGoalValues: ["Reed Walker", "Fen Piper"], ...extra } },
    });
    const table = `${base}/entries/goalTables/warden-vows`;

    test("lists a table under its card value and names the values that have none", async () => {
      const { app } = await review("", withGoal());
      expect(rows(app).some((text) => text.includes("Warden") && text.includes("Goal table"))).toBe(true);
      const note = app.get("[data-goal-missing]").text();
      expect(note).toContain("No vow table");
      expect(note).toContain("calling");
      expect(note).toContain("Reed Walker");
      expect(note).toContain("Fen Piper");
      expect(note).not.toContain("Warden");
    });

    test("says nothing when every value has a table, or the book has no goal", async () => {
      expect((await review("", withGoal({ missingGoalValues: [] }))).app.find("[data-goal-missing]").exists()).toBe(false);
      expect((await review()).app.find("[data-goal-missing]").exists()).toBe(false);
    });

    test("edits the rows of a table by die result", async () => {
      const at = reviewEntries().findIndex((e) => e.list === "goalTables");
      const { app } = await review(`?entry=${at}`, { ...withGoal(), [`PUT ${table}`]: {} });
      await click(app, "Edit");
      expect(detail(app).find("textarea[name=rows]").exists()).toBe(false);
      await detail(app).get("[name='rows.1.text']").setValue("Written by hand.");
      await click(app, "Add row");
      await detail(app).get("[name='rows.2.roll']").setValue("3");
      await detail(app).get("[name='rows.2.text']").setValue("A third.");
      await detail(app).get("form").trigger("submit");
      await flushPromises();
      expect(json(sent("PUT", table)[0])).toMatchObject({
        id: "warden-vows",
        value: "Warden",
        rows: [
          { roll: 1, text: "Keep a lamp burning until dawn." },
          { roll: 2, text: "Written by hand." },
          { roll: 3, text: "A third." },
        ],
      });
    });

    test("does not send a row without a number", async () => {
      const at = reviewEntries().findIndex((e) => e.list === "goalTables");
      const { app } = await review(`?entry=${at}`, { ...withGoal(), [`PUT ${table}`]: {} });
      await click(app, "Edit");
      await detail(app).get("[name='rows.0.roll']").setValue("");
      await detail(app).get("form").trigger("submit");
      await flushPromises();
      expect(sent("PUT", table)).toHaveLength(0);
      expect(detail(app).get("[role=alert]").text()).toContain("Rows, row 1");
    });
  });

  test("accepts and skips, then moves to the next pending entry", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { app } = await review("?entry=1", {
      [`POST ${base}/entries/ruleEntries/frightened/status`]: {},
      [`POST ${base}/entries/attributes/might/status`]: {},
    });
    await click(app, "Accept");
    expect(json(sent("POST", `${base}/entries/ruleEntries/frightened/status`)[0])).toEqual({ status: "accepted" });
    expect(rows(app)[1]).toContain("Accepted");
    expect(detail(app).get("h2").text()).toBe("Might");
    await click(app, "Skip");
    expect(sent("POST", `${base}/entries/attributes/might/status`)).toHaveLength(0);
    vi.advanceTimersByTime(500);
    await click(app, "Skip");
    expect(json(sent("POST", `${base}/entries/attributes/might/status`)[0])).toEqual({ status: "skipped" });
    expect(rows(app)[2]).toContain("Skipped");
    vi.useRealTimers();
  });

  test("puts a decided entry back to pending", async () => {
    const { app } = await review("?entry=1", {
      [`POST ${base}/entries/ruleEntries/frightened/status`]: {},
    });
    expect(app.text()).not.toContain("Back to pending");
    vi.useFakeTimers({ toFake: ["Date"] });
    await click(app, "Accept");
    vi.advanceTimersByTime(500);
    vi.useRealTimers();
    await app.get("[data-entry='1']").trigger("click");
    await flushPromises();
    await click(app, "Back to pending");
    expect(json(sent("POST", `${base}/entries/ruleEntries/frightened/status`)[1])).toEqual({ status: "pending" });
    expect(rows(app)[1]).toContain("Pending");
  });

  test("keeps the entry and says so when a status cannot be saved", async () => {
    const { app } = await review("?entry=1", {
      [`POST ${base}/entries/ruleEntries/frightened/status`]: { status: 500, body: { error: "Down." } },
    });
    await click(app, "Accept");
    expect(app.get("[role=alert]").text()).toContain("Down.");
    expect(detail(app).get("h2").text()).toBe("Frightened");
    expect(rows(app)[1]).toContain("Pending");
  });

  test("saves an edit as the whole entry", async () => {
    const { app } = await review("?entry=1", { [`PUT ${base}/entries/ruleEntries/frightened`]: {} });
    await click(app, "Edit");
    await detail(app).get("textarea[name=summary]").setValue("Written by hand.");
    await detail(app).get("form").trigger("submit");
    await flushPromises();
    const body = json(sent("PUT", `${base}/entries/ruleEntries/frightened`)[0]);
    expect(body).toMatchObject({ id: "frightened", summary: "Written by hand.", page: 2, audience: "player" });
    expect(body.edges).toEqual([{ type: "reference", to: "saving-throw-rule" }]);
    expect(detail(app).text()).toContain("Written by hand.");
    expect(rows(app)[1]).toContain("Accepted");
  });

  test("does not send an edit it cannot read, and marks the field", async () => {
    const at = reviewEntries().findIndex((e) => e.id === "lamplight-ward");
    const { app } = await review(`?entry=${at}`);
    await click(app, "Edit");
    const field = detail(app).get("textarea[name=triggers]");
    expect(detail(app).text()).toContain("Example:");
    for (const [value, words] of [
      ["[{", "not valid JSON"],
      ['{"a": 1}', "must be a list"],
    ]) {
      await field.setValue(value);
      await detail(app).get("form").trigger("submit");
      await flushPromises();
      expect(detail(app).get("[role=alert]").text()).toMatch(new RegExp(`Triggers: .*${words}`));
      expect(field.attributes("aria-invalid")).toBe("true");
      expect(document.activeElement).toBe(field.element);
    }
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });

  test("keeps a GM-only entry GM-only when it is edited", async () => {
    const { app } = await review("?entry=0", { [`PUT ${base}/entries/entities/marsh-wight`]: {} });
    await click(app, "Open anyway");
    await click(app, "Edit");
    await detail(app).get("input[name=label]").setValue("Bog Wight");
    await detail(app).get("form").trigger("submit");
    await flushPromises();
    expect(json(sent("PUT", `${base}/entries/entities/marsh-wight`)[0])).toMatchObject({ audience: "gm", label: "Bog Wight" });
    expect(rows(app)[0]).toContain("GM-only entry");
  });

  test("bulk accepts the sure entries after showing how many", async () => {
    const sure = reviewEntries().filter((e) => e.confidence === "high").length;
    let accepted = false;
    const { app } = await review("", {
      [`GET ${base}/entries`]: () => ({
        body: reviewEntries().map((e) => (accepted && e.confidence === "high" ? { ...e, status: "accepted" } : e)),
      }),
      [`POST ${base}/accept-high`]: () => {
        accepted = true;
        return { body: { accepted: sure } };
      },
    });
    await click(app, `Accept ${sure} high-confidence`);
    expect(sent("POST", `${base}/accept-high`)).toHaveLength(0);
    await click(app, `Accept ${sure} entries`);
    expect(app.text()).toContain(`${sure} entries accepted`);
    expect(app.text()).toContain(`${sure} accepted`);
    expect(button(app, "Accept 0 high-confidence").element.disabled).toBe(true);
  });

  const oneAccepted = () =>
    reviewEntries().map((e) => (e.id === "warden" ? { ...e, status: "accepted" as const } : e));

  test("does not finish into an empty rulebook, and says why", async () => {
    const { app } = await review();
    await click(app, "Finish");
    expect(button(app, "Finish without them").element.disabled).toBe(true);
    expect(app.text()).toContain("Nothing would be saved: no entry is accepted.");
    mounted?.unmount();
    const skipped = reviewEntries().map((e) => ({ ...e, status: "skipped" as const }));
    const { app: all } = await review("?entry=1", {}, skipped);
    expect(button(all, "Finish").element.disabled).toBe(true);
    expect(all.get(".toolbar").text()).toContain("Nothing would be saved");
    const inPane = detail(all).get(".all-checked");
    expect(inPane.text()).toContain("All checked.");
    expect(inPane.get("button").element.disabled).toBe(true);
    expect(sent("POST", `${base}/seed`)).toHaveLength(0);
  });

  test("offers to show skipped entries only when there are some", async () => {
    const refused = { [`POST ${base}/seed`]: { status: 422, body: { error: "No.", problems: [{ code: "gm" }] } } };
    const accepted = reviewEntries().map((e) => ({ ...e, status: "accepted" as const }));
    const { app } = await review("", refused, accepted);
    await click(app, "Finish");
    expect(app.get("[role=alert]").text()).toContain("Open the GM entry after its warning and correct it here.");
    expect(app.text()).not.toContain("skipped entries");
    mounted?.unmount();
    const one = accepted.map((e) => (e.id === "warden" ? { ...e, status: "skipped" as const } : e));
    const { app: other } = await review("", refused, one);
    await click(other, "Finish");
    expect(button(other, "Show skipped entries")).toBeTruthy();
  });

  test("lists the sections in the order of the book, not by doubt", async () => {
    const entry = (id: string, page: number, parent?: string): ReviewEntry => ({
      list: "ruleEntries",
      id,
      confidence: "check",
      reason: null,
      page,
      audience: "player",
      status: "pending",
      edited: false,
      body: { id, title: id, summary: "Text.", edges: [], ...(parent ? { parent } : {}) },
    });
    const { app } = await review("", {}, [entry("later", 9), entry("first", 2), entry("a", 10, "later"), entry("b", 3, "first")]);
    expect(app.findAll(".section-row .entry-title").map((title) => title.text())).toEqual(["first", "later"]);
  });

  test("names linked entries and references instead of showing ids", async () => {
    const { app } = await review("?entry=1");
    const values = detail(app).get("dl").text();
    expect(values).toContain("Links");
    expect(values).toContain("Refers to: Saving Throw");
    expect(values).not.toContain("saving-throw");
  });

  test("warns about what is left out, then says in words what does not fit", async () => {
    const { app } = await review("", {
      [`POST ${base}/seed`]: {
        status: 422,
        body: {
          error: "The accepted entries do not fit together.",
          problems: [
            { code: "unknown-reference", list: "skills", id: "climb", targetLists: ["attributes"], targetId: "might" },
            { code: "unknown-reference", list: "testCategories", id: "saving-throw" },
            { code: "gm" },
          ],
        },
      },
    }, oneAccepted());
    await click(app, "Finish");
    expect(app.text()).toContain(`${reviewEntries().length - 1} are still open`);
    expect(app.text()).toContain("Without Hit Points, Spell Slots and Resolve Dice, sheets cannot count them.");
    expect(app.text()).toContain("Without Saving Throw and Skill Test, players cannot declare those tests.");
    expect(sent("POST", `${base}/seed`)).toHaveLength(0);
    await click(app, "Finish without them");
    const alert = app.get("[role=alert]");
    expect(document.activeElement).toBe(alert.element);
    expect(alert.findAll("li").map((li) => li.text())).toEqual([
      "Climb needs Might, which is not accepted. Accept Might, or edit Climb.",
      "Saving Throw (test category) refers to an entry that is not accepted. Edit or skip it.",
      "A GM-only entry does not fit with the accepted entries.",
    ]);
    expect(alert.findAll("button")).toHaveLength(4);
    expect(alert.text()).toContain("Open the GM entry after its warning and correct it here.");
    await click(app, "Show Might");
    expect(detail(app).get("h2").text()).toBe("Might");
  });

  const book = (campaigns: unknown[] = []): Record<string, Handler> => ({
    "GET /api/systems": { body: [{ id: "emberdeep", name: "Emberdeep" }] },
    "GET /api/admin/campaigns": { body: campaigns },
  });

  test("says how many open entries are doubtful only when that is not all of them", async () => {
    const { app } = await review("", {}, oneAccepted());
    await click(app, "Finish");
    expect(app.text()).toContain("of the open entries");
    mounted?.unmount();
    const doubtful = oneAccepted().map((e) => (e.status === "pending" ? { ...e, confidence: "check" as const } : e));
    const { app: all } = await review("", {}, doubtful);
    await click(all, "Finish");
    expect(all.text()).not.toContain("of the open entries");
  });

  test("explains a pool's settings and does not send the reader to the book page for them", async () => {
    const at = reviewEntries().findIndex((e) => e.list === "pools");
    const { app } = await review(`?entry=${at}`);
    expect(detail(app).text()).toContain("come from the book profile");
    expect(detail(app).text()).not.toContain("matches the book page");
    await click(app, "Edit");
    const form = detail(app).get("form").text();
    expect(form).toContain("Who has one: each character, the whole party, or the GM.");
    expect(form).toContain("When it goes back to where it starts.");
    expect(form).toContain("Never by itself");
  });

  test("offers no keyboard shortcut switch on a device worked by touch", async () => {
    const real = window.matchMedia.bind(window);
    vi.stubGlobal("matchMedia", (query: string) =>
      query.includes("pointer: coarse") ? { matches: true, addEventListener() {}, removeEventListener() {} } : real(query),
    );
    const { app } = await review("?entry=1");
    expect(app.find("input[name=shortcuts]").exists()).toBe(false);
  });

  test("says in plain words what was saved, and offers the next step", async () => {
    const entries = reviewEntries().map((e) => ({ ...e, status: "accepted" as const }));
    const { app } = await review(
      "",
      { ...book(), [`POST ${base}/seed`]: { body: { systemId: "emberdeep", version: 3 } } },
      entries,
    );
    await click(app, "Finish");
    expect(app.get("h1").text()).toBe("Rulebook saved");
    expect(app.text()).toContain(`Emberdeep is saved with ${entries.length} entries`);
    expect(app.text()).not.toContain("emberdeep");
    expect(app.text().toLowerCase()).not.toContain("seed");
    expect(app.find('a[href="/campaigns/new?from=admin"]').exists()).toBe(true);
    await click(app, "Open the review again");
    expect(rows(app)).toHaveLength(entries.length);
  });

  test("offers a running campaign the new version", async () => {
    const entries = reviewEntries().map((e) => ({ ...e, status: "accepted" as const }));
    const detail = {
      name: "The causeway",
      roomCode: "ABC234",
      systemId: "emberdeep",
      system: "Emberdeep",
      version: 1,
      latest: 2,
      setting: { open: true, known: false, book: false },
      seats: [],
      characters: [],
    };
    const { app } = await review(
      "",
      {
        ...book([{ id: "c1", name: "The causeway", roomCode: "ABC234" }]),
        "GET /api/admin/campaigns/c1": { body: detail },
        "POST /api/admin/campaigns/c1/update": { body: { version: 2 } },
        [`POST ${base}/seed`]: { body: { systemId: "emberdeep", version: 2 } },
      },
      entries,
    );
    await click(app, "Finish");
    await click(app, "Update to the new version in The causeway");
    await click(app, "Update the table now");
    expect(sent("POST", "/api/admin/campaigns/c1/update")).toHaveLength(1);
    expect(app.text()).toContain("Now on the new version: The causeway.");
  });

  test("accepts what is open, GM entries unopened, and finishes", async () => {
    const { app } = await review("", {
      ...book(),
      [`POST ${base}/accept-rest`]: { body: { accepted: 2 } },
      [`POST ${base}/accept-gm-unseen`]: { body: { accepted: 1 } },
      [`POST ${base}/seed`]: { body: { systemId: "emberdeep", version: 1 } },
    });
    await click(app, "Finish");
    expect(app.findAll(".left-out li").length).toBeGreaterThan(0);
    expect(app.get(".confirm").text()).toContain("1 is GM-only. It is accepted without being shown to you.");
    await click(app, `Accept these ${reviewEntries().length} and finish`);
    expect(sent("POST", `${base}/accept-rest`)).toHaveLength(1);
    expect(sent("POST", `${base}/accept-gm-unseen`)).toHaveLength(1);
    expect(app.get("h1").text()).toBe("Rulebook saved");
    expect(calls.some((c) => c.search.includes("revealGm"))).toBe(false);
  });

  test("accepts the entries that accepted ones need, and tries again", async () => {
    let tries = 0;
    const entries = reviewEntries().map((e) => (e.id === "climb" ? { ...e, status: "accepted" as const } : e));
    const { app } = await review(
      "",
      {
        ...book(),
        [`POST ${base}/entries/attributes/might/status`]: {},
        [`POST ${base}/seed`]: () =>
          tries++
            ? { body: { systemId: "emberdeep", version: 1 } }
            : {
                status: 422,
                body: {
                  error: "The accepted entries do not fit together.",
                  problems: [
                    { code: "unknown-reference", list: "skills", id: "climb", targetLists: ["attributes"], targetId: "might" },
                  ],
                },
              },
      },
      entries,
    );
    await click(app, "Finish");
    await click(app, "Finish without them");
    await click(app, "Accept the 1 needed entry and try again");
    expect(json(sent("POST", `${base}/entries/attributes/might/status`)[0])).toEqual({ status: "accepted" });
    expect(sent("POST", `${base}/seed`)).toHaveLength(2);
    expect(app.get("h1").text()).toBe("Rulebook saved");
  });

  const chapters = (): ReviewEntry[] => {
    const entry = (list: ReviewEntry["list"], id: string, body: Record<string, unknown>): ReviewEntry => ({
      list,
      id,
      confidence: "check",
      reason: null,
      page: 3,
      audience: "player",
      status: "pending",
      edited: false,
      body: { id, ...body },
    });
    return [
      entry("ruleEntries", "travel", { title: "Travel", summary: "Roads and fords.", edges: [] }),
      entry("ruleEntries", "fords", { title: "Fords", summary: "A lantern marks the shallows.", parent: "travel", edges: [] }),
      entry("skills", "wading", { label: "Wading", ruleEntry: "fords" }),
      { ...entry("entities", "secret", {}), audience: "gm", body: null },
    ];
  };

  test("takes back the later bulk action, not the section accepted before it", async () => {
    const taken = [{ list: "skills", id: "climb" }];
    const { app } = await review("", {
      [`POST ${base}/accept-high`]: { body: { accepted: 1, entries: taken } },
      [`POST ${base}/unaccept`]: {},
      [`POST ${base}/entries/ruleEntries/travel/status`]: {},
      [`POST ${base}/entries/ruleEntries/fords/status`]: {},
      [`POST ${base}/entries/skills/wading/status`]: {},
    }, [...chapters(), { ...(chapters()[2] as ReviewEntry), id: "apart", confidence: "high", body: { id: "apart", label: "Apart" } }]);
    await click(app, /^Travel3/);
    await click(app, "Accept the 3 open in this section");
    await click(app, /^Accept \d+ high-confidence/);
    await click(app, /^Accept \d+ entr/);
    await click(app, "Undo");
    expect(json(sent("POST", `${base}/unaccept`)[0])).toEqual({ entries: taken });
  });

  test("searches titles and text, never a GM-only entry", async () => {
    const { app } = await review("", {}, chapters());
    const field = app.get("input[type=search]");
    await field.setValue("lantern");
    expect(rows(app)).toHaveLength(1);
    expect(rows(app)[0]).toContain("Fords");
    expect(rows(app)[0]).toContain("marks the shallows");
    expect(app.findAll(".section-row")).toHaveLength(0);
    await field.setValue("secret");
    expect(rows(app)).toHaveLength(0);
    expect(app.text()).toContain("GM-only entries are not searched");
  });

  test("shows sections with what they hold, and what they are part of", async () => {
    const { app, router } = await review("", { [`POST ${base}/entries/ruleEntries/travel/status`]: {}, [`POST ${base}/entries/ruleEntries/fords/status`]: {}, [`POST ${base}/entries/skills/wading/status`]: {} }, chapters());
    const sections = app.findAll(".section-row");
    expect(sections.map((row) => row.text())).toEqual(["Travel3 pending", "For the GM1 pending"]);
    await sections[0]?.trigger("click");
    await flushPromises();
    expect(detail(app).text()).toContain("Sub-sections");
    await detail(app).get(".related-row").trigger("click");
    await flushPromises();
    expect(detail(app).get("h2").text()).toBe("Fords");
    expect(detail(app).get(".crumb").text()).toContain("Part of");
    expect(detail(app).text()).toContain("Listed in this section");
    await detail(app).get(".related-row").trigger("click");
    await flushPromises();
    expect(detail(app).get("h2").text()).toBe("Wading");
    expect(detail(app).text()).toContain("A lantern marks the shallows.");
    expect(detail(app).find("dl").text()).not.toContain("fords");
    router.back();
    await flushPromises();
    expect(detail(app).get("h2").text()).toBe("Fords");
    await click(app, "Travel");
    await click(app, "Accept the 3 open in this section");
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(3);
    expect(app.findAll(".section-row")[0]?.text()).toBe("TravelAll accepted");
  });

  test("shows a long list in parts", async () => {
    const many = Array.from({ length: 230 }, (_, i) => ({ ...(reviewEntries()[1] as ReviewEntry), id: `rule-${i}` }));
    const { app } = await review("", {}, many);
    expect(rows(app)).toHaveLength(100);
    await click(app, "Show 100 more");
    expect(rows(app)).toHaveLength(200);
  });

  test("goes to sign-in when the session has ended", async () => {
    const { app, router } = await review("?entry=1", {
      [`POST ${base}/entries/ruleEntries/frightened/status`]: { status: 401, body: { error: "Admin sign-in required." } },
      "GET /api/admin/state": (() => {
        let asked = 0;
        return () => ({ body: { hasAdmin: true, signedIn: asked++ === 0 } });
      })(),
    });
    await click(app, "Accept");
    expect(router.currentRoute.value.name).toBe("sign-in");
    expect(router.currentRoute.value.query["next"]).toBe("/admin/imports/j1/review?entry=1");
  });

  test("returns to progress when the draft is not ready", async () => {
    const { router } = await review("", { [`GET ${base}`]: { body: { ...done, status: "running", counts: null } } });
    expect(router.currentRoute.value.name).toBe("progress");
  });
});

describe("a character of a campaign", () => {
  const detail = (characters: { id: string; name: string; claimed: boolean; premade: boolean }[]) => ({
    name: "The causeway",
    roomCode: "ABC234",
    systemId: "emberdeep",
    system: "Emberdeep",
    version: 1,
    latest: 1,
    setting: { open: true, known: false, book: false },
    seats: [],
    characters,
  });

  test("is deleted only once its name is typed", async () => {
    let characters = [{ id: "c9", name: "Wren Aldous", claimed: true, premade: false }];
    const { app } = await open("/admin/campaigns/c1", {
      ...signedIn,
      "GET /api/admin/campaigns/c1": () => ({ body: detail(characters) }),
      "DELETE /api/admin/campaigns/c1/characters/c9": () => {
        characters = [];
        return {};
      },
    });
    await click(app, "Delete Wren Aldous");
    const confirm = () => app.get(".erase button.destructive").element as HTMLButtonElement;
    expect(confirm().disabled).toBe(true);
    await app.get("input[name=confirm-character]").setValue("Wren");
    expect(confirm().disabled).toBe(true);
    await app.get("input[name=confirm-character]").setValue("Wren Aldous");
    await app.get(".erase button.destructive").trigger("click");
    await flushPromises();
    expect(sent("DELETE", "/api/admin/campaigns/c1/characters/c9")).toHaveLength(1);
    expect(app.text()).toContain("Wren Aldous is deleted.");
  });
});

describe("the adventure of a campaign", () => {
  const PATH = "/api/admin/campaigns/c1/adventure";
  const counts = { scenes: 4, threats: 7, tests: 9, facts: 12 };
  const detail = {
    name: "The causeway",
    roomCode: "ABC234",
    systemId: "synthetic",
    system: "Synthetic",
    version: 1,
    latest: 1,
    setting: { open: true, known: false, book: false },
    seats: [],
    characters: [],
  };
  const routes = (adventure: Handler): Record<string, Handler> => ({
    ...signedIn,
    "GET /api/admin/campaigns/c1": { body: detail },
    "GET /api/admin/adventure-profiles": { body: [{ id: "demo", name: "Demo adventure" }] },
    [`GET ${PATH}`]: adventure,
    [`DELETE ${PATH}`]: { status: 204 },
  });

  test("shows counts only, warns a player and deletes after a confirmation", async () => {
    const { app } = await open("/admin/campaigns/c1", routes({ body: counts }));
    const part = app.get(".adventure");
    expect(part.text()).toContain("never a name or a line of the text");
    expect(part.text()).toContain("do not open the GM screens");
    expect(part.findAll("dd").map((d) => d.text())).toEqual(["4", "7", "9", "12"]);
    await click(app, "Delete the adventure");
    expect(sent("DELETE", PATH)).toHaveLength(0);
    await click(app, "Delete adventure");
    expect(sent("DELETE", PATH)).toHaveLength(1);
    expect(part.text()).toContain("The adventure is deleted.");
  });

  test("offers an upload when there is none, and asks for a file", async () => {
    const { app } = await open("/admin/campaigns/c1", routes({ status: 204 }));
    expect(app.get(".adventure").text()).toContain("Demo adventure");
    await app.get(".adventure form").trigger("submit");
    await flushPromises();
    expect(app.get(".adventure [role=alert]").text()).toContain("Choose a PDF file first.");
  });
});

describe("the setting chapter of a campaign", () => {
  const detail = (setting: { open: boolean; known: boolean; book: boolean }) => ({
    name: "The causeway",
    roomCode: "ABC234",
    systemId: "synthetic",
    system: "Synthetic",
    version: 1,
    latest: 1,
    setting,
    seats: [],
    characters: [],
  });

  test("is closed to players and opened again", async () => {
    let open_ = true;
    const { app } = await open("/admin/campaigns/c1", {
      ...signedIn,
      "GET /api/admin/campaigns/c1": () => ({ body: detail({ open: open_, known: true, book: false }) }),
      "PUT /api/admin/campaigns/c1/setting": () => {
        open_ = !open_;
        return { status: 204 };
      },
    });
    await click(app, "Close the setting chapter to players");
    expect(app.text()).toContain("The setting chapter is closed to players.");
    expect(app.text()).toContain("Players have no book to open");
    await click(app, "Let players read the setting chapter");
    expect(app.text()).toContain("Players can read the setting chapter.");
    expect(sent("PUT", "/api/admin/campaigns/c1/setting")).toHaveLength(2);
  });

  test("needs the rulebook imported again where the book does not mark it", async () => {
    const { app } = await open("/admin/campaigns/c1", {
      ...signedIn,
      "GET /api/admin/campaigns/c1": { body: detail({ open: true, known: false, book: false }) },
    });
    expect(app.text()).toContain("import the rulebook again");
    expect(app.text()).not.toContain("Close the setting chapter");
  });
});

const table = (over: object = {}) => ({
  hasPassword: true,
  name: "The causeway",
  roomCode: "ABC234",
  systemId: "emberdeep",
  system: "Emberdeep",
  version: 1,
  latest: 1,
  setting: { open: true, known: false, book: false },
  adventure: false,
  seats: [
    { kind: "gm", character: null, player: "Gwen", pin: false, held: true },
    { kind: "player", character: "c9", player: "Mira", pin: true, held: true },
  ],
  characters: [{ id: "c9", name: "Wren", claimed: true, premade: false }],
  ...over,
});

describe("the admin password", () => {
  const routes = (reply: Reply = {}) => ({ ...signedIn, "POST /api/admin/password": reply });
  const fill = async (app: VueWrapper, current: string, password: string, repeat = password) => {
    await app.get("input[name=current]").setValue(current);
    await app.get("input[name=password]").setValue(password);
    await app.get("input[name=repeat]").setValue(repeat);
    await submit(app);
  };

  test("is checked at its fields before anything is sent", async () => {
    const { app } = await open("/admin/password", routes());
    await fill(app, "old password", "short");
    expect(app.get("[role=alert]").text()).toBe("Use at least 10 characters.");
    await fill(app, "old password", "long enough one", "long enough two");
    expect(app.get("[role=alert]").text()).toBe("The two passwords do not match.");
    await fill(app, "old password", "old password");
    expect(app.get("[role=alert]").text()).toBe("The new password is the same as the current one.");
    expect(sent("POST", "/api/admin/password")).toEqual([]);
  });

  test("says a wrong current password at that field, and confirms a change", async () => {
    let reply: Reply = { status: 403, body: { error: "The current password is wrong." } };
    const { app } = await open("/admin/password", { ...signedIn, "POST /api/admin/password": () => reply });
    await fill(app, "not it", "long enough one");
    expect(app.get("input[name=current]").attributes("aria-invalid")).toBe("true");
    reply = {};
    await fill(app, "old password", "long enough one");
    expect(app.get(".notice").text()).toContain("Every other browser is signed out.");
    expect(json(sent("POST", "/api/admin/password")[1])).toEqual({ current: "old password", password: "long enough one" });
  });

  test("is reached from the header, which folds into a menu", async () => {
    const { app } = await open("/admin/password", routes());
    const menu = button(app, "Menu");
    expect(menu.attributes("aria-expanded")).toBe("false");
    await menu.trigger("click");
    expect(menu.attributes("aria-expanded")).toBe("true");
    expect(app.get(".admin-links").text()).toContain("Change password");
  });

  test("gives the focus back to Menu when Escape folds it", async () => {
    const { app } = await open("/admin/password", routes());
    const menu = button(app, "Menu");
    await menu.trigger("click");
    const link = app.get(".admin-links a");
    (link.element as HTMLElement).focus();
    await link.trigger("keydown", { key: "Escape" });
    expect(menu.attributes("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(menu.element);
  });
});

describe("unused invite codes", () => {
  test("are listed by date, without a code, and one is revoked after a question", async () => {
    let invites = [{ id: "i1", expiresAt: "2026-12-20T10:00:00Z" }];
    const { app } = await open("/admin/invite", {
      ...signedIn,
      "GET /api/admin/invites": () => ({ body: invites }),
      "DELETE /api/admin/invites/i1": () => {
        invites = [];
        return {};
      },
    });
    expect(app.get(".unused").text()).toContain("Made 13 Dec 2026");
    await click(app, /^Revoke the|^Revoke/);
    expect(sent("DELETE", "/api/admin/invites/i1")).toEqual([]);
    await click(app, "Revoke this code");
    expect(sent("DELETE", "/api/admin/invites/i1")).toHaveLength(1);
    expect(app.get(".unused").text()).toContain("None.");
  });
});

describe("freeing a seat", () => {
  const routes = (): Record<string, Handler> => ({
    ...signedIn,
    "GET /api/admin/campaigns/c1": { body: table() },
    "POST /api/admin/campaigns/c1/free": {},
  });

  test("lists a character once, with who plays it, and frees it after a question", async () => {
    const { app } = await open("/admin/campaigns/c1", routes());
    expect(app.findAll(".players li")).toHaveLength(1);
    expect(app.get(".players li").text()).toContain("played by Mira");
    await click(app, /^Free the seat of/);
    expect(app.get("#free-warning").text()).toContain("reads its notes");
    await click(app, "Free the seat");
    expect(json(sent("POST", "/api/admin/campaigns/c1/free")[0])).toEqual({ character: "c9" });
    expect(app.get(".notice").text()).toContain("Wren is free to take.");
  });

  test("frees the GM seat too", async () => {
    const { app } = await open("/admin/campaigns/c1", routes());
    await click(app, "Free the GM seat");
    await click(app, "Free the GM seat");
    expect(json(sent("POST", "/api/admin/campaigns/c1/free")[0])).toEqual({ gm: true });
  });

  test("folds the QR code behind the room code", async () => {
  (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL("http://table.lan:8080/");
    const { app } = await open("/admin/campaigns/c1", routes());
    expect(app.get("details.join-qr").attributes("open")).toBeUndefined();
    expect(app.get(".join-say").text()).toContain("ABC234");
  });
});

describe("the checklist", () => {
  const routes: Record<string, Handler> = {
    ...signedIn,
    "GET /api/systems": { body: [{ id: "emberdeep", name: "Emberdeep" }] },
    "GET /api/admin/campaigns": { body: [{ id: "c1", name: "The causeway", roomCode: "ABC234" }] },
    "GET /api/admin/campaigns/c1": { body: table() },
  };

  test("names the campaign each count belongs to", async () => {
    const { app } = await open("/admin", routes);
    expect(app.text()).toContain("The causeway: 1 character, 0 free to take.");
    expect(app.text()).toContain("The causeway: has a GM.");
  });

  test("leads to the GM seat of the newest campaign", async () => {
    const { app } = await open("/admin", routes);
    expect(app.find('a[href="/admin/campaigns/c1#play"]').exists()).toBe(true);
  });
});

describe("the review of a book, at work", () => {
  const base = "/api/admin/imports/j1";
  const api = (extra: Record<string, Handler> = {}, entries = reviewEntries()): Record<string, Handler> => ({
    ...signedIn,
    [`GET ${base}`]: { body: done },
    [`GET ${base}/entries`]: { body: entries },
    ...extra,
  });

  test("takes an accept of the sure entries back", async () => {
    const taken = [{ list: "skills", id: "climb" }];
    const { app } = await open(
      `/admin/imports/j1/review`,
      api({
        [`POST ${base}/accept-high`]: { body: { accepted: 1, entries: taken } },
        [`POST ${base}/unaccept`]: {},
      }),
    );
    await click(app, /^Accept \d+ high-confidence/);
    await click(app, /^Accept \d+ entr/);
    await click(app, "Undo");
    expect(json(sent("POST", `${base}/unaccept`)[0])).toEqual({ entries: taken });
    expect(app.get(".notice").text()).toContain("Taken back.");
  });

  test("folds the filters until asked, and says how many are set", async () => {
    const { app } = await open("/admin/imports/j1/review", api());
    expect(app.get(".filters").classes()).toContain("folded");
    await click(app, "Filters");
    expect(app.get(".filters").classes()).not.toContain("folded");
    await app.findAll(".filters select")[1]?.setValue("check");
    expect(app.get(".filters-toggle").text()).toBe("Filters (1 set)");
  });

  test("edits a reference by name, not by id", async () => {
    const entries = reviewEntries();
    const at = entries.findIndex((entry) => entry.id === "climb");
    const { app } = await open(`/admin/imports/j1/review?entry=${at}`, api({}, entries));
    await click(app, "Edit");
    const select = app.get<HTMLSelectElement>("select[name=attribute]");
    expect(select.element.value).toBe(entries[at]?.body?.["attribute"]);
    expect(select.findAll("option").length).toBeGreaterThan(1);
    expect(select.element.selectedOptions[0]?.textContent?.trim()).not.toBe(select.element.value);
  });
});

test("a value written as JSON has an example of its own form", async () => {
  const { exampleOf } = await import("../src/admin/shapes.ts");
  expect(exampleOf("keywords", [1])).toEqual(["an-id"]);
  expect(exampleOf("outcomes", "x" as unknown)).toEqual({ name: "Text" });
  expect(exampleOf("pools", { a: 1 })).toEqual({ "an-id": { max: 1 } });
  expect(exampleOf("modifiers", [])).toEqual([{ target: "an-id", value: 1 }]);
});

test("a refused definition names its fields, not their paths", async () => {
  const { app } = await open("/admin/systems", {
    ...signedIn,
    "GET /api/admin/systems/bundled": { body: [] },
    "POST /api/admin/systems": {
      status: 422,
      body: { error: "This is not a valid rulebook file. /pools/0/max must be integer; /system must have required property 'id'." },
    },
  });
  const input = app.get("input[type=file]");
  Object.defineProperty(input.element, "files", { value: [new File(["{}"], "game.json")], configurable: true });
  await input.trigger("change");
  await submit(app);
  expect(app.get(".field-problem").text()).toContain(
    "Pool 1, max: must be a whole number; System: id is missing.",
  );
});

test("gaps of every sheet are said once, and plain gear is folded", async () => {
  const warnings = [{ field: "portrait", message: "Not found on the sheet." }];
  const plain = { kind: "item", index: 0, label: "Blanket", confidence: 0, suggestions: [] };
  const { app } = await open("/admin/characters", {
    ...signedIn,
    "GET /api/admin/campaigns": { body: [{ id: "c1", name: "The causeway", roomCode: "ABC234" }] },
    "GET /api/admin/sheet-profiles": { body: [{ id: "s", name: "Sheets" }] },
    "POST /api/admin/campaigns/c1/characters/import": {
      body: {
        id: "r",
        characters: [
          { index: 0, name: "Wren", matches: [plain], warnings },
          { index: 1, name: "Osk", matches: [], warnings },
        ],
      },
    },
  });
  const input = app.get("input[name=file]");
  Object.defineProperty(input.element, "files", { value: [new File(["%PDF"], "s.pdf")], configurable: true });
  await input.trigger("change");
  await submit(app);
  expect(app.text().match(/Portrait: Not found/g)).toHaveLength(1);
  expect(app.get(".sheet details summary").text()).toBe("1 item kept as plain text");
  expect(app.findAll(".sheet li").map((li) => li.text())).toEqual(["Blanket"]);
});

test("an upload that stands still says so", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const { app } = await open("/admin/import", {
    ...signedIn,
    "GET /api/admin/import/profiles": { body: [{ id: "synthetic", name: "Synthetic" }] },
    "POST /api/admin/imports": () => new Promise<Reply>(() => undefined),
  });
  await app.get("select[name=profile]").setValue("synthetic");
  const input = app.get("input[name=file]");
  Object.defineProperty(input.element, "files", { value: [new File(["%PDF"], "b.pdf")], configurable: true });
  await input.trigger("change");
  await submit(app);
  expect(app.text()).not.toContain("Nothing has been sent");
  vi.advanceTimersByTime(20_000);
  await flushPromises();
  expect(app.text()).toContain("Nothing has been sent for a while.");
});

test("an import of a deleted profile is not named by its id", async () => {
  const item = { id: "j1", status: "done", createdAt: "2026-12-12T10:00:00Z", fileName: "b.pdf", saved: false };
  const { app } = await open("/admin/import", {
    ...signedIn,
    "GET /api/admin/import/profiles": { body: [{ id: "synthetic", name: "Synthetic" }] },
    "GET /api/admin/imports": {
      body: [
        { ...item, profile: "gone-book", profileName: "Gone Book" },
        { ...item, id: "j2", profile: "older-book", profileName: null },
      ],
    },
  });
  expect(app.get(".imports").text()).toContain("Gone Book");
  expect(app.get(".imports").text()).toContain("a deleted profile");
  expect(app.get(".imports").text()).not.toMatch(/gone-book|older-book/);
});

test("a saved book's pictures are opened to readers without a campaign by a switch that says who answers", async () => {
  const item = { id: "j1", profile: "synthetic", status: "done", createdAt: "2026-12-12T10:00:00Z", fileName: "b.pdf" };
  const { app } = await open("/admin/import", {
    ...signedIn,
    "GET /api/admin/import/profiles": { body: [{ id: "synthetic", name: "Synthetic" }] },
    "GET /api/admin/imports": {
      body: [
        { ...item, saved: true, pictures: 12, publicPictures: false },
        { ...item, id: "j2", saved: false, pictures: 12, publicPictures: false },
        { ...item, id: "j3", saved: true, pictures: 0, publicPictures: false },
      ],
    },
    "PUT /api/admin/imports/j1/public-pictures": { status: 204 },
  });
  const boxes = app.findAll(".public-pictures input[type=checkbox]");
  expect(boxes).toHaveLength(1);
  expect(app.get(".public-pictures").text()).toContain("Show its 12 pictures without a campaign");
  expect(app.get(".public-pictures").text()).toContain("only inside a campaign");
  await boxes[0]?.setValue(true);
  await flushPromises();
  expect(json(sent("PUT", "/api/admin/imports/j1/public-pictures")[0])).toEqual({ on: true });
  expect(app.get(".public-pictures").text()).toContain("Anyone who reaches this server sees them.");
});

test("one section is one section", async () => {
  const { app } = await open("/admin/campaigns/c1", {
    ...signedIn,
    "GET /api/admin/campaigns/c1": { body: table() },
    "GET /api/admin/campaigns/c1/documents": { body: [{ id: "d", kind: "setting", name: "Gazetteer", sections: 1 }] },
    "GET /api/admin/reference-profiles": { body: [] },
  });
  expect(app.get(".document-list").text()).toContain("1 section,");
});

describe("a new campaign", () => {
  const routes: Record<string, Handler> = {
    "GET /api/systems": { body: [{ id: "emberdeep", name: "Emberdeep" }] },
    "GET /api/admin/state": { body: { hasAdmin: true, signedIn: false } },
    "POST /api/campaigns": { status: 201, body: { id: "c1", roomCode: "ABC234" } },
    "GET /api/admin/campaigns/c1": { body: table() },
  };

  test("takes the invite code from the link, needs a GM password and opens the campaign page", async () => {
    const { app, router } = await open("/campaigns/new?invite=K7M2Q9XDAB", routes);
    expect((app.get("input[name=invite]").element as HTMLInputElement).value).toBe("K7M2Q9XDAB");
    expect(app.find("input[name=way]").exists()).toBe(false);
    await app.get("input[name=campaign]").setValue("The causeway");
    await app.get("input[name=gm-password]").setValue("too short");
    await submit(app);
    expect(app.text()).toContain("Use at least 10 characters.");
    expect(sent("POST", "/api/campaigns")).toEqual([]);
    expect(app.get("input[name=gm-password]").attributes("autocomplete")).toBe("new-password");
    await app.get("input[name=gm-password]").setValue("lantern causeway");
    await submit(app);
    expect(json(sent("POST", "/api/campaigns")[0])).toEqual({
      name: "The causeway",
      systemId: "emberdeep",
      password: "lantern causeway",
      invite: "K7M2Q9XDAB",
    });
    expect(router.currentRoute.value.fullPath).toBe("/campaigns/c1");
  });
});

describe("the adventure step of the checklist", () => {
  const routes = (adventure: boolean): Record<string, Handler> => ({
    ...signedIn,
    "GET /api/systems": { body: [{ id: "emberdeep", name: "Emberdeep" }] },
    "GET /api/admin/campaigns": { body: [{ id: "c1", name: "The causeway", roomCode: "ABC234" }] },
    "GET /api/admin/campaigns/c1": { body: table({ adventure }) },
  });
  const step = (app: VueWrapper) => app.findAll(".todo > li").find((li) => li.get("h3").text() === "Adventure");

  test("is done once a campaign has one", async () => {
    const { app } = await open("/admin", routes(true));
    expect(step(app)?.classes()).toContain("is-done");
    expect(step(app)?.text()).toContain("The causeway: has an adventure.");
  });

  test("stays open without one", async () => {
    const { app } = await open("/admin", routes(false));
    expect(step(app)?.classes()).not.toContain("is-done");
  });
});

describe("the campaign screen", () => {
  const routes = (over: object = {}): Record<string, Handler> => ({
    ...signedIn,
    "GET /api/admin/campaigns/c1": { body: table(over) },
    "GET /api/admin/campaigns/c1/adventure": { status: 204 },
    "GET /api/admin/adventure-profiles": { body: [{ id: "demo", name: "Demo" }] },
    "GET /api/admin/campaigns/c1/documents": { body: [] },
    "GET /api/admin/reference-profiles": { body: [{ id: "v", name: "Variant", kind: "variant" }] },
  });

  test("has a checklist in the order of preparing, and one filled button", async () => {
    const { app } = await open("/admin/campaigns/c1", routes({ latest: 2 }));
    const links = app.get("nav[aria-label='Checklist']").findAll("a");
    expect(links.map((a) => a.attributes("href"))).toEqual(
      ["#adventure", "#characters", "#invite", "#play", "#gm-material", "#name", "#delete"],
    );
    for (const link of links) expect(app.find(link.attributes("href") as string).exists()).toBe(true);
    expect(app.findAll(".btn.primary").map((b) => b.text())).toEqual(["Update to the new version"]);
  });

  test("asks before what was typed into a form is lost", async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    const { app, router } = await open("/admin/campaigns/c1", routes());
    await click(app, "Add a document");
    await app.get("input[name=document-name]").setValue("House rules");
    await router.push("/admin");
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(router.currentRoute.value.path).toBe("/admin/campaigns/c1");
  });

  test("leaves without asking while nothing was typed", async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    const { app, router } = await open("/admin/campaigns/c1", {
      ...routes(),
      "GET /api/systems": { body: [] },
      "GET /api/admin/campaigns": { body: [] },
    });
    await click(app, "Add a document");
    await click(app, "Rename this campaign");
    await router.push("/admin");
    expect(confirm).not.toHaveBeenCalled();
    expect(router.currentRoute.value.path).toBe("/admin");
  });
});

describe("a refused profile", () => {
  test("is said in plain words", async () => {
    const problems = ["layout: Field required", "headings.0.font: Field required", "surprise: Extra inputs are not permitted", "Not valid YAML in line 1: x."];
    const { app } = await open("/admin/import", {
      ...signedIn,
      "GET /api/admin/import/profiles": { body: [] },
      "POST /api/admin/import/profiles": { status: 422, body: { error: "This profile cannot be used.", problems } },
    });
    const input = app.get<HTMLInputElement>("input[name=profile-file]");
    Object.defineProperty(input.element, "files", { value: [new File(["id: mine"], "mine.yaml")], configurable: true });
    await input.trigger("change");
    await app.get(".book-profiles form").trigger("submit");
    await flushPromises();
    const alert = app.get(".book-profiles [role=alert]");
    expect(alert.findAll("li").map((li) => li.text())).toEqual([
      "The section \"layout\" is missing.",
      "Heading 1, font is missing.",
      "\"surprise\" is not a part of a profile.",
      "Not valid YAML in line 1: x.",
    ]);
    expect(alert.get("a").text()).toBe("How to write a profile");
  });
});

describe("the review, by keyboard and on the saved screen", () => {
  const base = "/api/admin/imports/j1";
  const sure = () =>
    reviewEntries().filter((entry) => entry.audience !== "gm").map((entry) => ({ ...entry, status: "pending" as const }));
  const routes = (extra: Record<string, Handler> = {}): Record<string, Handler> => ({
    ...signedIn,
    [`GET ${base}`]: { body: done },
    [`GET ${base}/entries`]: () => ({ body: structuredClone(sure()) }),
    ...extra,
  });
  const press = async (key: string, on: Element = document.body) => {
    on.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    await flushPromises();
  };
  const statuses = () => calls.filter((c) => c.method === "POST" && c.path.endsWith("/status"));
  const answering = () =>
    Object.fromEntries(sure().map((e) => [`POST ${base}/entries/${e.list}/${e.id}/status`, { status: 204 }]));

  afterEach(() => {
    device.keys = true;
  });

  test("accepts, skips, edits and steps by single keys", async () => {
    const { app, router } = await open("/admin/imports/j1/review?entry=0", routes(answering()));
    await press("ArrowRight");
    expect(router.currentRoute.value.query["entry"]).toBe("1");
    await press("ArrowLeft");
    expect(router.currentRoute.value.query["entry"]).toBe("0");
    await press("a");
    expect(json(statuses()[0])).toEqual({ status: "accepted" });
    await new Promise((resolve) => setTimeout(resolve, 450));
    await press("s");
    expect(json(statuses()[1])).toEqual({ status: "skipped" });
    await press("e");
    expect(app.find("form").exists()).toBe(true);
  });

  test("leaves the keys to a field, to a modifier and to who switched them off", async () => {
    const { app } = await open("/admin/imports/j1/review?entry=0", routes(answering()));
    await press("a", app.get("input[type=search]").element);
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "a", ctrlKey: true, bubbles: true }));
    await app.get("input[name=shortcuts]").setValue(false);
    await press("a");
    expect(statuses()).toHaveLength(0);
    expect(device.keys).toBe(false);
  });

  test("says what the confidence words mean", async () => {
    const { app } = await open("/admin/imports/j1/review", routes());
    expect(app.text()).toContain("High confidence: the importer read it cleanly.");
  });

  test("asks before a campaign takes the new version", async () => {
    const behind = table({ version: 1, latest: 2, systemId: "synthetic" });
    const { app } = await open("/admin/imports/j1/review", routes({
      [`GET ${base}/entries`]: () => ({ body: sure().map((e) => ({ ...e, status: "accepted" })) }),
      [`POST ${base}/seed`]: { body: { systemId: "synthetic", version: 2 } },
      "GET /api/systems": { body: [{ id: "synthetic", name: "Synthetic" }] },
      "GET /api/admin/campaigns": { body: [{ id: "c1", name: "The causeway", roomCode: "ABC234" }] },
      "GET /api/admin/campaigns/c1": { body: behind },
      "POST /api/admin/campaigns/c1/update": { status: 204 },
    }));
    await click(app, "Finish");
    await click(app, /Update to the new version/);
    expect(sent("POST", "/api/admin/campaigns/c1/update")).toHaveLength(0);
    await click(app, "Update the table now");
    expect(sent("POST", "/api/admin/campaigns/c1/update")).toHaveLength(1);
    expect(app.text()).toContain("Now on the new version");
  });
});

describe("the campaign screen for a holder of its GM password", () => {
  const signedOut = { "GET /api/admin/state": { body: { hasAdmin: true, signedIn: false } } };
  const routes = (over: object = {}): Record<string, Handler> => ({
    ...signedOut,
    "GET /api/admin/campaigns/c1": { body: table(over) },
    "GET /api/admin/campaigns/c1/adventure": { status: 204 },
    "GET /api/admin/adventure-profiles": { body: [] },
    "GET /api/admin/campaigns/c1/documents": { body: [] },
    "GET /api/admin/reference-profiles": { body: [] },
    "PUT /api/admin/campaigns/c1/password": {},
  });

  test("opens without the admin sign-in and hides what is the admin's", async () => {
    const { app, router } = await open("/campaigns/c1", routes());
    expect(router.currentRoute.value.path).toBe("/campaigns/c1");
    expect(app.find("#delete").exists()).toBe(false);
    expect(app.text()).not.toContain("Invite someone to start their own campaign");
    expect(app.text()).not.toContain("Sign out");
    expect(app.find('header a[href="/claim"]').exists()).toBe(true);
    expect(app.find('a[href="/campaigns/c1/characters"]').exists()).toBe(true);
  });

  test("says that the right has ended and asks for the password, not the admin sign-in", async () => {
    const { app, router } = await open("/campaigns/c1", {
      ...signedOut,
      "GET /api/admin/campaigns/c1": { status: 401, body: { error: "Admin sign-in required." } },
    });
    expect(router.currentRoute.value.path).toBe("/campaigns/c1");
    expect(app.text()).toContain("This phone does not manage this campaign now.");
    expect(app.find('a[href="/claim?step=gm"]').exists()).toBe(true);
  });

  test("ticks pre-made characters only for one from a sheet", async () => {
    const own = { id: "c9", name: "Wren", claimed: true, premade: false };
    const step = async (characters: object[]) => {
      const { app } = await open("/campaigns/c1", routes({ characters }));
      return app.findAll(".checklist li")[1]?.text();
    };
    expect(await step([own])).toContain("Not done yet.");
    mounted?.unmount();
    expect(await step([own, { id: "c8", name: "Osk", claimed: true, premade: true }])).not.toContain("Not done yet.");
  });

  test("changes the GM password after saying what that ends", async () => {
    const { app } = await open("/campaigns/c1", routes());
    await click(app, "Change the password");
    expect(app.get(".password-form").text()).toContain("Every other phone loses the right");
    await app.get("input[name=gm-password]").setValue("short");
    await app.get(".password-form").trigger("submit");
    expect(app.text()).toContain("Use at least 10 characters.");
    expect(sent("PUT", "/api/admin/campaigns/c1/password")).toEqual([]);
    await app.get("input[name=gm-password]").setValue("a new lantern");
    await app.get(".password-form").trigger("submit");
    await flushPromises();
    expect(json(sent("PUT", "/api/admin/campaigns/c1/password")[0])).toEqual({ password: "a new lantern" });
    expect(app.get(".notice").text()).toContain("The GM password is changed.");
  });

  test("imports character sheets without the list of all campaigns", async () => {
    const { app } = await open("/campaigns/c1/characters", {
      ...routes(),
      "GET /api/admin/sheet-profiles": { body: [{ id: "p", name: "Sheet" }] },
    });
    expect(app.find("select[name=campaign]").exists()).toBe(false);
    expect(app.find('header a[href="/campaigns/c1"]').exists()).toBe(true);
    expect(sent("GET", "/api/admin/campaigns")).toEqual([]);
  });

  test("lets the admin set the first password of an older campaign", async () => {
    const { app } = await open("/admin/campaigns/c1", { ...routes({ hasPassword: false }), ...signedIn });
    expect(app.text()).toContain("No GM password is set.");
    await app.get("input[name=gm-password]").setValue("first lantern");
    await app.get(".password-form").trigger("submit");
    await flushPromises();
    expect(json(sent("PUT", "/api/admin/campaigns/c1/password")[0])).toEqual({ password: "first lantern" });
  });
});

describe("the way from the campaign page to the table", () => {
  const elsewhere = { campaign: { id: "c2" } };
  const routes = (): Record<string, Handler> => {
    let joined = false;
    return {
      ...signedIn,
      "GET /api/admin/campaigns/c1": { body: table() },
      "GET /api/admin/campaigns/c1/adventure": { status: 204 },
      "GET /api/admin/adventure-profiles": { body: [] },
      "GET /api/admin/campaigns/c1/documents": { body: [] },
      "GET /api/admin/reference-profiles": { body: [] },
      "GET /api/table": () => ({ body: joined ? { campaign: { id: "c1" }, mine: null } : elsewhere }),
      "POST /api/join": () => {
        joined = true;
        return {};
      },
    };
  };

  test.each([
    ["Take the GM seat", "/claim?step=gm"],
    ["Play a character", "/claim"],
  ])("%s joins the campaign of the page first", async (name, path) => {
    const { app, router } = await open("/admin/campaigns/c1", routes());
    await click(app, name);
    await vi.dynamicImportSettled();
    await flushPromises();
    expect(json(sent("POST", "/api/join")[0])).toEqual({ roomCode: "ABC234" });
    expect(router.currentRoute.value.fullPath).toBe(path);
  });

  test("changes nothing when the reader stays on the page", async () => {
    vi.stubGlobal("confirm", () => false);
    const { app, router } = await open("/admin/campaigns/c1", routes());
    await click(app, "Rename this campaign");
    await app.get("input[name=campaign-name]").setValue("Another name");
    await click(app, "Play a character");
    expect(sent("POST", "/api/join")).toEqual([]);
    expect(router.currentRoute.value.path).toBe("/admin/campaigns/c1");
  });
});
