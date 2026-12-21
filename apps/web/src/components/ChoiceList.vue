<script setup lang="ts">
import AppIcon from "./AppIcon.vue";
import type { Choice } from "./types";

defineProps<{ choices: Choice[] }>();
const emit = defineEmits<{ choose: [id: string] }>();
</script>

<template>
  <ul class="choices">
    <li
      v-for="choice in choices"
      :key="choice.id"
    >
      <button
        type="button"
        class="choice"
        :class="{ primary: choice.primary }"
        :disabled="choice.disabled"
        @click="emit('choose', choice.id)"
      >
        <span class="choice-main">
          {{ choice.label }}
          <span
            v-if="choice.hint"
            class="choice-hint"
          ><span :class="{ condition: choice.condition }">{{ choice.hint }}</span></span>
        </span>
        <AppIcon
          name="go"
          :size="18"
        />
      </button>
    </li>
  </ul>
</template>

<style>
.choices {
  display: grid;
  border-top: 1px solid var(--rule);
}
.choice {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  min-height: 4rem;
  padding: var(--space-2) var(--space-2);
  text-align: left;
  background: none;
  border: 0;
  border-left: 4px solid transparent;
  border-bottom: 1px solid var(--rule);
}
.choice:hover:not(:disabled) {
  background: color-mix(in srgb, var(--ink) 7%, transparent);
}
.choice.primary {
  border-left-color: var(--lantern);
}
.choice.primary:enabled .choice-main {
  color: var(--lantern-ink);
}
.choice.primary:disabled {
  border-left-color: var(--rule-strong);
}
.choice-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow-wrap: anywhere;
  font-weight: 700;
  font-size: 1.1875rem;
  line-height: 1.3;
}
.choice-hint {
  font-weight: 400;
  font-size: 1rem;
  color: var(--soot);
}
/* The bar is the only mark of the row to take, and forced colours would paint every row's alike. */
@media (forced-colors: active) {
  .choice {
    border-left-color: Canvas;
  }
  .choice.primary,
  .choice.primary:disabled {
    border-left-color: Highlight;
  }
}
</style>
