<script setup lang="ts">
import { RouterLink } from "vue-router";
import { rulePath } from "./rules";
import type { Score } from "./sheetParts";

/** Every skill with what is rolled for it, read down each column as on a paper sheet. */
const { scores } = defineProps<{ scores: Score[] }>();
</script>

<template>
  <section
    v-if="scores.length"
    class="sheet-skills panel"
    aria-labelledby="sheet-skills"
  >
    <h2 id="sheet-skills">
      Skills
    </h2>
    <ul>
      <li
        v-for="score in scores"
        :key="score.id"
      >
        <component
          :is="score.rule ? RouterLink : 'div'"
          class="skill"
          v-bind="score.rule ? { to: rulePath(score.rule) } : {}"
        >
          <span>{{ score.label }}</span>
          <b class="numeral">{{ score.value }}</b>
        </component>
      </li>
    </ul>
  </section>
</template>

<style>
.sheet-skills ul {
  columns: 11rem;
  column-gap: var(--space-4);
}
.sheet-skills li {
  break-inside: avoid;
  border-bottom: 1px solid var(--rule);
}
.skill {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-height: 2.75rem;
  color: var(--ink);
  text-decoration: none;
  overflow-wrap: anywhere;
}
.skill b {
  font-size: 1.25rem;
}
</style>
