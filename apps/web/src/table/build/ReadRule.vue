<script setup lang="ts">
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import { rulePath } from "../rules";

const { entry = undefined, label } = defineProps<{ entry?: string | undefined; label: string }>();
</script>

<template>
  <RouterLink
    v-if="entry"
    class="read-rule"
    :to="rulePath(entry)"
  >
    <AppIcon
      name="book"
      :size="22"
    /><span class="sr">{{ `Read about ${label}` }}</span>
  </RouterLink>
</template>

<style>
.read-rule {
  display: grid;
  flex: none;
  place-items: center;
  min-width: 3rem;
  min-height: 3rem;
  color: var(--ink);
}
</style>
