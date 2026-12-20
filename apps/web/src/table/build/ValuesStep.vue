<script setup lang="ts">
import type { CharacterView } from "@hireling/shared";
import { computed, ref, watch } from "vue";
import { skillsOf } from "../sheet";
import { useDraft, useStepCommit } from "./drafts";
import ReadRule from "./ReadRule.vue";
import SavedField from "./SavedField.vue";
import { useSheetWriter } from "./writer";

/** The numbers of one character: its attributes or its skills, with those the book does not name. */
const { character, kind } = defineProps<{ character: CharacterView; kind: "attribute" | "skill" }>();
const sheet = useSheetWriter();

/** A list longer than this gets a field to narrow it. */
const LONG = 6;
const MAX = 999;
const find = useDraft(`${character.id} ${kind} find`);
const all = computed(() => (kind === "skill" ? skillsOf(sheet.definition) : (sheet.definition?.attributes ?? [])));
const own = computed(() => (character.own ?? []).filter((entry) => entry.kind === kind));
const matching = <T extends { label: string }>(entries: T[]): T[] => {
  const term = find.value.trim().toLowerCase();
  return term ? entries.filter((entry) => entry.label.toLowerCase().includes(term)) : entries;
};
const shown = computed(() => matching(all.value));
const written = computed(() => matching(own.value));
const held = computed(() => (kind === "skill" ? character.skills : character.attributes) ?? {});

function save(entry: { id: string; label: string }, value: number): boolean {
  const command =
    kind === "skill"
      ? ({ type: "skill.set", character: character.id, skill: entry.id, value } as const)
      : ({ type: "attribute.set", character: character.id, attribute: entry.id, value } as const);
  return sheet.send(command, { done: `${entry.label} now ${value}`, short: entry.label });
}

function takeOff(entry: { id: string; label: string }) {
  const command =
    kind === "skill"
      ? ({ type: "skill.set", character: character.id, skill: entry.id, value: null } as const)
      : ({ type: "attribute.set", character: character.id, attribute: entry.id, value: null } as const);
  sheet.send(command, { done: `${entry.label} taken off the sheet`, short: entry.label });
}

function setOwn(entry: { id: string; label: string }, value: number | null): boolean {
  const done = value === null ? `${entry.label} removed` : `${entry.label} now ${value}`;
  return sheet.send({ type: "own.set", character: character.id, id: entry.id, value }, { done, short: entry.label });
}

const fresh = useDraft(`${character.id} own ${kind}`);
const score = useDraft(`${character.id} own ${kind} value`);
const refused = ref("");
watch(fresh, () => (refused.value = ""));
function add() {
  const label = fresh.value.trim();
  const typed = String(score.value).trim();
  const value = Number(typed);
  refused.value = "";
  if (!label && !typed) return;
  if (!label) refused.value = "Give it a name.";
  else if (!typed || !Number.isInteger(value) || value < 0 || value > MAX) refused.value = `Give it a value of 0 to ${MAX}.`;
  if (refused.value) return;
  const command = { type: "own.add", character: character.id, kind, label, value } as const;
  if (sheet.send(command, { done: `${label} added`, short: label })) fresh.value = score.value = "";
}
useStepCommit(add);
</script>

<template>
  <label
    v-if="all.length + own.length > LONG"
    class="field"
  >
    Find
    <input
      v-model="find"
      type="search"
    >
  </label>
  <ul class="value-rows">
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
      <button
        v-if="held[entry.id] !== undefined"
        type="button"
        class="link value-remove"
        :disabled="!sheet.online"
        @click="takeOff(entry)"
      >
        Remove<span class="sr">{{ ` ${entry.label}` }}</span>
      </button>
    </li>
    <li
      v-for="entry in written"
      :key="entry.id"
      class="value-row"
      :data-value="entry.id"
    >
      <SavedField
        :label="entry.label"
        kind="number"
        :value="String(entry.value)"
        :save="(value) => setOwn(entry, Number(value))"
      />
      <button
        type="button"
        class="link value-remove"
        :disabled="!sheet.online"
        @click="setOwn(entry, null)"
      >
        Remove<span class="sr">{{ ` ${entry.label}` }}</span>
      </button>
    </li>
  </ul>
  <p
    v-if="!shown.length && !written.length && find"
    class="sub"
  >
    Nothing by that name.
  </p>
  <form
    class="add-row"
    :data-add="`own-${kind}`"
    @submit.prevent="add"
  >
    <label class="field">
      {{ `Add your own ${kind}` }}
      <input
        v-model="fresh"
        maxlength="120"
      >
    </label>
    <label class="field own-value">
      Value
      <input
        v-model="score"
        inputmode="numeric"
        maxlength="3"
      >
    </label>
    <button
      type="submit"
      class="btn line"
      :disabled="!sheet.online || !fresh.trim()"
    >
      Add<span class="sr">{{ ` ${kind}` }}</span>
    </button>
    <p
      v-if="refused"
      class="field-problem"
      role="alert"
    >
      {{ refused }}
    </p>
  </form>
</template>

<style>
.value-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(3rem, auto);
  align-items: center;
  gap: var(--space-2);
  min-height: 3.75rem;
  padding: var(--space-1) 0;
  border-bottom: 1px solid var(--rule);
}
.value-row .field {
  display: contents;
}
.value-row .field-label {
  grid-column: 1;
  min-width: 0;
  font-weight: 700;
  overflow-wrap: break-word;
}
.value-row .field input {
  grid-column: 2;
  width: 5rem;
  max-width: 100%;
  text-align: center;
}
.value-row .read-rule {
  grid-column: 3;
}
.value-remove {
  grid-column: 1 / -1;
  justify-self: end;
}
/* Enlarged text: the name takes a line of its own rather than break inside a word. */
@media (max-width: 19em) {
  .value-row .field-label {
    grid-column: 1 / -1;
  }
  .value-row .field input {
    grid-column: 1;
    justify-self: end;
  }
  .value-row .read-rule {
    grid-column: 2;
  }
}
.add-row .own-value {
  flex: 0 1 5rem;
}
</style>
