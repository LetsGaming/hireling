<script setup lang="ts">
import type { CharacterView } from "@hireling/shared";
import { computed, reactive } from "vue";
import { RouterLink, useRoute } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import AbilityRules from "../AbilityRules.vue";
import NumberSetting from "../NumberSetting.vue";
import TableScreen from "../TableScreen.vue";
import { useSession } from "../session";

const store = useSession();
const route = useRoute();

const gm = computed(() => store.view?.me.kind === "gm");
/** A player changes their own sheet, whatever the address says. */
const character = computed(() =>
  store.view?.characters.find((c) => (gm.value ? c.id === route.query["character"] : c.mine)),
);

const LISTS = [
  { kind: "ability", key: "abilities", heading: "Abilities", add: "New ability", pick: "Ability from the rules" },
  { kind: "item", key: "items", heading: "Items", add: "New item", pick: "Item from the rules" },
] as const;
const typed = reactive({ ability: "", item: "" });
/** The defined entry picked for each list; empty to write one's own. */
const picked = reactive({ ability: "", item: "" });
/** An ability is held once, so one already on the sheet is not offered again. */
const defined = (of: CharacterView, kind: "ability" | "item") => {
  if (kind === "item") return store.definition?.items ?? [];
  const held = new Set(of.abilities?.map((a) => a.id));
  return (store.definition?.abilities ?? []).filter((a) => !held.has(a.id));
};

const pools = computed(() => store.definition?.pools.filter((p) => p.scope === "entity") ?? []);
const rules = (ability: string) =>
  store.view?.abilityRules.find((r) => r.character === character.value?.id && r.ability === ability);

function add(of: CharacterView, kind: "ability" | "item") {
  const known = defined(of, kind).find((e) => e.id === picked[kind]);
  const label = known?.label ?? typed[kind].trim();
  if (!label) return;
  const sent = store.send(
    { type: "entry.add", character: of.id, kind, label, ...(known ? { ref: known.id } : {}) },
    { done: `${label} added`, short: label },
  );
  if (!sent) return;
  if (known) picked[kind] = "";
  else typed[kind] = "";
}

function remove(of: CharacterView, kind: "ability" | "item", index: number, label: string) {
  store.send(
    { type: "entry.remove", character: of.id, kind, index, label },
    { done: `${label} removed`, short: `Removing ${label}` },
  );
}

function setMax(of: CharacterView, pool: { id: string; label: string }, max: number) {
  const done = `${pool.label} maximum now ${max}`;
  store.send({ type: "pool.max", character: of.id, pool: pool.id, max }, { done, short: pool.label });
}

function setAttribute(of: CharacterView, attribute: { id: string; label: string }, value: number) {
  const done = `${attribute.label} now ${value}`;
  store.send({ type: "attribute.set", character: of.id, attribute: attribute.id, value }, { done, short: attribute.label });
}
</script>

<template>
  <TableScreen
    title="Change the sheet"
    :subtitle="character?.name"
    :anchor-bottom="false"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        :to="gm ? '/gm' : '/play'"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">{{ gm ? "Back to the table" : "Back to sheet" }}</span>
      </RouterLink>
    </template>

    <p
      v-if="!character"
      class="table-notice"
    >
      There is no character to change here.
    </p>
    <template v-else>
      <p
        v-if="!store.online"
        class="table-notice sub"
      >
        Changing the sheet needs a connection.
      </p>
      <section
        v-for="list in LISTS"
        :key="list.kind"
        class="section"
        :aria-labelledby="list.key"
      >
        <h2 :id="list.key">
          {{ list.heading }}
        </h2>
        <ul>
          <li
            v-for="(entry, index) in character[list.key]"
            :key="`${index} ${entry.label}`"
            class="sheet-entry"
          >
            <div class="sheet-entry-head">
              <b>{{ entry.label }}</b>
              <button
                type="button"
                class="link"
                :disabled="!store.online"
                @click="remove(character, list.kind, index, entry.label)"
              >
                Remove<span class="sr">{{ ` ${entry.label}` }}</span>
              </button>
            </div>
            <AbilityRules
              v-if="list.kind === 'ability' && entry.id && rules(entry.id)"
              :rule="rules(entry.id)!"
              :label="entry.label"
            />
          </li>
        </ul>
        <form
          class="number-setting"
          :data-add="list.kind"
          @submit.prevent="add(character, list.kind)"
        >
          <label
            v-if="defined(character, list.kind).length"
            class="field"
          >
            {{ list.pick }}
            <select
              v-model="picked[list.kind]"
              :name="`known-${list.kind}`"
            >
              <option value="">Write your own</option>
              <option
                v-for="known in defined(character, list.kind)"
                :key="known.id"
                :value="known.id"
              >{{ known.label }}</option>
            </select>
          </label>
          <label
            v-if="!picked[list.kind]"
            class="field"
          >
            {{ list.add }}
            <input
              v-model="typed[list.kind]"
              maxlength="120"
            >
          </label>
          <button
            type="submit"
            class="btn line"
            :disabled="!store.online || !(picked[list.kind] || typed[list.kind].trim())"
          >
            Add<span class="sr">{{ ` ${list.kind}` }}</span>
          </button>
        </form>
      </section>
      <section
        v-if="pools.length"
        class="section"
        aria-labelledby="maximums"
      >
        <h2 id="maximums">
          Pool maximums
        </h2>
        <NumberSetting
          v-for="pool in pools"
          :key="`${character.id} ${pool.id}`"
          :label="pool.label"
          :name="`${pool.label} maximum`"
          :value="character.pools[pool.id]?.max"
          :min="1"
          @set="(max) => setMax(character!, pool, max)"
        />
      </section>
      <section
        v-if="store.definition?.attributes.length"
        class="section"
        aria-labelledby="values"
      >
        <h2 id="values">
          Attributes
        </h2>
        <NumberSetting
          v-for="attribute in store.definition.attributes"
          :key="`${character.id} ${attribute.id}`"
          :label="attribute.label"
          :name="attribute.label"
          :value="character.attributes?.[attribute.id]"
          :min="0"
          @set="(value) => setAttribute(character!, attribute, value)"
        />
      </section>
    </template>
  </TableScreen>
</template>

<style>
.sheet-entry {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
.sheet-entry-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
}
</style>
