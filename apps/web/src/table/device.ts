import { reactive, watch } from "vue";

export type Theme = "system" | "dark" | "light";

const KEY = "hireling.device";

interface DevicePrefs {
  theme: Theme;
  keepAwake: boolean;
  playerName: string;
  /** Single letters and digits act on the GM table, which dictation and switch users may need off. */
  keys: boolean;
}

function read(): DevicePrefs {
  const prefs: DevicePrefs = { theme: "system", keepAwake: false, playerName: "", keys: true };
  try {
    return { ...prefs, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<DevicePrefs>) };
  } catch {
    return prefs;
  }
}

export const canKeepAwake = (): boolean => typeof navigator !== "undefined" && "wakeLock" in navigator;

/** What belongs to this phone rather than to a seat. */
export const device = reactive(typeof localStorage === "undefined" ? { theme: "system", keepAwake: false, playerName: "", keys: true } : read()) as DevicePrefs;

/** The browser's own bar takes the colour of the page ground. */
function colourBar(): void {
  const paper = getComputedStyle(document.documentElement).getPropertyValue("--paper").trim();
  if (paper) document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute("content", paper));
}

function applyTheme(theme: Theme): void {
  if (theme === "system") delete document.documentElement.dataset["theme"];
  else document.documentElement.dataset["theme"] = theme;
  colourBar();
}

/** Applies the stored choices and keeps them applied. Call once, in the browser. */
export function startDevice(): void {
  let lock: { release(): Promise<void> } | null = null;
  let latest = 0;
  const hold = async (): Promise<void> => {
    const turn = ++latest;
    const held = lock;
    lock = null;
    await held?.release().catch(() => undefined);
    if (turn !== latest || !device.keepAwake || !canKeepAwake() || document.visibilityState !== "visible") return;
    // Refused on low battery or an insecure origin; the setting then does nothing.
    const next = await navigator.wakeLock.request("screen").catch(() => null);
    // A later change overtook this request.
    if (turn !== latest) await next?.release().catch(() => undefined);
    else lock = next;
  };
  watch(() => device.theme, applyTheme, { immediate: true });
  window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", colourBar);
  watch(() => device.keepAwake, () => void hold(), { immediate: true });
  watch(device, () => localStorage.setItem(KEY, JSON.stringify(device)));
  // The browser drops the lock whenever the app goes to the background.
  document.addEventListener("visibilitychange", () => void hold());
}
