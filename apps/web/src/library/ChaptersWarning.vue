<script setup lang="ts">
import GmSeal from "../components/GmSeal.vue";
import { acceptWarning } from "./warning";

const { system } = defineProps<{ system: string }>();
</script>

<template>
  <div class="chapters">
    <GmSeal />
    <p>
      <slot>Game-master and setting chapters are hidden.</slot>
      They can spoil the story for players.
    </p>
    <button
      type="button"
      class="btn line"
      @click="acceptWarning(system)"
    >
      Show them
    </button>
  </div>
</template>

<style>
.chapters {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  padding-block: var(--space-3);
  border-bottom: 1px solid var(--rule);
}
</style>
