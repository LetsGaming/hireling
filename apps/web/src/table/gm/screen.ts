import { reactive } from "vue";

/** How the GM left the table screen, which it takes up again when it comes back. */
export const gmScreen = reactive({
  /** The campaign all of this belongs to, by its room code. */
  campaign: "",
  tab: "enemies",
  /** Characters whose card is open. */
  open: [] as string[],
  unclaimed: false,
  reveal: false,
  /** Null until the table is first known. */
  join: null as boolean | null,
});
