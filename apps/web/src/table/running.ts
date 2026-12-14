import type { SessionView } from "@hireling/shared";
import { reactive } from "vue";

export type SessionStatus = SessionView["session"]["status"];

/** Pausing, ending and starting are the GM's, and anyone's at a table without one. */
export const mayRun = (view: Pick<SessionView, "me" | "hasGm">): boolean => view.me.kind === "gm" || !view.hasGm;

export const homeOf = (view: Pick<SessionView, "me"> | null): string => (view?.me.kind === "gm" ? "/gm" : "/play");

/** What a session entry in the menu and on the table is called. */
export const sessionAction: Record<SessionStatus, string> = {
  open: "Pause or end session",
  paused: "Resume or end session",
  ended: "Start the next session",
};

export const sessionState = ({ number, status }: SessionView["session"]): string =>
  status === "paused" ? `Session ${number} is paused` : `Session ${number} ended`;

/** The paused or ended state this device chose to look past; the next change of state shows again. */
export const peek = reactive({ key: "" });
export const peekKey = ({ number, status }: SessionView["session"]): string => `${number}:${status}`;
