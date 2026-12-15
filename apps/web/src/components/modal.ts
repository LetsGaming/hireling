import type { ComputedRef, InjectionKey } from "vue";

/** Whether the panel on this screen makes the rest of the page unreachable. */
export const modalPanel: InjectionKey<ComputedRef<boolean>> = Symbol("modalPanel");
