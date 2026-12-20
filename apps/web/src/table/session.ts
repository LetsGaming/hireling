import { tableApi } from "./api";
import { clearDrafts } from "./build/drafts";
import { clearUnsent } from "./build/unsent";
import { durable } from "./durable";
import { current, follow, keyOf } from "./kept";
import { createSessionStore, LOOKED_UP, type SessionStore, type SocketLike } from "./store";

let store: SessionStore | undefined;
/** While the phone changes campaigns, nothing of the table may be asked for. */
let moving = false;
let wanted = false;

/** The one store of this page, started on first use. */
export function useSession(): SessionStore {
  if (!store) {
    const created = createSessionStore({
      connect: () => {
        const scheme = location.protocol === "https:" ? "wss" : "ws";
        return new WebSocket(`${scheme}://${location.host}/api/table/socket`) as SocketLike;
      },
      storage: durable,
      load: { lobby: tableApi.lobby, definition: tableApi.definition, campaigns: tableApi.campaigns },
      campaign: { current, learn: follow },
    });
    window.addEventListener("online", () => created.wake());
    window.addEventListener("offline", () => created.drop());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") created.wake();
    });
    store = created;
  }
  if (moving) wanted = true;
  else store.start();
  return store;
}

/** Before changing campaigns: the connection closes, so that the server closing it is not heard as a lost seat. */
export async function detach(): Promise<void> {
  moving = true;
  wanted = false;
  store?.detach();
  await store?.idle();
}

export function attach(): void {
  moving = false;
  if (wanted) store?.start();
}

/** After leaving or claiming: the next screen must not show what the last seat could see. */
export function resetSession(): void {
  clearDrafts();
  clearUnsent();
  if (store) store.reset();
  else {
    localStorage.removeItem(keyOf("hireling.cache"));
    durable.removeItem(keyOf("hireling.unsent"));
    localStorage.removeItem(keyOf(LOOKED_UP));
  }
}
