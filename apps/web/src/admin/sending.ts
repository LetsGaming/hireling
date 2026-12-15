import { onUnmounted } from "vue";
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
