<script setup lang="ts">
import AppIcon from "../components/AppIcon.vue";
</script>

<template>
  <div
    class="problem"
    role="alert"
    tabindex="-1"
  >
    <AppIcon name="no" />
    <div class="problem-body">
      <slot />
    </div>
  </div>
</template>

<style>
.problem {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-3);
  background: var(--paper-raised);
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-control);
}
.problem-body {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  min-width: 0;
}
</style>
