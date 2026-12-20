<script setup lang="ts">
import AppIcon from "./AppIcon.vue";

const { label = "GM only" } = defineProps<{ label?: string }>();
</script>

<template>
  <span class="tag tone-gm gm-seal"><AppIcon
    name="gm"
    :size="16"
  />{{ label }}</span>
</template>
