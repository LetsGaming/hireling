<script setup lang="ts">
import AppIcon from "./AppIcon.vue";
import type { PoolMark, PoolRole } from "./types";

const { role, mark = undefined, size = 20, label = undefined } = defineProps<{
  role: PoolRole;
  mark?: PoolMark | undefined;
  size?: number;
  label?: string | undefined;
}>();
</script>

<template>
  <AppIcon
    :name="role === 'harm' && mark === 'cross' ? 'harm-cross' : role"
    :size="size"
    :label="label"
  />
</template>
