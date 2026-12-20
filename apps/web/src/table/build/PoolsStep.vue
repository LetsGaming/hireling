<script setup lang="ts">
import { calculate, type CharacterView, type Command, type PublicDefinition } from "@hireling/shared";
import { computed, ref, watch } from "vue";
import { useDraft, useStepCommit } from "./drafts";
import ReadRule from "./ReadRule.vue";
import SavedField from "./SavedField.vue";
import { mirror } from "./mirror";
import { useSheetWriter } from "./writer";

/** Which pools a character has, and how far each one goes. */
const { character } = defineProps<{ character: CharacterView }>();
const sheet = useSheetWriter();

type Pool = PublicDefinition["pools"][number];
const pools = computed(() => sheet.definition?.pools.filter((p) => p.scope === "entity") ?? []);
const held = mirror(() => character.pools);
/** The pools the book does not name. */
const own = computed(() =>
  Object.entries(held.value).flatMap(([id, { label, max }]) => (label === undefined ? [] : [{ id, label, max }])),
);

const MAX = 999;
/** What the system's formula gives as the maximum, where it has one and the sheet holds what it reads. */
function calculated(pool: string): number | undefined {
  const formula = sheet.definition?.derived?.find((d) => d.pool === pool)?.formula;
  const max = formula && calculate(formula, character);
  return max !== undefined && max >= 1 && max <= MAX ? max : undefined;
}
const name = useDraft(`${character.id} pool`);
const most = useDraft(`${character.id} pool max`);
const refused = ref("");
watch(name, () => (refused.value = ""));
function add() {
  const label = name.value.trim();
  const max = Number(String(most.value).trim());
  refused.value = "";
  if (!label && !String(most.value).trim()) return;
  if (!label) refused.value = "Give the pool a name.";
  else if (!Number.isInteger(max) || max < 1 || max > MAX) refused.value = `A maximum is 1 to ${MAX}.`;
  if (refused.value) return;
  const command = { type: "pool.add", character: character.id, label, max } as const;
  if (sheet.send(command, { done: `${label} added`, short: label })) name.value = most.value = "";
}
useStepCommit(add);

function setMax(pool: Pick<Pool, "id" | "label" | "role" | "start">, max: number): boolean {
  if (!sheet.online) return false;
  const before = held.value[pool.id];
  const commands: Command[] = [{ type: "pool.max", character: character.id, pool: pool.id, max }];
  const startsFull = (pool.start ?? (pool.role === "harm" ? "empty" : "full")) === "full";
  // The server starts a new pool where the definition says, and keeps the value of one that grows.
  let value = before ? Math.min(before.value, max) : startsFull ? max : 0;
  if (startsFull && before && before.value === before.max && max > value) {
    const target = { kind: "character", id: character.id } as const;
    commands.push({ type: "pool.change", target, pool: pool.id, delta: max - value });
    value = max;
  }
  sheet.sendAll(commands, { done: `${pool.label} maximum now ${max}`, short: pool.label });
  held.value = { ...held.value, [pool.id]: { value, max } };
  return true;
}

function remove(pool: { id: string; label: string }) {
  const label = { done: `${pool.label} taken off the sheet`, short: pool.label };
  if (!sheet.send({ type: "pool.remove", character: character.id, pool: pool.id }, label)) return;
  held.value = Object.fromEntries(Object.entries(held.value).filter(([id]) => id !== pool.id));
}
</script>

<template>
  <p class="sub">
    Set a maximum for each pool this character uses. Remove the ones it does not use.
  </p>
  <ul class="pool-settings">
    <li
      v-for="pool in pools"
      :key="pool.id"
      class="pool-setting"
      :data-pool="pool.id"
    >
      <SavedField
        :label="`${pool.label}, maximum`"
        kind="number"
        :min="1"
        :value="String(held[pool.id]?.max ?? '')"
        :hint="held[pool.id] ? undefined : 'Not on this sheet. Enter a maximum to add it.'"
        :save="(value) => setMax(pool, Number(value))"
      />
      <ReadRule
        :entry="pool.ruleEntry"
        :label="pool.label"
      />
      <button
        v-if="calculated(pool.id) !== undefined && calculated(pool.id) !== held[pool.id]?.max"
        type="button"
        class="link"
        :disabled="!sheet.online"
        @click="setMax(pool, calculated(pool.id) ?? 0)"
      >
        Use calculated ({{ calculated(pool.id) }})<span class="sr">{{ ` for ${pool.label}` }}</span>
      </button>
      <button
        v-if="held[pool.id]"
        type="button"
        class="link"
        :disabled="!sheet.online"
        @click="remove(pool)"
      >
        Remove<span class="sr">{{ ` ${pool.label}` }}</span>
      </button>
    </li>
    <li
      v-for="pool in own"
      :key="pool.id"
      class="pool-setting"
      :data-pool="pool.id"
    >
      <SavedField
        :label="`${pool.label}, maximum`"
        kind="number"
        :min="1"
        :value="String(pool.max)"
        :save="(value) => setMax({ id: pool.id, label: pool.label, role: 'own' }, Number(value))"
      />
      <button
        type="button"
        class="link"
        :disabled="!sheet.online"
        @click="remove(pool)"
      >
        Remove<span class="sr">{{ ` ${pool.label}` }}</span>
      </button>
    </li>
  </ul>
  <form
    class="add-row"
    data-add="pool"
    @submit.prevent="add"
  >
    <label class="field">
      Own pool, name
      <input
        v-model="name"
        maxlength="120"
      >
    </label>
    <label class="field own-max">
      Maximum
      <input
        v-model="most"
        inputmode="numeric"
        maxlength="3"
      >
    </label>
    <button
      type="submit"
      class="btn line"
      :disabled="!sheet.online || !name.trim() || !String(most).trim()"
    >
      Add pool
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
.pool-setting {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
.add-row .own-max {
  flex: 0 1 6rem;
}
.pool-setting .field {
  flex: 1 1 9rem;
}
</style>
