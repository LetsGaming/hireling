<script setup lang="ts">
/** The notice a game's licence asks to be shown wherever its content is. Plain text only. */
defineProps<{ text: string | undefined }>();
</script>

<template>
  <p
    v-if="text"
    class="attribution"
  >
    {{ text }}
  </p>
</template>

<style>
.attribution {
  color: var(--soot);
  font-size: 0.8125rem;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
</style>
