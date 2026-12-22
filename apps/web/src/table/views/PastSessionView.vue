<script setup lang="ts">
import { computed } from "vue";
import { RouterLink, useRoute } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import { dayOf, useJournal } from "../journal";
import TableScreen from "../TableScreen.vue";
import RecordTimeline from "../RecordTimeline.vue";
import { useSession } from "../session";

const store = useSession();
const route = useRoute();
const number = computed(() => Number(route.params["number"]));
const { lines, problem, read, load } = useJournal();
const shown = computed(() => lines.value.filter((line) => line.session === number.value));
const date = computed(() => {
  const at = shown.value.find((line) => line.at)?.at;
  // Whoever may still take something back is not told that nothing can be changed.
  const fixed = shown.value.every((line) => line.undo === undefined);
  if (!at) return "Read only";
  return fixed ? `${dayOf(at)}, read only` : dayOf(at);
});
</script>

<template>
  <TableScreen
    panel
    :title="`Session ${number}`"
    :subtitle="date"
    current="journal"
    :anchor-bottom="false"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        to="/journal"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">Back</span>
      </RouterLink>
    </template>

    <p
      v-if="!store.online"
      class="table-notice sub"
    >
      The journal needs a connection.
    </p>
    <div
      v-else-if="problem"
      class="table-notice"
    >
      <p role="alert">
        {{ problem }}
      </p>
      <button
        type="button"
        class="btn line"
        @click="load"
      >
        Try again
      </button>
    </div>
    <p
      v-else-if="!read"
      class="table-notice sub"
      role="status"
    >
      Loading the journal.
    </p>
    <p
      v-else-if="!shown.length"
      class="table-notice sub"
    >
      Nothing is recorded for this session.
    </p>
    <RecordTimeline :lines="shown" />

    <template #action>
      <RouterLink
        class="btn line"
        to="/journal"
      >
        Back to today
      </RouterLink>
    </template>
  </TableScreen>
</template>
