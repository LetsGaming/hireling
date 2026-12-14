<script setup lang="ts">
import type { CharacterView } from "@hireling/shared";
import { computed, ref } from "vue";
import { useSession } from "../session";
import { skillsOf } from "../sheet";
import ReadRule from "./ReadRule.vue";
import SavedField from "./SavedField.vue";

/** The numbers of one character: its attributes or its skills. */
const { character, kind } = defineProps<{ character: CharacterView; kind: "attribute" | "skill" }>();
const store = useSession();

/** A list longer than this gets a field to narrow it. */
const LONG = 6;
const find = ref("");
const all = computed(() => (kind === "skill" ? skillsOf(store.definition) : (store.definition?.attributes ?? [])));
const shown = computed(() => {
  const term = find.value.trim().toLowerCase();
  return term ? all.value.filter((entry) => entry.label.toLowerCase().includes(term)) : all.value;
});
const held = computed(() => (kind === "skill" ? character.skills : character.attributes) ?? {});

function save(entry: { id: string; label: string }, value: number): boolean {
  const command =
    kind === "skill"
      ? ({ type: "skill.set", character: character.id, skill: entry.id, value } as const)
      : ({ type: "attribute.set", character: character.id, attribute: entry.id, value } as const);
  return store.send(command, { done: `${entry.label} now ${value}`, short: entry.label });
}
</script>

<template>
  <label
    v-if="all.length > LONG"
    class="field"
  >
    Find
    <input
      v-model="find"
      type="search"
    >
  </label>
  <ul>
    <li
      v-for="entry in shown"
      :key="entry.id"
      class="value-row"
      :data-value="entry.id"
    >
      <SavedField
        :label="entry.label"
        kind="number"
        :value="String(held[entry.id] ?? '')"
        :save="(value) => save(entry, Number(value))"
      />
      <ReadRule
        :entry="entry.ruleEntry"
        :label="entry.label"
      />
    </li>
  </ul>
  <p
    v-if="!shown.length"
    class="sub"
  >
    Nothing by that name.
  </p>
</template>

<style>
.value-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  min-height: 3.75rem;
  padding: var(--space-1) 0;
  border-bottom: 1px solid var(--rule);
}
.value-row .field {
  flex: 1 1 8rem;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.value-row .field-label {
  flex: 1 1 5rem;
  min-width: 0;
  font-weight: 700;
  overflow-wrap: anywhere;
}
.value-row .field input {
  width: 5rem;
  max-width: 100%;
  text-align: center;
}
</style>
