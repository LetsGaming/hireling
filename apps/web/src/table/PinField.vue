<script setup lang="ts">
import { ref, useId } from "vue";

const hintId = useId();

const { label, autocomplete, hint = undefined, why = undefined, problem = undefined } = defineProps<{
  label: string;
  autocomplete: "new-password" | "current-password";
  hint?: string;
  /** What happens without a PIN: kept out of the way until asked for. */
  why?: string;
  problem?: string | undefined;
}>();
const pin = defineModel<string>({ required: true });
const shown = ref(false);
const wrong = useId();
</script>

<template>
  <div class="pin-field">
    <label class="field">
      {{ label }}
      <input
        v-model="pin"
        data-field="pin"
        :type="shown ? 'text' : 'password'"
        maxlength="20"
        autocapitalize="off"
        spellcheck="false"
        :autocomplete="autocomplete === 'new-password' ? 'one-time-code' : autocomplete"
        :aria-invalid="problem ? true : undefined"
        :aria-describedby="[problem ? wrong : undefined, hint ? hintId : undefined].filter(Boolean).join(' ') || undefined"
      >
      <span
        v-if="hint"
        :id="hintId"
        class="hint"
        aria-hidden="true"
      >{{ hint }}</span>
    </label>
    <!-- Its line is kept, so that a problem moves nothing below. -->
    <div class="problem-line">
      <p
        v-if="problem"
        :id="wrong"
        class="field-problem"
        role="alert"
      >
        {{ problem }}
      </p>
    </div>
    <details
      v-if="why"
      class="details"
    >
      <summary>Why set a PIN?</summary>
      <p class="sub">
        {{ why }}
      </p>
    </details>
    <label class="check">
      <input
        v-model="shown"
        type="checkbox"
        class="tick"
      >Show PIN
    </label>
  </div>
</template>

<style>
/* The answer to a wrong PIN takes two lines on a phone, and both are kept. */
.pin-field .problem-line {
  min-height: 2lh;
}
</style>
