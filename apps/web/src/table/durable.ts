/**
 * Unsent changes also go to IndexedDB. The browser writes `localStorage` to disk seconds later, so a
 * phone that closes the app in that time would lose them.
 */
const UNSENT = "hireling.unsent";
/** When `localStorage` and the database last changed it, so that the newer of the two wins on start. */
const WHEN = "hireling.unsent.at";
const STORE = "kept";

let opening: Promise<IDBDatabase> | undefined;

function database(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("hireling", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error as Error);
  });
  return opening;
}

async function write(value: string | null, at: number): Promise<void> {
  const transaction = (await database()).transaction(STORE, "readwrite", { durability: "strict" });
  transaction.objectStore(STORE).put({ at, value }, UNSENT);
}

/** Brings back what `localStorage` lost. Call it before anything reads the unsent changes. */
export async function restoreUnsent(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const read = database().then(
    (db) =>
      new Promise<unknown>((resolve) => {
        const request = db.transaction(STORE).objectStore(STORE).get(UNSENT);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(undefined);
      }),
  );
  // The app must start even where the database hangs or is refused.
  const late = new Promise<undefined>((resolve) => setTimeout(resolve, 2000));
  const value = await Promise.race([read, late]).catch(() => undefined);
  const kept = typeof value === "string" ? { at: 0, value } : value;
  if (!kept || typeof kept !== "object" || !("at" in kept) || !("value" in kept)) return;
  if (typeof kept.at !== "number") return;
  const local = Number(localStorage.getItem(WHEN) ?? 0);
  // The same moment, but nothing left in `localStorage`: the copy it lost.
  const lost = kept.at === local && typeof kept.value === "string" && localStorage.getItem(UNSENT) === null;
  if (kept.at <= local && !lost) return;
  if (typeof kept.value === "string") localStorage.setItem(UNSENT, kept.value);
  else localStorage.removeItem(UNSENT);
  localStorage.setItem(WHEN, String(kept.at));
}

const mirror = (key: string, value: string | null): void => {
  if (key !== UNSENT) return;
  const at = Date.now();
  localStorage.setItem(WHEN, String(at));
  if (typeof indexedDB !== "undefined") void write(value, at).catch(() => undefined);
};

export const durable: Pick<Storage, "getItem" | "setItem" | "removeItem"> = {
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => {
    localStorage.setItem(key, value);
    mirror(key, value);
  },
  removeItem: (key) => {
    localStorage.removeItem(key);
    mirror(key, null);
  },
};
