<script setup lang="ts">
import { ref } from "vue";

const AMOUNTS = [1, 2, 3, 4, 5];

/** The keys 1 to 5 set the amount only where the screen listens for them. */
const { keys = false } = defineProps<{ label: string; keys?: boolean }>();
const amount = defineModel<number>({ required: true });
const other = ref<number | string>("");
/** Something was typed that cannot be logged. The amount is then 0, which nothing logs. */
const wrong = ref(false);

function pick(n: number) {
  amount.value = n;
  other.value = "";
  wrong.value = false;
}

function type(value: string) {
  other.value = value;
  const typed = Number(value);
  const usable = Number.isInteger(typed) && typed >= 1 && typed <= 999;
  wrong.value = value !== "" && !usable;
  amount.value = usable ? typed : wrong.value ? 0 : 1;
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
      :aria-keyshortcuts="keys ? String(n) : undefined"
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
        :aria-invalid="wrong"
        @input="type(($event.target as HTMLInputElement).value)"
      >
    </label>
    <p
      v-if="wrong"
      class="field-problem"
      role="alert"
    >
      An amount is 1 to 999.
    </p>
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
  flex: 1 1 3rem;
  max-width: 3.5rem;
  min-width: 3rem;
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
