<script setup lang="ts">
import { computed } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import { dayOf } from "../journal";
import { homeOf, mayRun, sessionSince } from "../running";
import StartNext from "../StartNext.vue";
import SessionChoices from "../SessionChoices.vue";
import TableScreen from "../TableScreen.vue";
import { useSession } from "../session";

const store = useSession();
const home = computed(() => homeOf(store.view));
const session = computed(() => store.view?.session);
const next = computed(() => Boolean(store.view && mayRun(store.view) && store.view.session.status === "ended"));
const subtitle = computed(() => {
  if (!session.value) return undefined;
  const { status, lastPlayed } = session.value;
  const word = { open: "Running", paused: "Paused", ended: "Ended" }[status];
  if (status === "open") return lastPlayed ? `${word}, last played ${dayOf(lastPlayed)}` : word;
  const since = sessionSince(session.value);
  if (!since) return word;
  return status === "paused" ? `${word} ${since}` : `${since.charAt(0).toUpperCase()}${since.slice(1)}`;
});
</script>

<template>
  <TableScreen
    panel
    :title="session ? `Session ${session.number}` : 'Session'"
    :subtitle="subtitle"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        :to="home"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">Back</span>
      </RouterLink>
    </template>

    <SessionChoices />

    <template #action>
      <StartNext v-if="next" />
      <RouterLink
        v-else
        class="btn line"
        :to="home"
      >
        {{ session?.status === "open" ? "Keep playing" : "Back" }}
      </RouterLink>
    </template>
  </TableScreen>
</template>
