// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createMemoryHistory } from "vue-router";
import App from "../src/App.vue";
import { createAppRouter } from "../src/router.ts";
import { sheetImport } from "./admin-data.ts";

type Reply = { status?: number; body?: unknown };

/** Answers the upload through the stubbed fetch. */
class FakeXhr {
  upload = {};
  status = 0;
  responseText = "";
  onload: (() => void) | null = null;
  private method = "";
  private url = "";
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  send(body: FormData) {
    void fetch(this.url, { method: this.method, body }).then(async (response) => {
      this.status = response.status;
      this.responseText = await response.text();
      this.onload?.();
    });
  }
  abort() {}
  getResponseHeader() {
    return null;
  }
}

let calls: { key: string; body: unknown }[] = [];
let routes: Record<string, Reply>;
let mounted: VueWrapper | undefined;

beforeEach(() => {
  calls = [];
  routes = {
    "GET /api/admin/state": { body: { hasAdmin: true, signedIn: true } },
    "GET /api/admin/campaigns": { body: [{ id: "c1", name: "The causeway", roomCode: "ABC234" }] },
    "GET /api/admin/sheet-profiles": { body: [{ id: "synthetic", name: "Synthetic sheet" }] },
    "POST /api/admin/campaigns/c1/characters/import": { body: sheetImport },
    "POST /api/admin/character-imports/i1/commit": { body: { added: ["Wren"] } },
  };
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  vi.stubGlobal("fetch", async (path: string, init: RequestInit = {}) => {
    const key = `${init.method ?? "GET"} ${path}`;
    calls.push({ key, body: init.body });
    const reply = routes[key];
    if (!reply) throw new Error(`no reply for ${key}`);
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
  });
});
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  vi.unstubAllGlobals();
});

async function upload() {
  const router = createAppRouter(createMemoryHistory());
  await router.push("/admin/characters");
  mounted = mount(App, { global: { plugins: [router] }, attachTo: document.body });
  await flushPromises();
  const file = mounted.get<HTMLInputElement>("input[type=file]");
  Object.defineProperty(file.element, "files", { value: [new File(["%PDF-1.7"], "sheets.pdf")] });
  await file.trigger("change");
  await mounted.get("form").trigger("submit");
  await flushPromises();
  return mounted;
}

const commit = async (app: VueWrapper) => {
  await app.get("form.resolve").trigger("submit");
  await flushPromises();
  return JSON.parse(String(calls.find((c) => c.key.endsWith("/commit"))?.body)) as unknown;
};

describe("importing character sheets", () => {
  test("sends the layout before the file, and shows names, matches and warnings", async () => {
    const app = await upload();
    const form = calls.find((c) => c.key.endsWith("/characters/import"))?.body as FormData;
    expect([...form.keys()]).toEqual(["profile", "file"]);
    expect(app.text()).toContain("Wren");
    expect(app.text()).toContain("Lamp Vow");
    expect(app.text()).toContain("The sheet has no portrait.");
    expect(app.text()).toContain("1 name matched");
  });

  test("keeps an unmatched name as free text unless a match is picked", async () => {
    expect(await commit(await upload())).toEqual({ choices: [], skip: [] });
  });

  test("commits the picked match and leaves out a skipped character", async () => {
    const app = await upload();
    await app.get("select[name='match-0-ability-0']").setValue("lamplight-ward");
    await app.get("input[name=skip-1]").setValue(true);
    expect(await commit(app)).toEqual({
      choices: [{ character: 0, kind: "ability", index: 0, id: "lamplight-ward" }],
      skip: [1],
    });
    expect(app.text()).toContain("Added: Wren");
  });

  test("asks before leaving or reloading while the reading is not added yet", async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    const reload = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const app = await upload();
    expect(reload()).toBe(true);
    const router = app.vm.$router;
    await router.push("/admin");
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(router.currentRoute.value.path).toBe("/admin/characters");
    await commit(app);
    expect(reload()).toBe(false);
    await router.push("/admin");
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  test("says why a file could not be read", async () => {
    routes["POST /api/admin/campaigns/c1/characters/import"] = {
      status: 422,
      body: { error: "The sheets could not be read with this layout." },
    };
    expect((await upload()).get("[role=alert]").text()).toContain("could not be read with this layout");
  });
});
