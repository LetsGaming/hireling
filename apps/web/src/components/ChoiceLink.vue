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
  border-left: 4px solid transparent;
  border-bottom: 1px solid var(--rule);
}
.choice-link:hover {
  background: color-mix(in srgb, var(--ink) 7%, transparent);
}
.choice-link.next {
  border-left-color: var(--lantern);
}
.choice-link.next .choice-link-main {
  color: var(--lantern-ink);
}
.choice-link-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  font-weight: 700;
  font-size: 1.1875rem;
  line-height: 1.3;
}
.choice-link-hint {
  font-weight: 400;
  font-size: 1rem;
  color: var(--soot);
}
/* The bar is the only mark of the row to take, and forced colours would paint every row's alike. */
@media (forced-colors: active) {
  .choice-link {
    border-left-color: Canvas;
  }
  .choice-link.next {
    border-left-color: Highlight;
  }
}
</style>
