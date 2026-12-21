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

/** A laptop shows the table in three columns, without tabs. In em, so that enlarged text keeps the tabs. */
export const COLUMNS = "(min-width: 68em) and (min-height: 40em)";
/** A phone of usual text size has the damage bar in its dock. Where it is lower or narrower, the bar would leave no list. */
export const DOCKED = "(min-width: 20em) and (max-width: 40em) and (min-height: 38em)";
