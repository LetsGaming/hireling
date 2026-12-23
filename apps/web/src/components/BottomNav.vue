<script setup lang="ts">
import AppIcon from "./AppIcon.vue";
import type { NavItem } from "./types";

const { items, current, label = "Sections", rail = false, brand = undefined, more = [] } = defineProps<{
  items: NavItem[];
  current: string;
  label?: string;
  /** Drawn as a rail at the side: then it also carries the brand and the further links. */
  rail?: boolean;
  brand?: string | undefined;
  more?: NavItem[];
}>();
const emit = defineEmits<{ select: [id: string, event: MouseEvent] }>();
</script>

<template>
  <nav
    class="bottom-nav"
    :aria-label="label"
  >
    <span
      v-if="rail && brand"
      class="nav-brand"
    >{{ brand }}</span>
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
    <template v-if="rail">
      <a
        v-for="(item, at) in more"
        :key="item.id"
        :href="item.href"
        :class="{ 'nav-more': at === 0 }"
        @click="emit('select', item.id, $event)"
      >
        <AppIcon
          :name="item.icon"
          :size="22"
        /><span>{{ item.label }}</span>
      </a>
    </template>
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
/* Enlarged text: four labels do not fit side by side, so they take two rows and grow with the rest. */
@media (width < 20em) {
  .bottom-nav {
    flex-wrap: wrap;
  }
  .bottom-nav a {
    flex-basis: 40%;
  }
}
.bottom-nav a[aria-current="page"] {
  color: var(--ink);
  border-top-color: var(--ink);
  font-weight: 700;
}
/* In the rail of a laptop: one below the other, the mark of the current one at its left. */
@media (min-width: 68em) and (min-height: 40em) {
  .bottom-nav {
    flex-direction: column;
    height: 100%;
    padding: var(--space-6) 0 var(--space-4);
    border-top: 0;
    border-right: 1px solid var(--rule);
  }
  .bottom-nav a {
    flex: none;
    flex-direction: row;
    justify-content: flex-start;
    gap: var(--space-3);
    min-height: 3rem;
    padding: 0 var(--space-4);
    border-top: 0;
    border-left: 3px solid transparent;
  }
  .bottom-nav a[aria-current="page"] {
    border-left-color: var(--ink);
  }
  .nav-brand {
    padding: 0 var(--space-4) var(--space-4);
    font: 700 1.25rem/1.5rem var(--font-serif);
  }
  /* The further links stand at the foot of the rail. */
  .bottom-nav a.nav-more {
    margin-top: auto;
  }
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
