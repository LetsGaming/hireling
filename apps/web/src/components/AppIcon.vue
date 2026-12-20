<script setup lang="ts">
import { ICONS, type IconName } from "./icons";

const { name, size = 20, label = undefined } = defineProps<{
  name: IconName;
  size?: number;
  /** Give a label only when no visible or hidden text names the meaning. */
  label?: string | undefined;
}>();
</script>

<!-- eslint-disable vue/no-v-html -- the markup is a constant of this module -->
<template>
  <svg
    class="icon"
    :data-icon="name"
    :style="{ width: `${(size / 17).toFixed(2)}rem`, height: `${(size / 17).toFixed(2)}rem` }"
    viewBox="0 0 24 24"
    :role="label ? 'img' : undefined"
    :aria-label="label"
    :aria-hidden="label ? undefined : 'true'"
    v-html="ICONS[name]"
  />
</template>

<style>
.icon {
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  flex: none;
}
</style>
