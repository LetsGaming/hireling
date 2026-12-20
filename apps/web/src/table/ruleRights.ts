import { computed, ref, watch } from "vue";
import { adminApi } from "../admin/api";
import { useGmPeek } from "./gmPeek";
import { useSession } from "./session";

/**
 * The GM changes the rules, as does whoever opened the GM material after the warning. At a table
 * without a GM, a phone signed in as the admin does.
 */
export function useRuleRights() {
  const store = useSession();
  const peek = useGmPeek();
  const admin = ref(false);
  const open = computed(() => store.view?.hasGm === false && store.online);
  watch(
    open,
    async (ask) => {
      if (!ask) return;
      // Without an answer the screen stays read only; the server decides on every change anyway.
      admin.value = await adminApi.state().then(
        (state) => state.signedIn,
        () => false,
      );
    },
    { immediate: true },
  );
  return computed(
    () => peek.value !== null || store.view?.me.kind === "gm" || (store.view?.hasGm === false && admin.value),
  );
}
