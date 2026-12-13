<script setup lang="ts">
import AppIcon from "./AppIcon.vue";
import type { NavItem } from "./types";

const { items, current, label = "Sections" } = defineProps<{ items: NavItem[]; current: string; label?: string }>();
const emit = defineEmits<{ select: [id: string, event: MouseEvent] }>();
</script>

<template>
  <nav
    class="bottom-nav"
    :aria-label="label"
  >
    <a
      v-for="item in items"
      :key="item.id"
      :href="item.href"
      :aria-current="item.id === current ? 'page' : undefined"
      @click="emit('select', item.id, $event)"
    >
      <AppIcon
        :name="item.icon"
        :size="22"
      /><span>{{ item.label }}</span>
    </a>
  </nav>
</template>

<style>
.bottom-nav {
  display: flex;
  background: var(--paper-raised);
  border-top: 1px solid var(--rule);
  padding-bottom: env(safe-area-inset-bottom);
}
.bottom-nav a {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-width: 0;
  min-height: 3.5rem;
  overflow-wrap: anywhere;
  font-size: 1rem;
  line-height: 1.2;
  text-decoration: none;
  color: var(--soot);
  border-top: 3px solid transparent;
}
/* Keeps four labels side by side on narrow screens with enlarged text. */
.bottom-nav span {
  font-size: min(1rem, max(16px, 4.6vw));
}
.bottom-nav a[aria-current="page"] {
  color: var(--ink);
  border-top-color: var(--ink);
  font-weight: 700;
}
@media (forced-colors: active) {
  .bottom-nav a {
    border-color: Canvas;
  }
  .bottom-nav a[aria-current="page"] {
    border-color: Highlight;
  }
}
</style>
