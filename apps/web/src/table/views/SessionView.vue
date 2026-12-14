<script setup lang="ts">
import { computed } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import { homeOf } from "../running";
import SessionChoices from "../SessionChoices.vue";
import TableScreen from "../TableScreen.vue";
import { useSession } from "../session";

const store = useSession();
const home = computed(() => homeOf(store.view));
const session = computed(() => store.view?.session);
const subtitle = computed(() =>
  session.value ? { open: "Running", paused: "Paused", ended: "Ended" }[session.value.status] : undefined,
);
</script>

<template>
  <TableScreen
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
      <RouterLink
        class="btn line"
        :to="home"
      >
        {{ session?.status === "open" ? "Keep playing" : "Back" }}
      </RouterLink>
    </template>
  </TableScreen>
</template>
