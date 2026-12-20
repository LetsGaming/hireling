/**
 * GM-only material opened from campaign management by a phone without the GM seat, after the
 * warning. Held in memory alone, and over once a screen outside the GM material is shown.
 */
import { GM_WARNING_HEADER, type PublicDefinition } from "@hireling/shared";
import { computed, shallowRef } from "vue";
import { tableApi } from "./api";
import { useSession } from "./session";

interface Peek {
  campaign: string;
  /** The campaign page it was opened from. */
  back: string;
  /** A phone without a seat has none of its own. */
  definition: PublicDefinition;
}

export const gmPeek = shallowRef<Peek | null>(null);

export async function openGmPeek(campaign: string, back: string): Promise<void> {
  gmPeek.value = { campaign, back, definition: await tableApi.definition() };
}

export function closeGmPeek(): void {
  gmPeek.value = null;
}

export const gmPeekHeaders = (): Record<string, string> =>
  gmPeek.value ? { [GM_WARNING_HEADER]: gmPeek.value.campaign } : {};

/** The GM seat needs no warning, so its screens stay as they are. */
export function useGmPeek() {
  const store = useSession();
  return computed(() => (store.view?.me.kind === "gm" ? null : gmPeek.value));
}
