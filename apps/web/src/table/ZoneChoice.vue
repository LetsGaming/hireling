<script setup lang="ts">
import { computed, useId } from "vue";
import AppIcon from "../components/AppIcon.vue";
import { useSession } from "./session";

/** One character's place in the current scene, set with one tap. */
const { character, legend } = defineProps<{ character: string; legend: string }>();
const store = useSession();
const label = useId();

const nameOf = (id: string) => store.view?.characters.find((c) => c.id === id)?.name ?? "";
const options = computed(() => {
  const zones = store.view?.zones ?? [];
  const at = zones.find((zone) => zone.characters.includes(character))?.id ?? null;
  return [
    ...zones.map(({ id, name, characters }) => ({
      id,
      name,
      others: characters.filter((other) => other !== character).map(nameOf).join(", "),
    })),
    { id: null, name: "Not placed", others: "" },
  ].map((option) => ({ ...option, chosen: option.id === at }));
});

function place({ id, name, chosen }: { id: string | null; name: string; chosen: boolean }) {
  if (chosen) return;
  const done = id === null ? `${nameOf(character)} is not placed` : `${nameOf(character)} is in ${name}`;
  store.send({ type: "character.place", character, zone: id }, { done, short: done });
}
</script>

<template>
  <div
    class="zone-choice"
    role="group"
    :aria-labelledby="label"
  >
    <p
      :id="label"
      class="zone-legend"
    >
      {{ legend }}
    </p>
    <div class="zone-options">
      <button
        v-for="option in options"
        :key="option.id ?? ''"
        type="button"
        class="btn line zone-option"
        :aria-pressed="option.chosen"
        :disabled="!store.online"
        @click="place(option)"
      >
        <span class="zone-option-name"><AppIcon
          v-if="option.chosen"
          name="ok"
          :size="16"
        />{{ option.name }}</span>
        <span
          v-if="option.others"
          class="zone-others"
        >with {{ option.others }}</span>
      </button>
    </div>
    <p
      v-if="!store.online"
      class="sub"
    >
      Moving needs a connection.
    </p>
  </div>
</template>

<style>
.zone-choice {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
  overflow-wrap: anywhere;
}
.zone-legend {
  font-weight: 700;
}
.zone-options {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(7.5rem, 100%), 1fr));
  gap: var(--space-2);
}
.zone-options .zone-option {
  flex-direction: column;
  gap: 0;
  min-width: 0;
  min-height: 3rem;
  padding: var(--space-1) var(--space-2);
  line-height: 1.2;
}
.zone-option-name {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.zone-others {
  font-weight: 400;
  font-size: 0.875rem;
}
.zone-options .zone-option[aria-pressed="true"] {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--paper);
}
@media (forced-colors: active) {
  .zone-options .zone-option[aria-pressed="true"] {
    forced-color-adjust: none;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
}
</style>
