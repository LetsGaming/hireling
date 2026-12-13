<script setup lang="ts">
import type { TestView } from "@hireling/shared";
import AppIcon from "../components/AppIcon.vue";
import { useSession } from "./session";
import { OUTCOMES, record } from "./tests";

const { test, who } = defineProps<{ test: TestView; who: string }>();
const store = useSession();
</script>

<template>
  <div
    class="outcomes"
    role="group"
    :aria-label="`Result for ${who}`"
  >
    <button
      v-for="outcome in OUTCOMES"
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
