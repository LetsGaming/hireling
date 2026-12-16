import { onUnmounted, type Ref, ref, watch } from "vue";
import { onBeforeRouteLeave } from "vue-router";

const SENDING = "A file is still being sent. Leave anyway? It will not be stored.";
const FILLED = "What you entered here is not saved. Leave anyway?";
const UNADDED = "The sheets are read, but nobody is added yet. Leave anyway? The reading is thrown away.";

const open = new Set<{ pending: () => boolean; question: string }>();
/** Set once the reader has agreed, so that signing out does not ask a second time on the way. */
let agreed = false;

/** True when nothing would be lost, or the reader gives it up. */
export function mayGiveUp(): boolean {
  const held = agreed ? undefined : [...open].find(({ pending }) => pending());
  if (!held) return true;
  agreed = window.confirm(held.question);
  return agreed;
}

/** The reader changed their mind after agreeing, or what they agreed to did not happen. */
export function stayed(): void {
  agreed = false;
}

/** Asks before the page is left, closed or reloaded while this part of it holds something that would be lost. */
function useAskWhile(pending: () => boolean, question: string): void {
  const entry = { pending, question };
  open.add(entry);
  const warn = (event: BeforeUnloadEvent) => {
    if (pending()) event.preventDefault();
  };
  window.addEventListener("beforeunload", warn);
  onBeforeRouteLeave(mayGiveUp);
  onUnmounted(() => {
    open.delete(entry);
    agreed = false;
    window.removeEventListener("beforeunload", warn);
  });
}

export const useAskWhileSending = (sending: () => boolean): void => useAskWhile(sending, SENDING);

/** For a form that has been typed into or holds a chosen file. */
export const useAskWhileFilled = (filled: () => boolean): void => useAskWhile(filled, FILLED);

/** For a file that was read and waits to be confirmed. */
export const useAskWhileUnadded = (unadded: () => boolean): void => useAskWhile(unadded, UNADDED);

/** How long a file may stand still on its way before that is said. */
export const STALL_MS = 20_000;

/** True while a file is being sent and no more of it has gone for a while. */
export function useStalled(sending: () => boolean, percent: () => number): Ref<boolean> {
  const stalled = ref(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  watch([sending, percent], ([busy, share]) => {
    clearTimeout(timer);
    stalled.value = false;
    // Once all of it is sent the server is reading, which takes as long as it takes.
    if (busy && share < 100) timer = setTimeout(() => (stalled.value = true), STALL_MS);
  });
  onUnmounted(() => clearTimeout(timer));
  return stalled;
}

export const STALLED =
  "Nothing has been sent for a while. Check the connection, or cancel and send the file again.";
