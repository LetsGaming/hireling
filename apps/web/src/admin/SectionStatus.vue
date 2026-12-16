<script setup lang="ts">
import { computed } from "vue";
import AppIcon from "../components/AppIcon.vue";
import type { ReviewStatus } from "./entries";

const { counts } = defineProps<{ counts: Record<ReviewStatus, number> }>();
const state = computed(() => {
  if (counts.pending) return { icon: "clock" as const, words: `${counts.pending} pending` };
  if (counts.skipped) return { icon: "skip" as const, words: `${counts.skipped} left out` };
  return { icon: "ok" as const, words: "All accepted" };
});
</script>

<template>
  <span class="tag section-status"><AppIcon
    :name="state.icon"
    :size="16"
  />{{ state.words }}</span>
</template>
