<script setup lang="ts">
import { useTemplateRef } from "vue";

const query = defineModel<string>({ required: true });
const input = useTemplateRef<HTMLInputElement>("input");
defineExpose({ focus: () => input.value?.focus() });
</script>

<template>
  <form
    class="searchbox"
    role="search"
    @submit.prevent="input?.blur()"
  >
    <label class="field">
      Search rules
      <input
        id="rule-search"
        ref="input"
        v-model="query"
        type="search"
        maxlength="100"
        enterkeyhint="search"
        autocomplete="off"
        placeholder="A word or two"
      >
    </label>
  </form>
</template>

<style>
.searchbox {
  padding-top: var(--space-3);
}
.searchbox input {
  font-size: 1.1875rem;
}
</style>
