<script setup lang="ts">
import { computed, useId } from "vue";

type Choice = { text: string; kept: boolean };

/** A block of options of which at least `choose` are kept. */
const { heading, choices, choose = 0, disabled = false } = defineProps<{
  heading: string;
  choices: Choice[];
  choose?: number;
  disabled?: boolean;
}>();
const emit = defineEmits<{ change: [next: Choice[]] }>();

const hint = useId();
const kept = computed(() => choices.filter((choice) => choice.kept).length);
const short = computed(() => kept.value < choose);

function toggle(index: number, value: boolean) {
  emit("change", choices.map((choice, at) => (at === index ? { ...choice, kept: value } : choice)));
}
</script>

<template>
  <fieldset
    class="choice-block"
    :disabled="disabled"
  >
    <legend>{{ heading }}</legend>
    <p
      v-if="choose > 0"
      :id="hint"
      class="sub"
      :class="{ short }"
    >
      {{ short ? `Keep at least ${choose}.` : `${kept} kept. To change, keep the new one first, then let go of the old.` }}
    </p>
    <label
      v-for="(choice, index) in choices"
      :key="index"
      class="check choice-row"
    >
      <input
        type="checkbox"
        class="tick"
        :checked="choice.kept"
        :disabled="choice.kept && kept <= choose"
        :aria-describedby="choose > 0 ? hint : undefined"
        @change="toggle(index, ($event.target as HTMLInputElement).checked)"
      >
      <span class="written">{{ choice.text }}</span>
    </label>
  </fieldset>
</template>

<style>
.choice-block {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
  padding: 0;
  border: 0;
}
.choice-block legend {
  padding: 0;
  font-weight: 700;
}
.choice-row {
  align-items: flex-start;
  min-height: 3rem;
}
.choice-block .short {
  color: var(--harm);
}
</style>
