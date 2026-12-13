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
  "not-found": "it is gone",
  "not-allowed": "not allowed",
  invalid: "rejected",
  "out-of-bounds": "at its limit",
  unconfirmed: "no connection",
};

/** One line: a failed send first, then the connection, then what was just done. */
const line = computed((): { message: string; tone: StripTone; icon?: IconName; actions: StripAction[] } => {
  const failed = store.failed[0];
  if (failed) {
    const more = store.failed.length > 1 ? ` ${store.failed.length - 1} more.` : "";
    const discard = { id: "discard", label: "Discard" };
    return {
      message: `${failed.short} not sent: ${CAUSES[failed.reason] ?? "server error"}.${more}`,
      tone: "ink",
      icon: "no",
      actions: store.retryable(failed) ? [{ id: "retry", label: "Retry" }, discard] : [discard],
    };
  }
  if (store.status === "offline") {
    const count = store.waiting;
    const waiting = count ? ` ${count} ${count === 1 ? "change" : "changes"} waiting.` : "";
    return { message: `Offline.${waiting}`, tone: "plain", icon: "offline", actions: [] };
  }
  if (store.unread) {
    const read: StripAction = { id: "read", label: "Read" };
    return { message: "Revealed to you.", tone: "ink", icon: "note", actions: store.last ? [read, UNDO] : [read] };
  }
  if (store.notice) return { message: store.notice, tone: "ok", icon: "ok", actions: [] };
  if (store.last) return { message: store.last.label, tone: "ok", icon: "ok", actions: [UNDO] };
  return { message: "", tone: "plain", actions: [] };
});

function act(id: string) {
  const failed = store.failed[0];
  if (id === "undo") store.undo();
  else if (id === "read") store.read(true);
  else if (failed && id === "retry") store.retry(failed.id);
  else if (failed) store.discard(failed.id);
}
</script>

<template>
  <StatusStrip
    v-bind="line"
    @action="act"
  />
</template>
