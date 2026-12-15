<script setup lang="ts">
/** The notice a game's licence asks to be shown wherever its content is. Plain text only. */
defineProps<{ text: string | undefined; compact?: boolean }>();
</script>

<template>
  <details
    v-if="text && compact"
    class="attribution-fold"
  >
    <summary>Rule text licence</summary>
    <p class="attribution">
      {{ text }}
    </p>
  </details>
  <p
    v-else-if="text"
    class="attribution"
  >
    {{ text }}
  </p>
</template>

<style>
.attribution {
  color: var(--soot);
  font-size: 1rem;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.attribution-fold summary {
  display: flex;
  align-items: center;
  min-height: 3rem;
  color: var(--soot);
  cursor: pointer;
}
</style>
