// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from "vitest";
import { createMemoryHistory } from "vue-router";
import { createAppRouter } from "../src/router";
import { followUpdates } from "../src/update";

function worker(controller: object | null) {
  const listeners: (() => void)[] = [];
  const sw = {
    controller,
    addEventListener: (_: string, listener: () => void) => listeners.push(listener),
    getRegistration: async () => undefined,
  };
  Object.defineProperty(navigator, "serviceWorker", { value: sw, configurable: true });
  return () => listeners.forEach((listener) => listener());
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.innerHTML = "";
  sessionStorage.clear();
});

test("reloads when a newer version takes over, not when the first one does", () => {
  const reload = vi.fn();
  vi.stubGlobal("location", { reload });
  const takeOver = worker(null);
  followUpdates();
  takeOver();
  expect(reload).not.toHaveBeenCalled();
  takeOver();
  expect(reload).toHaveBeenCalledOnce();
});

test("waits again when the next field is being typed in after the pause", () => {
  vi.useFakeTimers();
  const reload = vi.fn();
  vi.stubGlobal("location", { reload });
  document.body.innerHTML = '<input value="first"><input value="second">';
  const [first, second] = [...document.querySelectorAll("input")] as [HTMLInputElement, HTMLInputElement];
  const takeOver = worker({});
  followUpdates();
  first.focus();
  takeOver();
  first.blur();
  second.focus();
  vi.advanceTimersByTime(2000);
  expect(reload).not.toHaveBeenCalled();
  second.blur();
  vi.advanceTimersByTime(2000);
  expect(reload).toHaveBeenCalledOnce();
});

test.each([
  "Unable to preload CSS for /assets/admin.css",
  "Failed to fetch dynamically imported module: /assets/admin.js",
])("loads the page anew once when a screen cannot be fetched: %s", async (message) => {
  const assign = vi.fn();
  vi.stubGlobal("location", { assign });
  const router = createAppRouter(createMemoryHistory());
  router.addRoute({ path: "/gone", component: () => Promise.reject(new Error(message)) });
  await router.push("/gone").catch(() => undefined);
  await router.push("/gone").catch(() => undefined);
  expect(assign.mock.calls).toEqual([["/gone"]]);
});
