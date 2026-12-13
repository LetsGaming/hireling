import { nextTick } from "vue";

/** Focuses once the change that removed or disabled the focused control has been drawn. */
export async function focusOn(selector: string, root: ParentNode | undefined = document): Promise<void> {
  await nextTick();
  root?.querySelector<HTMLElement>(selector)?.focus();
}
