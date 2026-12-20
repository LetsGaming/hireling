import type { PublicDefinition, ReminderView, SessionView } from "@hireling/shared";
import type { SlipAnswer } from "../components/types";
import { entryOf, rulePath } from "./rules";
import type { SessionStore } from "./store";

export interface Slip {
  title: string;
  emphasis: string | undefined;
  text: string;
  answers: SlipAnswer[];
  rule: string | undefined;
}

const poolLabel = (definition: PublicDefinition | null, id: string): string =>
  definition?.pools.find((p) => p.id === id)?.label ?? id;

/** What one reminder says and offers. An offer that cannot be paid can only be dismissed. */
export function slipFor(
  reminder: ReminderView,
  view: SessionView,
  definition: PublicDefinition | null,
  online: boolean,
): Slip {
  const me = view.characters.find((c) => c.mine);
  const cost = reminder.cost;
  const pool = cost ? poolLabel(definition, cost.pool) : "";
  const short = cost ? (me?.pools[cost.pool]?.value ?? 0) < cost.amount : false;
  const spend = cost ? `Spend ${cost.amount} ${pool}` : "";

  const distance = reminder.range ? `${reminder.range.distance} ${reminder.range.unit}` : "";
  const named = distance !== "" && reminder.text.toLowerCase().includes(distance.toLowerCase());
  const notes = [
    reminder.text,
    reminder.range ? (named ? "In range?" : `Within ${distance}?`) : "",
    cost && !short ? `Costs ${cost.amount} ${pool}.` : "",
    short ? `Not enough ${pool} left.` : "",
    online ? "" : "Answering needs a connection.",
  ].filter(Boolean);

  const no: SlipAnswer = { id: "no", label: reminder.range && !short ? "Not in range" : "Dismiss" };
  let answers: SlipAnswer[] = [no];
  if (!short && reminder.range) {
    answers = [{ id: "yes", label: cost ? `In range: spend ${cost.amount} ${pool}` : "In range" }, no];
  } else if (!short && reminder.type === "cta") {
    answers = [{ id: "yes", label: cost ? spend : "Do it" }, no];
  }

  const entry = entryOf(definition?.abilities, reminder.ability);
  return {
    rule: entry === undefined ? undefined : rulePath(entry),
    title: reminder.ability,
    emphasis: reminder.actor && reminder.actor !== me?.name ? `${reminder.actor}.` : undefined,
    text: notes.join(" "),
    answers: online ? answers : [],
  };
}

export function answer(store: SessionStore, reminder: ReminderView, id: string): void {
  const yes = id === "yes";
  const cost = reminder.cost;
  let done = `${reminder.ability} ${yes ? "done" : "dismissed"}`;
  if (yes && cost) done = `${reminder.ability}: ${cost.amount} ${poolLabel(store.definition, cost.pool)} spent`;
  store.send({ type: "reminder.answer", reminder: reminder.id, yes }, { done, short: reminder.ability });
}
