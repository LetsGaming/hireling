<script setup lang="ts">
import type { CharacterView } from "@hireling/shared";
import { computed } from "vue";
import { useSession } from "./session";

/** What the GM decides about a goal, or its owner at a table without one. */
const { character } = defineProps<{ character: CharacterView }>();
const store = useSession();
const label = computed(() => store.definition?.goal?.label ?? "");

/** Whether there is a goal, and one still to be achieved; a GM may know this without its words. */
const held = computed(() => Boolean(character.goal) || (character.goalHidden ?? "none") !== "none");
const open = computed(() =>
  character.goal ? !character.goal.achieved : character.goalHidden === "set",
);
/** The pool a goal pays, where this character does not hold it yet. */
const lacking = computed(() => {
  const id = store.definition?.goal?.pool;
  const pool = store.definition?.pools.find((p) => p.id === id);
  const held = pool?.scope === "entity" ? character.pools : store.view?.sharedPools;
  return pool && !held?.[pool.id] ? pool.label : undefined;
});

const send = (type: "goal.achieve" | "goal.allow", done: string) =>
  store.send({ type, character: character.id }, { done, short: label.value });
</script>

<template>
  <div
    class="goal-actions"
    role="group"
    :aria-label="`${label} of ${character.name}`"
  >
    <button
      type="button"
      class="btn line"
      :disabled="!store.online || store.waiting > 0 || !open || Boolean(lacking)"
      @click="send('goal.achieve', `${label} achieved`)"
    >
      Achieved
    </button>
    <button
      v-if="character.origin === 'imported'"
      type="button"
      class="btn line"
      :disabled="!store.online || store.waiting > 0 || !held || character.goalAllowed"
      @click="send('goal.allow', `New ${label} allowed`)"
    >
      Allow a new one
    </button>
    <p
      v-if="open && lacking"
      class="sub"
    >
      {{ lacking }} has no maximum here yet, so nothing could be paid. Set it first.
    </p>
  </div>
</template>

<style>
.goal-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.goal-actions > * {
  flex: 1 1 8rem;
}
.goal-actions > p {
  flex-basis: 100%;
  margin: 0;
}
</style>
