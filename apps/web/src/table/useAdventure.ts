import { ref, shallowRef, watch } from "vue";
import { ApiError } from "../admin/api";
import type { Adventure } from "./adventure";
import { tableApi, words } from "./api";
import { useGmPeek } from "./gmPeek";
import { useSession } from "./session";

/** Read afresh by each screen and held only in memory: nothing of it is left on the phone. */
export function useAdventure() {
  const store = useSession();
  const peek = useGmPeek();
  /** Null when the campaign has none, undefined while that is not known. */
  const adventure = shallowRef<Adventure | null>();
  const problem = ref("");

  async function load(): Promise<void> {
    if (!peek.value && (!store.online || store.view?.me.kind !== "gm")) return;
    problem.value = "";
    try {
      adventure.value = await tableApi.adventure();
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) adventure.value = null;
      else problem.value = words(error);
    }
  }
  watch(() => [store.online, store.view?.me.kind, peek.value !== null], load, { immediate: true });

  return { adventure, problem, load };
}
