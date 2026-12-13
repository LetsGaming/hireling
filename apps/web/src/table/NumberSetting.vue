<script setup lang="ts">
import { ref, watch } from "vue";
import { useSession } from "./session";

const { label, value = undefined, min, name } = defineProps<{
  label: string;
  value?: number | undefined;
  min: number;
  /** Said on the button, to tell the rows apart. */
  name: string;
}>();
const emit = defineEmits<{ set: [value: number] }>();
const store = useSession();

const MAX = 999;
const typed = ref<number | string>(value ?? "");
watch(
  () => value,
  (next) => (typed.value = next ?? ""),
);

function save() {
  const next = Number(typed.value);
  if (typed.value !== "" && Number.isInteger(next) && next >= min && next <= MAX) emit("set", next);
}
</script>

<template>
  <form
    class="number-setting"
    novalidate
    @submit.prevent="save"
  >
    <label class="field">
      {{ label }}
      <input
        v-model="typed"
        type="number"
        inputmode="numeric"
        :min="min"
        :max="MAX"
      >
    </label>
    <button
      type="submit"
      class="btn line"
      :disabled="!store.online || typed === '' || Number(typed) === value"
    >
      Set<span class="sr">{{ ` ${name}` }}</span>
    </button>
  </form>
</template>

<style>
.number-setting {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2);
}
.number-setting .field {
  flex: 1 1 8rem;
}
</style>
