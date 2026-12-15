<script setup lang="ts">
import { computed, useId } from "vue";

type Choice = { text: string; kept: boolean };

/** A block of options of which at least `choose` are kept. */
const { heading, choices, choose = 0, most = undefined, note = undefined, disabled = false } = defineProps<{
  heading: string;
  choices: Choice[];
  choose?: number;
  /** With one, the options are radio buttons. */
  most?: number | undefined;
  note?: string | undefined;
  disabled?: boolean;
}>();
const emit = defineEmits<{ change: [next: Choice[]] }>();

const hint = useId();
const group = useId();
const single = computed(() => most === 1);
const kept = computed(() => choices.filter((choice) => choice.kept).length);
const short = computed(() => kept.value < choose);

function toggle(index: number, value: boolean) {
  emit(
    "change",
    choices.map((choice, at) => {
      if (at === index) return { ...choice, kept: value };
      return single.value && value ? { ...choice, kept: false } : choice;
    }),
  );
}
</script>

<template>
  <fieldset
    class="choice-block"
    :disabled="disabled"
  >
    <legend>{{ heading }}</legend>
    <p
      v-if="note"
      class="sub"
    >
      {{ note }}
    </p>
    <p
      v-if="short"
      :id="hint"
      class="sub short"
    >
      Choose at least {{ choose }}.
    </p>
    <p
      v-else-if="most && !single"
      :id="hint"
      class="sub"
    >
      {{ kept }} of at most {{ most }} chosen.
    </p>
    <label
      v-for="(choice, index) in choices"
      :key="index"
      class="check choice-row"
    >
      <input
        :type="single ? 'radio' : 'checkbox'"
        :name="single ? group : undefined"
        class="tick"
        :checked="choice.kept"
        :disabled="!single && ((choice.kept && kept <= choose) || (!choice.kept && most !== undefined && kept >= most))"
        :aria-describedby="short ? hint : undefined"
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
