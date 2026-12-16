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
          >{{ choice.hint }}</span>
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
  gap: var(--space-2);
}
.choice {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  min-height: 4rem;
  padding: var(--space-2) 14px;
  text-align: left;
  background: var(--paper-raised);
  border: 2px solid var(--rule-strong);
  border-radius: var(--radius-control);
}
.choice:hover:not(:disabled) {
  border-color: var(--lantern-ink);
}
.choice.primary:disabled {
  border-color: var(--rule-strong);
}
.choice.primary {
  border-width: 4px;
  border-color: var(--lantern);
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
</style>
