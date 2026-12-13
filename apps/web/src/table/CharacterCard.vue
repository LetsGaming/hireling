<script setup lang="ts">
import type { PublicDefinition } from "@hireling/shared";
import { computed, useId } from "vue";
import AppIcon from "../components/AppIcon.vue";
import type { IconName } from "../components/icons";

const {
  name,
  fields,
  definition,
  intro = undefined,
  portrait = undefined,
  state,
  icon,
  selectable = false,
  checked = false,
  held = false,
} = defineProps<{
  name: string;
  fields: Record<string, string | string[]>;
  definition: PublicDefinition | null;
  intro?: string | undefined;
  portrait?: string | undefined;
  /** "Free", "Taken by Mira". */
  state: string;
  icon: IconName;
  /** A radio button for picking this character. */
  selectable?: boolean;
  checked?: boolean;
  /** Held by someone else. */
  held?: boolean;
}>();
const emit = defineEmits<{ pick: [] }>();

const title = useId();
const about = useId();

/** Every field except the name may be missing; a missing one leaves no row. */
const rows = computed(() =>
  (definition?.cardFields ?? []).flatMap((field) => {
    const value = field.kind === "text" || field.kind === "list" ? fields[field.id] : undefined;
    const text = value === undefined ? "" : [value].flat().join(", ");
    return text ? [{ id: field.id, label: field.label, text }] : [];
  }),
);
/** Only a picture this instance serves; anything else would be fetched from elsewhere. */
const picture = computed(() => (portrait && /^(\/(?!\/)|data:image\/)/.test(portrait) ? portrait : undefined));
</script>

<template>
  <component
    :is="selectable ? 'label' : 'div'"
    class="card"
    :class="{ held, checked }"
  >
    <input
      v-if="selectable"
      type="radio"
      name="character"
      :checked="checked"
      :aria-labelledby="title"
      :aria-describedby="about"
      @change="emit('pick')"
    >
    <img
      v-if="picture"
      class="portrait"
      :src="picture"
      :alt="`Portrait of ${name}`"
    >
    <span class="card-body">
      <b :id="title">{{ name }}</b>
      <span
        :id="about"
        class="about"
      >
        <span
          v-for="row in rows"
          :key="row.id"
          class="fact"
        ><span>{{ row.label }}</span><span>{{ row.text }}</span></span>
        <span
          v-if="intro"
          class="sub"
        >{{ intro }}</span>
      </span>
      <span class="tag tone-plain"><AppIcon
        :name="icon"
        :size="16"
      />{{ state }}</span>
      <span
        v-if="checked"
        class="tag tone-ink"
      ><AppIcon
        name="ok"
        :size="16"
      />Picked</span>
    </span>
  </component>
</template>

<style>
.card {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  width: 100%;
  padding: var(--space-3);
  background: var(--paper-raised);
  border: 2px solid var(--rule-strong);
  border-radius: var(--radius-control);
}
label.card {
  cursor: pointer;
}
.card input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}
.card.held {
  border-style: dashed;
}
.card.checked {
  border-color: var(--ink);
  border-width: 3px;
}
.card:has(input:focus-visible) {
  outline: 3px solid var(--lantern-ink);
  outline-offset: 2px;
}
.portrait {
  flex: none;
  width: 5.5rem;
  max-width: 100%;
  height: 7rem;
  object-fit: cover;
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-sheet);
}
.card-body {
  flex: 1 1 9rem;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.about {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.fact {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-2);
}
.fact > span:first-child {
  min-width: 5.5rem;
  color: var(--soot);
}
</style>
