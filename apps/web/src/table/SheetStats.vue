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
  grid-template-columns: repeat(auto-fit, minmax(6.25rem, 1fr));
  gap: var(--space-1);
}
/* A laptop has all of them in one line. */
@media (min-width: 68em) {
  .sheet-stats {
    grid-template-columns: repeat(auto-fit, minmax(4.75rem, 1fr));
  }
}
.sheet-stats.panel {
  padding: var(--space-1);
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
  font-size: 1.25rem;
  line-height: 1.25rem;
}
.stat span {
  color: var(--soot);
  font-size: 1rem;
  line-height: 1.2;
}
</style>
