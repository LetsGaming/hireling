<script setup lang="ts">
import type { CharacterView } from "@hireling/shared";
import { computed } from "vue";
import { useSession } from "./session";

/** The written parts of a sheet. A part the viewer may not see is not in the data. */
const { character, label } = defineProps<{ character: CharacterView; label: string }>();
const store = useSession();

const attributes = computed(() =>
  (store.definition?.attributes ?? []).flatMap((a) => {
    const value = character.attributes?.[a.id];
    return value === undefined ? [] : [{ id: a.id, label: a.label, value }];
  }),
);
const any = computed(
  () =>
    attributes.value.length > 0 ||
    Boolean(character.abilities?.length || character.items?.length || character.background?.length),
);
</script>

<template>
  <details
    v-if="any"
    class="details"
  >
    <summary>{{ label }}</summary>
    <dl
      v-if="attributes.length"
      class="attributes"
    >
      <div
        v-for="item in attributes"
        :key="item.id"
      >
        <dt>{{ item.label }}</dt>
        <dd>{{ item.value }}</dd>
      </div>
    </dl>
    <template v-if="character.abilities?.length">
      <h3>Abilities</h3>
      <ul>
        <li
          v-for="ability in character.abilities"
          :key="ability.id"
        >
          <b>{{ ability.label }}</b>
          <p v-if="ability.text">
            {{ ability.text }}
          </p>
        </li>
      </ul>
    </template>
    <template v-if="character.items?.length">
      <h3>Items</h3>
      <ul>
        <li
          v-for="(item, index) in character.items"
          :key="index"
        >
          {{ item.label }}
        </li>
      </ul>
    </template>
    <template v-if="character.background?.length">
      <h3>Background</h3>
      <div
        v-for="(part, index) in character.background"
        :key="index"
      >
        <b>{{ part.heading }}</b>
        <p>{{ part.text }}</p>
      </div>
    </template>
  </details>
</template>

<style>
.details {
  min-width: 0;
  overflow-wrap: anywhere;
}
.details summary {
  display: list-item;
  min-height: 3rem;
  padding: var(--space-3) 0;
  cursor: pointer;
}
.details h3 {
  margin: var(--space-3) 0 var(--space-1);
}
.attributes {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
  margin: 0;
}
.attributes div {
  display: flex;
  gap: var(--space-2);
}
.attributes dt {
  color: var(--soot);
}
.attributes dd {
  margin: 0;
  font-weight: 700;
}
</style>
