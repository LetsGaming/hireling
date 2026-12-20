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

async function write(key: string, value: string | null, at: number): Promise<void> {
  const transaction = (await database()).transaction(STORE, "readwrite", { durability: "strict" });
  transaction.objectStore(STORE).put({ at, value }, key);
}

/** Unsent changes are kept by campaign, each under a key of its own. */
const isUnsent = (key: string): boolean => key === UNSENT || key.startsWith(`${UNSENT}:`);
const whenOf = (key: string): string => key.replace(UNSENT, WHEN);

function restore(key: string, found: unknown): void {
  const kept = typeof found === "string" ? { at: 0, value: found } : found;
  if (!kept || typeof kept !== "object" || !("at" in kept) || !("value" in kept)) return;
  if (typeof kept.at !== "number") return;
  const local = Number(localStorage.getItem(whenOf(key)) ?? 0);
  // The same moment, but nothing left in `localStorage`: the copy it lost.
  const lost = kept.at === local && typeof kept.value === "string" && localStorage.getItem(key) === null;
  if (kept.at <= local && !lost) return;
  if (typeof kept.value === "string") localStorage.setItem(key, kept.value);
  else localStorage.removeItem(key);
  localStorage.setItem(whenOf(key), String(kept.at));
}

/** Brings back what `localStorage` lost. Call it before anything reads the unsent changes. */
export async function restoreUnsent(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const read = database().then(
    (db) =>
      new Promise<[string, unknown][]>((resolve) => {
        const transaction = db.transaction(STORE);
        const keys = transaction.objectStore(STORE).getAllKeys();
        const values = transaction.objectStore(STORE).getAll();
        transaction.oncomplete = () => resolve(keys.result.map((key, at) => [String(key), values.result[at] as unknown]));
        transaction.onerror = () => resolve([]);
      }),
  );
  // The app must start even where the database hangs or is refused.
  const late = new Promise<[string, unknown][]>((resolve) => setTimeout(() => resolve([]), 2000));
  for (const [key, found] of await Promise.race([read, late]).catch((): [string, unknown][] => [])) {
    if (isUnsent(key)) restore(key, found);
  }
}

const mirror = (key: string, value: string | null): void => {
  if (!isUnsent(key)) return;
  const at = Date.now();
  localStorage.setItem(whenOf(key), String(at));
  if (typeof indexedDB !== "undefined") void write(key, value, at).catch(() => undefined);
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
