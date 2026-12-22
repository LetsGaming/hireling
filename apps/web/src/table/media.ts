import { onUnmounted, ref, type Ref } from "vue";

/** Whether a media query holds now. */
export function useMedia(query: string): Ref<boolean> {
  const list = typeof window === "undefined" ? undefined : window.matchMedia(query);
  const matches = ref(list?.matches ?? false);
  const update = () => (matches.value = list?.matches ?? false);
  list?.addEventListener("change", update);
  onUnmounted(() => list?.removeEventListener("change", update));
  return matches;
}

/** A laptop: wide and high enough for parts side by side and the sections in a rail. In em, so that enlarged text keeps the phone layout. */
export const LAPTOP = "(min-width: 68em) and (min-height: 40em)";

/** From a tablet on: wide enough for the parts of a screen side by side. */
export const ROOMY = "(min-width: 48em)";

/** A device worked by touch alone has no keys to name. */
export const TOUCH_ONLY = "(hover: none) and (pointer: coarse)";
