<script setup lang="ts">
import { onBeforeUnmount, ref, useId, watch } from "vue";
import { useSession } from "../session";
import { unsent } from "./unsent";

const hintId = useId();

/** A field that saves itself when it is left. */
const {
  label,
  value,
  save,
  kind = "text",
  maxlength = 120,
  min = 0,
  required = false,
  hint = undefined,
} = defineProps<{
  label: string;
  value: string;
  /** Answers false when the change could not be sent. */
  save: (value: string) => boolean;
  kind?: "text" | "number" | "area";
  maxlength?: number;
  min?: number;
  required?: boolean;
  hint?: string | undefined;
}>();

const MAX = 999;
const store = useSession();
/** Text that could not be sent is kept, by the sheet and field it was typed into, until it can be. */
const key = `${store.view?.me.seat ?? ""} ${location.search} ${label}`;
const typed = ref<string | number>(unsent.get(key) ?? value);
let sent = value;
/** Said beside the field when what was typed cannot be kept. */
const problem = ref("");
const wrong = useId();

watch(
  () => value,
  (next) => {
    if (String(typed.value) === sent) typed.value = next;
    sent = next;
  },
);

function commit() {
  const next = String(typed.value).trim();
  if (next === sent) {
    unsent.delete(key);
    return;
  }
  const number = Number(next);
  const usable =
    kind === "number"
      ? next !== "" && Number.isInteger(number) && number >= min && number <= MAX
      : next !== "" || !required;
  if (!usable) {
    problem.value = kind === "number" ? `Use a whole number from ${min} to ${MAX}.` : "This cannot be empty.";
    typed.value = sent;
    unsent.delete(key);
  } else if (save(next)) {
    sent = next;
    unsent.delete(key);
  } else unsent.set(key, next);
}
watch(
  () => store.online,
  (online) => {
    if (online && unsent.has(key)) commit();
  },
);
// Tapping a link does not always take the focus off the field first.
onBeforeUnmount(commit);
</script>

<template>
  <label class="field saved-field">
    <span
      :id="`${wrong}-label`"
      class="field-label"
    >{{ label }}</span>
    <span
      v-if="hint"
      :id="hintId"
      class="hint"
      aria-hidden="true"
    >{{ hint }}</span>
    <textarea
      v-if="kind === 'area'"
      v-model="typed"
      rows="4"
      :maxlength="maxlength"
      :aria-labelledby="`${wrong}-label`"
      :aria-invalid="problem ? true : undefined"
      :aria-describedby="[problem ? wrong : undefined, hint ? hintId : undefined].filter(Boolean).join(' ') || undefined"
      @input="problem = ''"
      @change="commit"
    />
    <input
      v-else
      v-model="typed"
      :type="kind"
      :inputmode="kind === 'number' ? 'numeric' : undefined"
      :min="kind === 'number' ? min : undefined"
      :max="kind === 'number' ? MAX : undefined"
      :maxlength="maxlength"
      :aria-labelledby="`${wrong}-label`"
      :aria-invalid="problem ? true : undefined"
      :aria-describedby="[problem ? wrong : undefined, hint ? hintId : undefined].filter(Boolean).join(' ') || undefined"
      @input="problem = ''"
      @change="commit"
    >
    <span
      v-if="problem"
      :id="wrong"
      class="field-problem"
      role="alert"
    >{{ problem }}</span>
  </label>
</template>
