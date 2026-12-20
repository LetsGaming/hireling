<script setup lang="ts">
import type { CharacterView } from "@hireling/shared";
import { computed, useId } from "vue";
import AbilityRules from "../AbilityRules.vue";
import { entryOf } from "../rules";
import { useSession } from "../session";
import { itemNote } from "../sheet";
import { useDraft, useStepCommit } from "./drafts";
import ReadRule from "./ReadRule.vue";

const hintId1 = useId();
const hintId2 = useId();

/** The abilities or items of one character, picked from the system or written down. */
const { character, kind } = defineProps<{ character: CharacterView; kind: "ability" | "item" }>();
const store = useSession();

const SHOWN = 20;
const list = computed(() => (kind === "item" ? character.items : character.abilities) ?? []);
const known = computed(() => (kind === "item" ? store.definition?.items : store.definition?.abilities) ?? []);
const find = useDraft(`${character.id} ${kind} find`);
const typed = useDraft(`${character.id} ${kind}`);
const note = useDraft(`${character.id} ${kind} note`);

/** An ability is held once, so one already on the sheet is not offered again. */
const matches = computed(() => {
  const held = new Set(kind === "ability" ? list.value.map((entry) => entry.id) : []);
  const term = find.value.trim().toLowerCase();
  return known.value.filter((entry) => !held.has(entry.id) && entry.label.toLowerCase().includes(term));
});

const noteOf = (entry: { note?: string; text?: string }) => (kind === "item" ? itemNote(entry.note) : entry.text);

const rules = (ability: string) =>
  store.view?.abilityRules.find((r) => r.character === character.id && r.ability === ability);

function add(label: string, ref?: string, about?: string): boolean {
  return store.send(
    { type: "entry.add", character: character.id, kind, label, ...(ref ? { ref } : {}), ...(about ? { note: about } : {}) },
    { done: `${label} added`, short: label },
  );
}

function write() {
  const label = typed.value.trim();
  if (label && add(label, undefined, note.value.trim())) typed.value = note.value = "";
}
useStepCommit(write);

function remove(index: number, label: string) {
  store.send(
    { type: "entry.remove", character: character.id, kind, index, label },
    { done: `${label} removed`, short: `Removing ${label}` },
  );
}
</script>

<template>
  <ul
    v-if="list.length"
    class="sheet-entries"
  >
    <li
      v-for="(entry, index) in list"
      :key="`${index} ${entry.label}`"
      class="sheet-entry"
    >
      <div class="sheet-entry-head">
        <b class="entry-name">{{ entry.label }}</b>
        <ReadRule
          :entry="entryOf(known, entry.id)"
          :label="entry.label"
        />
        <button
          type="button"
          class="link"
          :disabled="!store.online"
          @click="remove(index, entry.label)"
        >
          Remove<span class="sr">{{ ` ${entry.label}` }}</span>
        </button>
      </div>
      <p
        v-if="noteOf(entry)"
        class="entry-note"
      >
        {{ noteOf(entry) }}
      </p>
      <AbilityRules
        v-if="kind === 'ability' && entry.id && rules(entry.id)"
        :rule="rules(entry.id)!"
        :label="entry.label"
      />
    </li>
  </ul>
  <p
    v-else
    class="sub"
  >
    None on the sheet yet.
  </p>
  <section
    v-if="known.length"
    class="section known-entries"
    aria-label="From the rules"
  >
    <label class="field">
      Find in the rules
      <input
        v-model="find"
        type="search"
      >
    </label>
    <ul>
      <li
        v-for="entry in matches.slice(0, SHOWN)"
        :key="entry.id"
        class="sheet-entry-head rule-pick"
      >
        <span class="entry-name">{{ entry.label }}</span>
        <ReadRule
          :entry="entry.ruleEntry"
          :label="entry.label"
        />
        <button
          type="button"
          class="btn line"
          :disabled="!store.online"
          @click="add(entry.label, entry.id)"
        >
          Add<span class="sr">{{ ` ${entry.label}` }}</span>
        </button>
      </li>
    </ul>
    <p
      v-if="matches.length > SHOWN"
      class="sub"
    >
      {{ matches.length - SHOWN }} more. Type a name to find them.
    </p>
  </section>
  <div class="section add-entry">
    <form
      class="add-row"
      :data-add="kind"
      @submit.prevent="write"
    >
      <label class="field">
        {{ kind === "item" ? "New item" : "New ability" }}
        <span
          :id="hintId1"
          class="hint"
          aria-hidden="true"
        >Anything not in the rules.</span>
        <input
          v-model="typed"
          maxlength="120"
          :aria-describedby="hintId1"
        >
      </label>
      <label
        v-if="kind === 'ability'"
        class="field entry-about"
      >
        What it does
        <textarea
          v-model="note"
          rows="2"
          maxlength="2000"
        />
      </label>
      <label
        v-else
        class="field"
      >
        How many, or a note
        <span
          :id="hintId2"
          class="hint"
          aria-hidden="true"
        >Shown under the name.</span>
        <input
          v-model="note"
          maxlength="120"
          :aria-describedby="hintId2"
        >
      </label>
      <button
        type="submit"
        class="btn line"
        :disabled="!store.online || !typed.trim()"
      >
        Add<span class="sr">{{ ` ${kind}` }}</span>
      </button>
    </form>
  </div>
</template>

<style>
.rule-pick {
  min-height: 3.5rem;
  border-bottom: 1px solid var(--rule);
}
.add-row .entry-about {
  flex-basis: 100%;
}
.entry-note {
  white-space: pre-line;
}
.entry-name {
  flex: 1 1 8rem;
  min-width: 0;
}
</style>
