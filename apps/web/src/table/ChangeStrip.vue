<script setup lang="ts">
import { computed } from "vue";
import StatusStrip from "../components/StatusStrip.vue";
import type { IconName } from "../components/icons";
import type { StripAction, StripTone } from "../components/types";
import { useSession } from "./session";

const store = useSession();

const UNDO: StripAction = { id: "undo", label: "Undo", icon: "undo" };

/** One line: a failed send first, then the connection, then what was just done. */
const line = computed((): { message: string; tone: StripTone; icon?: IconName; actions: StripAction[] } => {
  const failed = store.failed[0];
  if (failed) {
    const more = store.failed.length > 1 ? ` ${store.failed.length - 1} more.` : "";
    return {
      message: `${failed.short} not sent.${more}`,
      tone: "ink",
      icon: "no",
      actions: [
        { id: "retry", label: "Retry" },
        { id: "discard", label: "Discard" },
      ],
    };
  }
  if (store.status === "offline") {
    const count = store.waiting;
    const waiting = count ? ` ${count} ${count === 1 ? "change" : "changes"} waiting.` : "";
    return { message: `Offline.${waiting}`, tone: "plain", icon: "offline", actions: [] };
  }
  if (store.unread) {
    const actions: StripAction[] = [{ id: "read", label: "Read" }];
    return { message: "Something was revealed to you.", tone: "ink", icon: "note", actions };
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
