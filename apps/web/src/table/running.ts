import type { SessionView } from "@hireling/shared";
import { reactive } from "vue";
import { whenOf } from "./journal";
import { current } from "./kept";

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

/** "since 20:45" or "ended 7 December, 20:45"; empty while the session runs. */
export const sessionSince = ({ status, since }: SessionView["session"]): string =>
  status === "open" || !since ? "" : `${status === "paused" ? "since" : "ended"} ${whenOf(since)}`;

/** The paused or ended state this device chose to look past; the next change of state shows again. */
export const peek = reactive({ key: "" });
export const peekKey = ({ number, status }: SessionView["session"]): string => `${current()}:${number}:${status}`;
/** Whether the paused or ended state takes the place of the table. */
export const coversTable = (session: SessionView["session"] | undefined): boolean =>
  session !== undefined && session.status !== "open" && peek.key !== peekKey(session);
