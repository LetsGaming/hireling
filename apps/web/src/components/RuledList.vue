<script setup lang="ts">
import AppIcon from "./AppIcon.vue";
import type { RuledItem } from "./types";

const { items, offLabel = "Turned off by the group" } = defineProps<{ items: RuledItem[]; offLabel?: string }>();
const emit = defineEmits<{ select: [id: string, event: MouseEvent] }>();

const linked = (item: RuledItem) => !item.off && item.href !== undefined;
</script>

<template>
  <ul class="ruled">
    <li
      v-for="item in items"
      :key="item.id"
      :class="{ off: item.off }"
    >
      <component
        :is="linked(item) ? 'a' : 'p'"
        class="ruled-row"
        :href="linked(item) ? item.href : undefined"
        @click="linked(item) && emit('select', item.id, $event)"
      >
        <span class="ruled-main">
          <AppIcon
            v-if="item.icon"
            :name="item.icon"
            :size="18"
          />
          <s v-if="item.off">{{ item.label }}</s>
          <template v-else>{{ item.label }}</template>
        </span>
        <span class="ruled-hint">
          <template v-if="item.off"><AppIcon
            name="ban"
            :size="14"
          />{{ offLabel }}</template>
          <template v-else>{{ item.hint }}<AppIcon
            v-if="item.href"
            name="go"
            :size="16"
          /></template>
        </span>
      </component>
    </li>
  </ul>
</template>

<style>
.ruled > li {
  border-bottom: 1px solid var(--rule);
}
.ruled-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  min-height: 3.75rem;
  padding: var(--space-2) 0;
  overflow-wrap: anywhere;
  text-decoration: none;
  color: var(--ink);
}
.ruled-main {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  font-size: 1.1875rem;
  font-weight: 700;
}
.ruled-hint {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--soot);
  text-align: right;
}
.ruled .off .ruled-row {
  color: var(--soot);
}
</style>
