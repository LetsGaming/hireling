import type { IconName } from "../components/icons";
import type { NavItem, StripAction, StripTone } from "../components/types";

export interface StripState {
  message?: string;
  tone?: StripTone;
  icon?: IconName;
  actions?: StripAction[];
}

const undo: StripAction = { id: "undo", label: "Undo", icon: "undo" };

export const strips: Record<"none" | "changed" | "offline" | "failed" | "waiting", StripState> = {
  none: {},
  changed: { message: "Change saved", tone: "ok", icon: "ok", actions: [undo] },
  offline: { message: "Offline. 2 changes waiting. No reminders.", icon: "offline" },
  failed: {
    message: "Change not sent.",
    tone: "ink",
    icon: "no",
    actions: [
      { id: "retry", label: "Retry", icon: "go" },
      { id: "discard", label: "Discard" },
    ],
  },
  waiting: { message: "1 reminder waiting.", icon: "note", actions: [{ id: "open", label: "Open", icon: "go" }] },
};

export const nav: NavItem[] = [
  { id: "sheet", label: "Sheet", href: "#sheet", icon: "sheet" },
  { id: "party", label: "Party", href: "#party", icon: "people" },
  { id: "rules", label: "Rules", href: "#rules", icon: "book" },
  { id: "journal", label: "Journal", href: "#journal", icon: "log" },
];
