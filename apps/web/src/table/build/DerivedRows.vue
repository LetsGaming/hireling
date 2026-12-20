<script setup lang="ts">
import { type CharacterView, derivedValues } from "@hireling/shared";
import { computed } from "vue";
import ReadRule from "./ReadRule.vue";
import SavedField from "./SavedField.vue";
import { useSheetWriter } from "./writer";

/** The numbers that follow from others: each can be typed over, and given back to its formula. */
const { character } = defineProps<{ character: CharacterView }>();
const sheet = useSheetWriter();

const entries = computed(() => derivedValues(sheet.definition?.derived ?? [], character));

function save(entry: { id: string; label: string }, value: number): boolean {
  const command = { type: "derived.set", character: character.id, id: entry.id, value } as const;
  return sheet.send(command, { done: `${entry.label} now ${value}`, short: entry.label });
}

function giveBack(entry: { id: string; label: string }, calculated: number | undefined) {
  const command = { type: "derived.set", character: character.id, id: entry.id, value: null } as const;
  const done = calculated === undefined ? `${entry.label} taken off the sheet` : `${entry.label} now ${calculated}`;
  sheet.send(command, { done, short: entry.label });
}
</script>

<template>
  <template v-if="entries.length">
    <h2 class="derived-heading">
      Values
    </h2>
    <ul class="value-rows">
      <li
        v-for="entry in entries"
        :key="entry.id"
        class="value-row"
        :data-derived="entry.id"
      >
        <SavedField
          :label="entry.label"
          kind="number"
          :value="String(entry.value ?? '')"
          :save="(value) => save(entry, Number(value))"
        />
        <ReadRule
          :entry="entry.ruleEntry"
          :label="entry.label"
        />
        <span
          v-if="entry.stored === undefined && entry.calculated !== undefined"
          class="sub value-remove"
        >Calculated</span>
        <button
          v-if="entry.stored !== undefined"
          type="button"
          class="link value-remove"
          :disabled="!sheet.online"
          @click="giveBack(entry, entry.calculated)"
        >
          <template v-if="entry.calculated === undefined">
            Remove<span class="sr">{{ ` ${entry.label}` }}</span>
          </template>
          <template v-else>
            Use calculated ({{ entry.calculated }})<span class="sr">{{ ` for ${entry.label}` }}</span>
          </template>
        </button>
      </li>
    </ul>
  </template>
</template>

<style>
.derived-heading {
  margin: var(--space-5) 0 0;
  font: var(--text-heading);
}
</style>
