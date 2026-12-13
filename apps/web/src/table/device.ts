import { reactive, watch } from "vue";

export type Theme = "system" | "dark" | "light";

const KEY = "hireling.device";

interface DevicePrefs {
  theme: Theme;
  keepAwake: boolean;
  playerName: string;
}

function read(): DevicePrefs {
  const prefs: DevicePrefs = { theme: "system", keepAwake: false, playerName: "" };
  try {
    return { ...prefs, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<DevicePrefs>) };
  } catch {
    return prefs;
  }
}

export const canKeepAwake = (): boolean => typeof navigator !== "undefined" && "wakeLock" in navigator;

/** What belongs to this phone rather than to a seat. */
export const device = reactive(typeof localStorage === "undefined" ? { theme: "system", keepAwake: false, playerName: "" } : read()) as DevicePrefs;

/** The browser's own bar takes the colour of the page ground. */
function colourBar(): void {
  const paper = getComputedStyle(document.documentElement).getPropertyValue("--paper").trim();
  if (paper) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", paper);
}

function applyTheme(theme: Theme): void {
  if (theme === "system") delete document.documentElement.dataset["theme"];
  else document.documentElement.dataset["theme"] = theme;
  colourBar();
}

/** Applies the stored choices and keeps them applied. Call once, in the browser. */
export function startDevice(): void {
  let lock: { release(): Promise<void> } | null = null;
  const hold = async (): Promise<void> => {
    await lock?.release().catch(() => undefined);
    lock = null;
    if (!device.keepAwake || !canKeepAwake() || document.visibilityState !== "visible") return;
    // Refused on low battery or an insecure origin; the setting then does nothing.
    lock = await navigator.wakeLock.request("screen").catch(() => null);
  };
  watch(() => device.theme, applyTheme, { immediate: true });
  window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", colourBar);
  watch(() => device.keepAwake, () => void hold(), { immediate: true });
  watch(device, () => localStorage.setItem(KEY, JSON.stringify(device)));
  // The browser drops the lock whenever the app goes to the background.
  document.addEventListener("visibilitychange", () => void hold());
}
