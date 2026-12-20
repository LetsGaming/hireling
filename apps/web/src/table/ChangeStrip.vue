<script setup lang="ts">
import { computed } from "vue";
import StatusStrip from "../components/StatusStrip.vue";
import type { IconName } from "../components/icons";
import type { StripAction, StripTone } from "../components/types";
import { useSession } from "./session";

const store = useSession();

const UNDO: StripAction = { id: "undo", label: "Undo", icon: "undo" };
/** Kept to a few words: a longer line would make the dock grow and move what is above it. */
const CAUSES: Record<string, string> = {
  "not-found": "it is gone, discard it",
  "not-allowed": "not allowed, discard it",
  invalid: "rejected, reload and try again",
  "out-of-bounds": "at its limit",
  unconfirmed: "no connection, retry",
};
/** A player is mostly refused what became the GM's to do, so that says where to turn. */
const cause = (reason: string) =>
  reason === "not-allowed" && store.view?.me.kind === "player"
    ? "only the GM can do that"
    : (CAUSES[reason] ?? "server error, retry");

/** One line: a failed send first, then the connection, then what was just done. */
const line = computed((): { message: string; tone: StripTone; icon?: IconName; actions: StripAction[] } => {
  const failed = store.failed[0];
  if (failed) {
    const more = store.failed.length > 1 ? ` ${store.failed.length - 1} more.` : "";
    const discard = { id: "discard", label: "Discard" };
    const unpaid = failed.command.type === "reminder.answer" && failed.reason === "out-of-bounds";
    return {
      message: `${failed.short} not sent: ${unpaid ? "not enough left" : cause(failed.reason)}.${more}`,
      tone: "ink",
      icon: "no",
      actions: store.retryable(failed) ? [{ id: "retry", label: "Retry" }, discard] : [discard],
    };
  }
  const reminders = store.view?.reminders.length ?? 0;
  const open: StripAction[] = reminders ? [{ id: "open", label: "Open" }] : [];
  if (store.status === "offline") {
    const count = store.waiting;
    const waiting = count ? ` ${count} ${count === 1 ? "change" : "changes"} waiting.` : "";
    const silent = store.view?.abilityRules.some((rule) => rule.setting !== "off") ? " No reminders until you are back." : "";
    return {
      message: `Offline.${waiting}${silent}`,
      tone: "plain",
      icon: "offline",
      actions: count ? [...open, UNDO] : open,
    };
  }
  if (reminders) {
    const message = `${reminders} ${reminders === 1 ? "reminder" : "reminders"} waiting.`;
    return { message, tone: "ink", icon: "note", actions: store.last ? [...open, UNDO] : open };
  }
  if (store.unread) {
    const read: StripAction = { id: "read", label: "Read" };
    return { message: "Revealed to you.", tone: "ink", icon: "note", actions: store.last ? [read, UNDO] : [read] };
  }
  // Whatever the line says, what was just done here can still be taken back.
  const undo = store.last ? [UNDO] : [];
  if (store.notice) return { message: store.notice, tone: "ok", icon: "ok", actions: undo };
  if (store.heard) return { message: store.heard, tone: "plain", icon: "note", actions: undo };
  if (store.last) return { message: store.last.label, tone: "ok", icon: "ok", actions: [UNDO] };
  return { message: "", tone: "plain", actions: [] };
});

function act(id: string) {
  const failed = store.failed[0];
  if (id === "undo") store.undo();
  else if (id === "read") store.read(true);
  else if (id === "open") store.remind(true);
  else if (failed && id === "retry") store.retry(failed.id);
  else if (failed) store.discard(failed.id);
}
</script>

<template>
  <p
    class="sr"
    role="status"
  >
    {{ store.told }}
  </p>
  <StatusStrip
    v-bind="line"
    @action="act"
  />
</template>
