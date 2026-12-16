import { onUnmounted, type Ref, ref, watch } from "vue";
import { onBeforeRouteLeave } from "vue-router";

const busy = new Set<() => boolean>();
/** Set once the reader has agreed, so that signing out does not ask a second time on the way. */
let agreed = false;

/** True when nothing is being sent, or the reader gives it up. */
export function mayGiveUp(): boolean {
  if (agreed || ![...busy].some((sending) => sending())) return true;
  agreed = window.confirm("A file is still being sent. Leave anyway? It will not be stored.");
  return agreed;
}

/** The reader changed their mind after agreeing, or what they agreed to did not happen. */
export function stayed(): void {
  agreed = false;
}

/** Asks before the page is left, closed or reloaded while this part of it is sending. */
export function useAskWhileSending(sending: () => boolean): void {
  busy.add(sending);
  const warn = (event: BeforeUnloadEvent) => {
    if (sending()) event.preventDefault();
  };
  window.addEventListener("beforeunload", warn);
  onBeforeRouteLeave(mayGiveUp);
  onUnmounted(() => {
    busy.delete(sending);
    agreed = false;
    window.removeEventListener("beforeunload", warn);
  });
}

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
