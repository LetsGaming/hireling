<script setup lang="ts">
import PoolRow from "./PoolRow.vue";
import type { PoolListItem } from "./types";

defineProps<{ pools: PoolListItem[] }>();
const emit = defineEmits<{ step: [id: string, delta: -1 | 1]; set: [id: string, box: number | undefined] }>();
</script>

<template>
  <ul class="pools">
    <PoolRow
      v-for="{ id, ...pool } in pools"
      :key="id"
      v-bind="pool"
      @step="(delta) => emit('step', id, delta)"
      @set="(box) => emit('set', id, box)"
    />
  </ul>
</template>
