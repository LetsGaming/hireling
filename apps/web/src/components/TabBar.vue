<script setup lang="ts">
import { useTemplateRef } from "vue";

/** The tabs of one screen. Each panel is `panel-<id>`, labelled by `tab-<id>`; only the selected one is shown. */
const { tabs, label } = defineProps<{
  tabs: readonly {
    id: string;
    label: string;
    key?: string | undefined;
    /** How many things wait behind the tab, and what they are. */
    waiting?: { count: number; what: string } | undefined;
  }[];
  label: string;
}>();
const selected = defineModel<string>({ required: true });
const list = useTemplateRef<HTMLElement>("list");

const STEPS: Record<string, (at: number, count: number) => number> = {
  ArrowRight: (at, count) => (at + 1) % count,
  ArrowLeft: (at, count) => (at + count - 1) % count,
  Home: () => 0,
  End: (_at, count) => count - 1,
};

function move(event: KeyboardEvent, at: number) {
  const next = STEPS[event.key]?.(at, tabs.length);
  const tab = next === undefined ? undefined : tabs[next];
  if (!tab) return;
  event.preventDefault();
  selected.value = tab.id;
  list.value?.querySelector<HTMLElement>(`#tab-${tab.id}`)?.focus();
}
</script>

<template>
  <div
    ref="list"
    class="tabs"
    role="tablist"
    :aria-label="label"
  >
    <button
      v-for="(tab, at) in tabs"
      :id="`tab-${tab.id}`"
      :key="tab.id"
      type="button"
      role="tab"
      :aria-selected="tab.id === selected"
      :aria-controls="`panel-${tab.id}`"
      :tabindex="tab.id === selected ? 0 : -1"
      :title="tab.key ? `${tab.label} (${tab.key})` : undefined"
      :aria-keyshortcuts="tab.key"
      :data-shortcut="tab.key"
      @click="selected = tab.id"
      @keydown="move($event, at)"
    >
      {{ tab.label }}
      <template v-if="tab.waiting?.count">
        <span
          class="tab-count"
          aria-hidden="true"
        >{{ tab.waiting.count }}</span>
        <span class="sr">, {{ tab.waiting.count }} {{ tab.waiting.what }}</span>
      </template>
    </button>
  </div>
</template>

<style>
.tabs {
  display: flex;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--rule);
}
.tabs [role="tab"] {
  flex: 1 1 auto;
  min-width: 3rem;
  min-height: 3rem;
  padding: 0 var(--space-3);
  overflow-wrap: anywhere;
  color: var(--soot);
  background: none;
  border: 0;
  border-top: 3px solid transparent;
}
.tab-count {
  display: inline-block;
  min-width: 1.5em;
  margin-left: var(--space-1);
  padding-inline: 0.25em;
  font-weight: 700;
  border: 1px solid currentcolor;
  border-radius: 1em;
}
.tabs [role="tab"][data-shortcut]::after {
  margin-left: var(--space-2);
}
/* The same weight as the others: a tab that grew when chosen would move its neighbours. */
.tabs [role="tab"][aria-selected="true"] {
  color: var(--ink);
  border-top-color: var(--ink);
  background: var(--paper-raised);
}
@media (min-width: 40em) {
  .tabs [role="tab"] {
    flex: 0 0 9rem;
  }
}
/* Enlarged text: one tab to a row reads better than a broken line of them. */
@media (max-width: 16em) {
  .tabs [role="tab"] {
    flex-basis: 100%;
  }
}
@media (forced-colors: active) {
  .tabs [role="tab"] {
    border-top-color: Canvas;
  }
  .tabs [role="tab"][aria-selected="true"] {
    border-top-color: Highlight;
  }
}
</style>
