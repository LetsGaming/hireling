import { tableApi } from "./api";
import { clearDrafts } from "./build/drafts";
import { clearUnsent } from "./build/SavedField.vue";
import { durable } from "./durable";
import { createSessionStore, LOOKED_UP, type SessionStore, type SocketLike } from "./store";

let store: SessionStore | undefined;

/** The one store of this page, started on first use. */
export function useSession(): SessionStore {
  if (!store) {
    const created = createSessionStore({
      connect: () => {
        const scheme = location.protocol === "https:" ? "wss" : "ws";
        return new WebSocket(`${scheme}://${location.host}/api/table/socket`) as SocketLike;
      },
      storage: durable,
      load: { lobby: tableApi.lobby, definition: tableApi.definition },
    });
    window.addEventListener("online", () => created.wake());
    window.addEventListener("offline", () => created.drop());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") created.wake();
    });
    store = created;
  }
  store.start();
  return store;
}

/** After leaving or claiming: the next screen must not show what the last seat could see. */
export function resetSession(): void {
  clearDrafts();
  clearUnsent();
  if (store) store.reset();
  else {
    localStorage.removeItem("hireling.cache");
    durable.removeItem("hireling.unsent");
    localStorage.removeItem(LOOKED_UP);
  }
}
