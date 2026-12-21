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
const imported = computed(() => character.origin === "imported");
const allowable = computed(() => imported.value && held.value && !character.goalAllowed);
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
    v-if="open || allowable"
    class="goal-actions"
    :class="{ pair: imported }"
    role="group"
    :aria-label="`${label} of ${character.name}`"
  >
    <button
      v-if="open"
      type="button"
      class="btn line"
      :disabled="!store.online || store.waiting > 0 || Boolean(lacking)"
      @click="send('goal.achieve', `${label} achieved`)"
    >
      Achieved
    </button>
    <button
      v-if="allowable"
      type="button"
      class="btn line allow"
      :disabled="!store.online || store.waiting > 0"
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
  display: grid;
  gap: var(--space-2);
}
/* Side by side, each button keeps its own half, so that neither moves under a finger when the other goes. */
.goal-actions.pair {
  grid-template-columns: repeat(auto-fill, minmax(max(8rem, 40%), 1fr));
}
.goal-actions .allow {
  grid-column: -2;
}
.goal-actions > p {
  grid-column: 1 / -1;
  margin: 0;
}
</style>
