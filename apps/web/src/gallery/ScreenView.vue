<script setup lang="ts">
import { computed, ref } from "vue";
import AppIcon from "../components/AppIcon.vue";
import AppScreen from "../components/AppScreen.vue";
import BottomNav from "../components/BottomNav.vue";
import PoolList from "../components/PoolList.vue";
import ReminderSlip from "../components/ReminderSlip.vue";
import ScreenDock from "../components/ScreenDock.vue";
import StatusStrip from "../components/StatusStrip.vue";
import { pools as initial, reminder, sheet } from "./data";
import { nav, strips } from "./states";

const query = new URLSearchParams(location.search);
const strip = ref((query.get("strip") ?? "waiting") as keyof typeof strips);
const open = ref(query.has("overlay"));
const pools = ref(initial.map((pool) => ({ ...pool })));
const announcement = computed(() => (open.value ? `Reminder: ${reminder.title}` : ""));

function change(id: string, next: (current: number) => number) {
  for (const pool of pools.value) {
    pool.changed = pool.id === id;
    if (pool.id === id) pool.value = next(pool.value);
  }
  strip.value = "changed";
}

function act(action: string) {
  if (action === "open") open.value = true;
  else strip.value = "none";
}
</script>

<template>
  <AppScreen
    :title="sheet.title"
    :subtitle="sheet.subtitle"
    :announcement="announcement"
    anchor-bottom
  >
    <template #status>
      <span class="tag tone-ok"><AppIcon
        name="ok"
        :size="16"
      />Synced</span>
    </template>
    <PoolList
      :pools="pools"
      @step="(id, delta) => change(id, (value) => value + delta)"
      @set="(id, box) => box !== undefined && change(id, () => box)"
    />
    <template #dock>
      <ScreenDock>
        <template #status>
          <StatusStrip
            v-bind="strips[strip]"
            @action="act"
          />
        </template>
        <button
          type="button"
          class="btn primary"
        >
          Declare a test
        </button>
      </ScreenDock>
    </template>
    <template
      v-if="open"
      #overlay
    >
      <ReminderSlip
        v-bind="reminder"
        @answer="open = false"
        @later="open = false"
      />
    </template>
    <template #nav>
      <BottomNav
        :items="nav"
        current="sheet"
      />
    </template>
  </AppScreen>
</template>
