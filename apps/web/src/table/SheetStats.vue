<script setup lang="ts">
import { RouterLink } from "vue-router";
import { rulePath } from "./rules";
import type { Score } from "./sheetParts";

/** Attributes or values as a row of small boxes, the number over its name. */
const { scores, label } = defineProps<{ scores: Score[]; label: string }>();
</script>

<template>
  <ul
    v-if="scores.length"
    class="sheet-stats panel"
    :aria-label="label"
  >
    <li
      v-for="score in scores"
      :key="score.id"
    >
      <component
        :is="score.rule ? RouterLink : 'div'"
        class="stat"
        v-bind="score.rule ? { to: rulePath(score.rule) } : {}"
      >
        <b class="numeral">{{ score.value }}</b>
        <span>{{ score.label }}</span>
        <span v-if="score.note">{{ score.note }}</span>
      </component>
    </li>
  </ul>
</template>

<style>
.sheet-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(5.5rem, 9rem));
  justify-content: center;
  gap: var(--space-2);
}
.sheet-stats.panel {
  padding: var(--space-2);
}
.stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: var(--touch-min);
  height: 100%;
  padding: var(--space-1);
  text-align: center;
  text-decoration: none;
  color: var(--ink);
  border: 1px solid var(--rule);
  border-radius: var(--radius-control);
  overflow-wrap: anywhere;
}
.stat b {
  font-size: 1.375rem;
  line-height: 1.5rem;
}
.stat span {
  color: var(--soot);
  font-size: 1rem;
  line-height: 1.2;
}
</style>
