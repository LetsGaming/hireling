<script setup lang="ts">
import type { CharacterView } from "@hireling/shared";
import { computed, onBeforeUnmount, ref } from "vue";
import AbilityRules from "../AbilityRules.vue";
import { entryOf } from "../rules";
import { useSession } from "../session";
import ReadRule from "./ReadRule.vue";

/** The abilities or items of one character, picked from the system or written down. */
const { character, kind } = defineProps<{ character: CharacterView; kind: "ability" | "item" }>();
const store = useSession();

const SHOWN = 20;
const list = computed(() => (kind === "item" ? character.items : character.abilities) ?? []);
const known = computed(() => (kind === "item" ? store.definition?.items : store.definition?.abilities) ?? []);
const find = ref("");
const typed = ref("");

/** An ability is held once, so one already on the sheet is not offered again. */
const matches = computed(() => {
  const held = new Set(kind === "ability" ? list.value.map((entry) => entry.id) : []);
  const term = find.value.trim().toLowerCase();
  return known.value.filter((entry) => !held.has(entry.id) && entry.label.toLowerCase().includes(term));
});

const rules = (ability: string) =>
  store.view?.abilityRules.find((r) => r.character === character.id && r.ability === ability);

function add(label: string, ref?: string): boolean {
  return store.send(
    { type: "entry.add", character: character.id, kind, label, ...(ref ? { ref } : {}) },
    { done: `${label} added`, short: label },
  );
}

function write() {
  const label = typed.value.trim();
  if (label && add(label)) typed.value = "";
}
onBeforeUnmount(write);

function remove(index: number, label: string) {
  store.send(
    { type: "entry.remove", character: character.id, kind, index, label },
    { done: `${label} removed`, short: `Removing ${label}` },
  );
}
</script>

<template>
  <ul v-if="list.length">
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
    class="section"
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
  <div class="section">
    <form
      class="add-row"
      :data-add="kind"
      @submit.prevent="write"
    >
      <label class="field">
        {{ kind === "item" ? "New item" : "New ability" }}
        <span class="hint">Anything not in the rules.</span>
        <input
          v-model="typed"
          maxlength="120"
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
.entry-name {
  flex: 1 1 8rem;
  min-width: 0;
}
</style>
