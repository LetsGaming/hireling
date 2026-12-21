<script setup lang="ts">
import { RouterLink } from "vue-router";
import GmSeal from "../components/GmSeal.vue";
import RuleMarks from "./RuleMarks.vue";
import { type RuleHit, rulePath } from "./rules";

const { items, link = rulePath } = defineProps<{ items: RuleHit[]; link?: (id: string) => string }>();

const meta = (hit: RuleHit) => [hit.page === undefined ? "" : `Page ${hit.page}.`, hit.summary].filter(Boolean).join(" ");
</script>

<template>
  <ul
    class="hits"
    aria-label="Results"
  >
    <li
      v-for="hit in items"
      :key="hit.id"
    >
      <!-- The link is the title alone, stretched over the row, so that its name stays short. -->
      <div
        class="hit"
        :class="{ off: hit.off }"
      >
        <RouterLink
          class="hit-title"
          :to="link(hit.id)"
          :aria-describedby="`hit-${hit.id}`"
        >
          <s v-if="hit.off">{{ hit.title }}</s><template v-else>{{ hit.title }}</template>
        </RouterLink>
        <GmSeal v-if="hit.audience === 'gm'" />
        <RuleMarks :entry="hit" />
        <span
          :id="`hit-${hit.id}`"
          class="hit-text"
        >{{ meta(hit) }}</span>
      </div>
    </li>
  </ul>
</template>

<style>
.hits > li {
  border-bottom: 1px solid var(--rule);
}
.hits .hit {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-height: 3.75rem;
  padding: var(--space-2) 0;
  color: var(--ink);
  text-decoration: none;
  overflow-wrap: anywhere;
}
.hits .hit a {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  text-align: left;
  min-height: 3rem;
  color: inherit;
  text-decoration: none;
}
.hits .hit a::after {
  position: absolute;
  inset: 0;
  content: "";
}
.hits .hit.off {
  color: var(--soot);
}
.hit-title {
  font: 700 1.1875rem/1.3 var(--font-serif);
}
.hit-text {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  overflow: hidden;
  color: var(--soot);
  line-height: 1.35;
}
</style>
