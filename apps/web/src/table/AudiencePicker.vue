<script setup lang="ts">
import type { ShareAudience } from "@hireling/shared";
import { computed, ref, useId, watch } from "vue";
import AppIcon from "../components/AppIcon.vue";
import type { Person } from "./sheet";

const { modelValue, people, legend, disabled = false } = defineProps<{
  modelValue: ShareAudience;
  people: Person[];
  legend: string;
  disabled?: boolean;
}>();
const emit = defineEmits<{ "update:modelValue": [audience: ShareAudience] }>();

const name = useId();
/** Set while named people are being picked and none is picked yet. */
const choosing = ref(false);
watch(
  () => modelValue,
  (next) => {
    if (next !== "owner") choosing.value = false;
  },
);
const chosen = computed(() => (Array.isArray(modelValue) ? modelValue : []));
const mode = computed(() => (choosing.value || Array.isArray(modelValue) ? "some" : modelValue));

function pick(next: "owner" | "party" | "some") {
  choosing.value = next === "some";
  // Nobody is ticked yet, so whatever was shared before must end now.
  emit("update:modelValue", next === "some" ? "owner" : next);
}

function toggle(seat: string, on: boolean) {
  const next = on ? [...chosen.value, seat] : chosen.value.filter((s) => s !== seat);
  choosing.value = next.length === 0;
  emit("update:modelValue", next.length ? next : "owner");
}
</script>

<template>
  <fieldset
    class="audience"
    :disabled="disabled"
  >
    <legend>{{ legend }}</legend>
    <div class="segmented">
      <label>
        <input
          type="radio"
          :name="name"
          :checked="mode === 'owner'"
          @change="pick('owner')"
        >
        <span><AppIcon
          name="lock"
          :size="16"
        />Only you</span>
      </label>
      <label>
        <input
          type="radio"
          :name="name"
          :checked="mode === 'party'"
          @change="pick('party')"
        >
        <span><AppIcon
          name="party"
          :size="16"
          class="tone-party"
        />Party</span>
      </label>
      <label v-if="people.length">
        <input
          type="radio"
          :name="name"
          :checked="mode === 'some'"
          @change="pick('some')"
        >
        <span><AppIcon
          name="people"
          :size="16"
        />Choose</span>
      </label>
    </div>
    <div
      v-if="mode === 'some'"
      class="checks"
    >
      <label
        v-for="person in people"
        :key="person.seat"
        class="check"
      >
        <input
          type="checkbox"
          class="tick"
          :checked="chosen.includes(person.seat)"
          @change="toggle(person.seat, ($event.target as HTMLInputElement).checked)"
        >{{ person.name }}
      </label>
    </div>
  </fieldset>
</template>

<style>
.audience {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.audience legend {
  margin-bottom: 6px;
  padding: 0;
  color: var(--soot);
  overflow-wrap: anywhere;
}
.segmented {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(6.5rem, 100%), 1fr));
  gap: var(--space-2);
}
.segmented label {
  position: relative;
  min-width: 0;
}
.segmented input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
}
.segmented span {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 100%;
  min-height: 3rem;
  padding: 0 var(--space-1);
  text-align: center;
  line-height: 1.2;
  overflow-wrap: anywhere;
  border: 2px solid var(--rule-strong);
  border-radius: var(--radius-control);
}
.segmented input:checked + span {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--paper);
  font-weight: 700;
}
.segmented input:checked + span .icon {
  color: inherit;
}
.segmented input:focus-visible + span {
  outline: 3px solid var(--lantern-ink);
  outline-offset: 2px;
}
.audience:disabled {
  opacity: 0.55;
}
.checks {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-4);
}
@media (forced-colors: active) {
  .segmented input:checked + span {
    forced-color-adjust: none;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
}
</style>
