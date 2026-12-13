<script setup lang="ts">
import { ref } from "vue";

const AMOUNTS = [1, 2, 3, 4, 5];

defineProps<{ label: string }>();
const amount = defineModel<number>({ required: true });
const other = ref<number | string>("");

function pick(n: number) {
  amount.value = n;
  other.value = "";
}

function type(value: string) {
  other.value = value;
  const typed = Number(value);
  if (Number.isInteger(typed) && typed >= 1 && typed <= 999) amount.value = typed;
}

defineExpose({ pick });
</script>

<template>
  <div
    class="amounts"
    role="group"
    :aria-label="label"
  >
    <button
      v-for="n in AMOUNTS"
      :key="n"
      type="button"
      class="btn line num-btn"
      :aria-pressed="amount === n"
      :aria-keyshortcuts="String(n)"
      @click="pick(n)"
    >
      {{ n }}
    </button>
    <label class="other">
      <span class="sr">Other</span>
      <input
        placeholder="Other"
        :value="other"
        type="number"
        inputmode="numeric"
        min="1"
        max="999"
        @input="type(($event.target as HTMLInputElement).value)"
      >
    </label>
  </div>
</template>

<style>
.amounts {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-1);
}
.num-btn {
  flex: 1 1 2.75rem;
  max-width: 3.5rem;
  min-width: 2.75rem;
  padding: 0;
}
.num-btn[aria-pressed="true"] {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--paper);
}
.amounts .other {
  flex: 1 1 3.5rem;
  min-width: 3.5rem;
  max-width: 6rem;
}
.amounts .other input {
  min-height: 3.25rem;
  padding-inline: 0;
  font-size: 1rem;
  text-align: center;
  appearance: textfield;
}
@media (forced-colors: active) {
  .num-btn[aria-pressed="true"] {
    forced-color-adjust: none;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
}
</style>
