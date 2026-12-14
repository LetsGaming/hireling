// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from "vitest";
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

afterEach(() => vi.unstubAllGlobals());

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
