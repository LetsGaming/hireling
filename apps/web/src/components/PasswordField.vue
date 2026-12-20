<script setup lang="ts">
import { ref, useId } from "vue";

const { label, name, autocomplete, hint = undefined, problem = undefined } = defineProps<{
  label: string;
  name: string;
  autocomplete: "new-password" | "current-password";
  hint?: string;
  problem?: string | undefined;
}>();
const value = defineModel<string>({ required: true });
const shown = ref(false);
const hintId = useId();
const wrong = useId();
</script>

<template>
  <div class="password-field">
    <label class="field">
      {{ label }}
      <input
        v-model="value"
        :name="name"
        data-field="password"
        :type="shown ? 'text' : 'password'"
        maxlength="200"
        autocapitalize="off"
        spellcheck="false"
        :autocomplete="autocomplete"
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
    <label class="check">
      <input
        v-model="shown"
        type="checkbox"
        class="tick"
      >Show password
    </label>
    <p
      v-if="problem"
      :id="wrong"
      class="field-problem"
      role="alert"
    >
      {{ problem }}
    </p>
  </div>
</template>
