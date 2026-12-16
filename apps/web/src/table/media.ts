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

/** A device worked by touch alone has no keys to name. */
export const TOUCH_ONLY = "(hover: none) and (pointer: coarse)";
