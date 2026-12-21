<script setup lang="ts">
import { useId } from "vue";

const { label, field, problem = undefined, autocomplete = undefined } = defineProps<{
  label: string;
  field: "player" | "name";
  problem?: string | undefined;
  autocomplete?: "nickname";
}>();
const value = defineModel<string>({ required: true });
const wrong = useId();
</script>

<template>
  <div class="name-field">
    <label class="field">
      {{ label }}
      <input
        v-model="value"
        :name="field"
        :data-field="field"
        maxlength="60"
        :autocomplete="autocomplete"
        :aria-invalid="problem ? true : undefined"
        :aria-describedby="problem ? wrong : undefined"
      >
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
  </div>
</template>
