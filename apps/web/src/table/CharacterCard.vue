<script setup lang="ts">
import type { PublicDefinition } from "@hireling/shared";
import { computed, ref, useId } from "vue";
import AppIcon from "../components/AppIcon.vue";
import type { IconName } from "../components/icons";
import { ownPicture } from "./sheet";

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
  whole = false,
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
  /** Never cut the introduction short. */
  whole?: boolean;
}>();
const emit = defineEmits<{ pick: [] }>();

const title = useId();
const about = useId();
const stateId = useId();

/** Every field except the name may be missing; a missing one leaves no row. */
const rows = computed(() =>
  (definition?.cardFields ?? []).flatMap((field) => {
    const value = field.kind === "text" || field.kind === "list" ? fields[field.id] : undefined;
    const text = value === undefined ? "" : [value].flat().join(", ");
    return text ? [{ id: field.id, label: field.label, text }] : [];
  }),
);
const picture = computed(() => ownPicture(portrait));

/** A longer introduction starts cut to a few lines, so that the list stays short. */
const LONG = 90;
const long = computed(
  () => !whole && ((intro?.length ?? 0) > LONG || (intro?.split("\n").length ?? 0) > 3),
);
const open = ref(false);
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
      :aria-describedby="`${about} ${stateId}`"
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
          class="sub intro"
          :class="{ clamped: long && !open }"
        >{{ intro }}</span>
      </span>
      <span
        v-if="!checked"
        :id="stateId"
        class="tag tone-plain"
      ><AppIcon
        :name="icon"
        :size="16"
      />{{ state }}</span>
      <span
        v-if="checked"
        :id="stateId"
        class="tag tone-ink"
      ><AppIcon
        name="ok"
        :size="16"
      />Picked</span>
    </span>
  </component>
  <!-- Beside the card: inside its label a button would pick the character. -->
  <button
    v-if="long"
    type="button"
    class="link"
    :aria-expanded="open"
    @click="open = !open"
  >
    {{ open ? "Show less" : "Show more" }}<span class="sr">{{ ` of ${name}` }}</span>
  </button>
</template>

<style>
.card {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  width: 100%;
  padding: var(--space-3);
  border-left: 4px solid transparent;
  border-bottom: 1px solid var(--rule);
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
  border-bottom-style: dashed;
}
.card.checked {
  border-left-color: var(--lantern);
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
.intro {
  white-space: pre-line;
}
.intro.clamped {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  overflow: hidden;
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
/* The bar is the only mark of the row to take, and forced colours would paint every row's alike. */
@media (forced-colors: active) {
  .card {
    border-left-color: Canvas;
  }
  .card.checked {
    border-left-color: Highlight;
  }
}
</style>
