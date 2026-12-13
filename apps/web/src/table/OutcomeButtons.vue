<script setup lang="ts">
import type { TestView } from "@hireling/shared";
import { computed } from "vue";
import AppIcon from "../components/AppIcon.vue";
import { useSession } from "./session";
import { outcomesFor, record } from "./tests";

const { test, who } = defineProps<{ test: TestView; who: string }>();
const store = useSession();
const outcomes = computed(() => outcomesFor(store.definition, test.test));
</script>

<template>
  <div
    class="outcomes"
    role="group"
    :aria-label="`Result for ${who}`"
  >
    <button
      v-for="outcome in outcomes"
      :key="outcome.id"
      type="button"
      class="btn line"
      :disabled="!store.online"
      @click="record(store, test, outcome.id)"
    >
      <AppIcon
        :name="outcome.icon"
        :size="18"
      />{{ outcome.label }}
    </button>
  </div>
</template>

<style>
.outcomes {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.outcomes .btn {
  flex: 1 1 6rem;
  padding-inline: var(--space-2);
}
</style>
