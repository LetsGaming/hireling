import { reactive } from "vue";
import { LAPTOP } from "../media";

/** How the GM left the table screen, which it takes up again when it comes back. */
export const gmScreen = reactive({
  /** The campaign all of this belongs to, by its room code. */
  campaign: "",
  tab: "enemies",
  /** Characters whose card is open. */
  open: [] as string[],
  reveal: false,
  /** The table was shown once since this campaign was opened. */
  seen: false,
});

/** A laptop shows the enemies beside the rail, without tabs. */
export const COLUMNS = LAPTOP;
/** A phone of usual text size has the damage bar in its dock. Where it is lower or narrower, the bar would leave no list. */
export const DOCKED = "(min-width: 20em) and (max-width: 40em) and (min-height: 38em)";
