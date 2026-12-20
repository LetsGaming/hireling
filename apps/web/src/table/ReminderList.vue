<script setup lang="ts">
import { useRouter } from "vue-router";
import ReminderSlip from "../components/ReminderSlip.vue";
import SidePanel from "./SidePanel.vue";
import { answer, slipFor } from "./reminders";
import { useSession } from "./session";

/** Every open reminder, the quiet and put-off ones too. */
const store = useSession();
const router = useRouter();

function read(rule: string | undefined) {
  store.remind(false);
  if (rule) void router.push(rule);
}
</script>

<template>
  <SidePanel
    class="reminder-panel"
    title="Reminders"
    close-label="Close"
    @close="store.remind(false)"
  >
    <p
      v-if="!store.view?.reminders.length"
      class="sub"
    >
      Nothing is waiting.
    </p>
    <ul
      v-else
      class="reminders"
    >
      <li
        v-for="reminder in store.view.reminders"
        :key="reminder.id"
      >
        <ReminderSlip
          v-bind="slipFor(reminder, store.view, store.definition, store.online)"
          later-label=""
          @answer="(id) => answer(store, reminder, id)"
          @read="read(slipFor(reminder, store.view, store.definition, store.online).rule)"
        />
      </li>
    </ul>
  </SidePanel>
</template>

<style>
.reminders {
  display: grid;
  gap: var(--space-3);
}
.reminders .slip {
  box-shadow: none;
  animation: none;
}
</style>
