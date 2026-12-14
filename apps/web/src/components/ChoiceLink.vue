<script setup lang="ts">
import { type RouteLocationRaw, RouterLink } from "vue-router";
import AppIcon from "./AppIcon.vue";

const { to, label, hint = undefined, next = false } = defineProps<{
  to: RouteLocationRaw;
  label: string;
  hint?: string | undefined;
  /** The one to take when in doubt. */
  next?: boolean;
}>();
</script>

<template>
  <RouterLink
    class="choice-link"
    :class="{ next }"
    :to="to"
  >
    <span class="choice-link-main">
      {{ label }}
      <span
        v-if="hint"
        class="choice-link-hint"
      >{{ hint }}</span>
    </span>
    <AppIcon
      name="go"
      :size="18"
    />
  </RouterLink>
</template>

<style>
.choice-link {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  min-height: 4rem;
  padding: var(--space-2) var(--space-3);
  color: var(--ink);
  text-decoration: none;
  overflow-wrap: anywhere;
  background: var(--paper-raised);
  border: 2px solid var(--rule-strong);
  border-radius: var(--radius-control);
}
.choice-link:hover {
  border-color: var(--lantern-ink);
}
.choice-link.next {
  border-width: 4px;
  border-color: var(--lantern);
}
.choice-link-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  font-weight: 700;
  font-size: 1.1875rem;
  line-height: 1.25;
}
.choice-link-hint {
  font-weight: 400;
  font-size: 1rem;
  color: var(--soot);
}
</style>
