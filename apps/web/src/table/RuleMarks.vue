<script setup lang="ts">
import { computed } from "vue";
import AppIcon from "../components/AppIcon.vue";
import type { RuleHit } from "./rules";

/** What the group did to an entry, in words beside an icon. */
const { entry } = defineProps<{ entry: RuleHit }>();

const marks = computed(() => [
  ...(entry.off ? [{ icon: "ban" as const, word: "Turned off by the group" }] : []),
  ...(entry.unavailable ? [{ icon: "warn" as const, word: "Needs a rule that is turned off" }] : []),
  ...(entry.source
    ? [{ icon: "book" as const, word: `From ${entry.source.name}, page ${entry.source.page}` }]
    : []),
  ...(entry.changed ? [{ icon: "note" as const, word: "Edited for this table" }] : []),
  ...(entry.added ? [{ icon: "plus" as const, word: "Added at this table" }] : []),
]);
</script>

<template>
  <span
    v-if="marks.length"
    class="rule-marks"
  >
    <span
      v-for="mark in marks"
      :key="mark.word"
      class="tag tone-ink"
    ><AppIcon
      :name="mark.icon"
      :size="16"
    />{{ mark.word }}</span>
  </span>
</template>

<style>
.rule-marks {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
}
</style>
