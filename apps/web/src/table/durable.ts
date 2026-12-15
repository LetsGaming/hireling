/**
 * Unsent changes also go to IndexedDB. The browser writes `localStorage` to disk seconds later, so a
 * phone that closes the app in that time would lose them.
 */
const UNSENT = "hireling.unsent";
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

async function write(value: string | null): Promise<void> {
  const transaction = (await database()).transaction(STORE, "readwrite", { durability: "strict" });
  const store = transaction.objectStore(STORE);
  if (value === null) store.delete(UNSENT);
  else store.put(value, UNSENT);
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
  if (typeof value === "string") localStorage.setItem(UNSENT, value);
}

const mirror = (key: string, value: string | null): void => {
  if (key === UNSENT && typeof indexedDB !== "undefined") void write(value).catch(() => undefined);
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
