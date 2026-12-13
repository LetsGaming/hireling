<script setup lang="ts">
import type { CharacterView } from "@hireling/shared";
import { computed } from "vue";
import { useSession } from "./session";
import { ownPicture, skillsOf } from "./sheet";

/** The written parts of a sheet. A part the viewer may not see is not in the data. */
const { character, label, level = 3 } = defineProps<{
  character: CharacterView;
  label: string;
  /** The heading level of the parts, to fit the outline around them. */
  level?: number;
}>();
const store = useSession();

const attributes = computed(() =>
  (store.definition?.attributes ?? []).flatMap((a) => {
    const value = character.attributes?.[a.id];
    return value === undefined ? [] : [{ id: a.id, label: a.label, value }];
  }),
);
const skills = computed(() =>
  skillsOf(store.definition).flatMap((skill) => {
    const value = character.skills?.[skill.id];
    return value === undefined ? [] : [{ ...skill, value }];
  }),
);
const portrait = computed(() => ownPicture(character.portrait));
const any = computed(
  () =>
    Boolean(portrait.value) ||
    skills.value.length > 0 ||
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
    <img
      v-if="portrait"
      class="portrait"
      :src="portrait"
      :alt="`Portrait of ${character.name}`"
    >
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
    <template v-if="skills.length">
      <component :is="`h${level}`">
        Skills
      </component>
      <dl class="attributes">
        <div
          v-for="item in skills"
          :key="item.id"
        >
          <dt>{{ item.label }}</dt>
          <dd>{{ item.value }}</dd>
        </div>
      </dl>
    </template>
    <template v-if="character.abilities?.length">
      <component :is="`h${level}`">
        Abilities
      </component>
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
      <component :is="`h${level}`">
        Items
      </component>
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
      <component :is="`h${level}`">
        Background
      </component>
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
.details :is(h3, h4) {
  margin: var(--space-3) 0 var(--space-1);
  font-size: 1.1875rem;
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
