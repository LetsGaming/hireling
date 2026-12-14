<script setup lang="ts">
import { RouterLink } from "vue-router";
import AppIcon from "../components/AppIcon.vue";
import { rulePath } from "./rules";

const { items } = defineProps<{ items: { id: string; title: string; hint?: string }[] }>();
</script>

<template>
  <ul class="rule-rows">
    <li
      v-for="item in items"
      :key="item.id"
    >
      <RouterLink :to="rulePath(item.id)">
        <span class="rule-title">{{ item.title }}</span>
        <span class="rule-hint">{{ item.hint }}<AppIcon
          name="go"
          :size="16"
        /></span>
      </RouterLink>
    </li>
  </ul>
</template>

<style>
.rule-rows > li {
  border-bottom: 1px solid var(--rule);
}
.rule-rows a {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2) var(--space-3);
  min-height: 3.25rem;
  padding: var(--space-2) 0;
  color: var(--ink);
  font-size: 1.1875rem;
  text-decoration: none;
  overflow-wrap: anywhere;
}
.rule-title {
  flex: 1 1 10rem;
  min-width: 0;
}
.rule-hint {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  color: var(--soot);
  font-size: 1rem;
}
</style>
