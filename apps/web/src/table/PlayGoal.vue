<script setup lang="ts">
import type { CharacterView } from "@hireling/shared";
import { computed, ref, useId, watch } from "vue";
import { RouterLink } from "vue-router";
import GoalActions from "./GoalActions.vue";
import { useSession } from "./session";
import { choiceBlocks, goalToPick, isGoalBlock, sameWords } from "./sheet";

/** One's own goal: read it, and for a sheet of one's own making say what it is this session. */
const { character } = defineProps<{ character: CharacterView }>();
const store = useSession();
/** The goal was changed here: what opened this can close again. */
const emit = defineEmits<{ changed: [] }>();
const id = useId();

/** More rows than this have their number typed instead of tapped. */
const MOST_BUTTONS = 20;

const goal = computed(() => store.definition?.goal);
const label = computed(() => goal.value?.label ?? "");
const premade = computed(() => character.origin === "imported");
const current = computed(() => character.goal);
const allowed = computed(() => premade.value && character.goalAllowed);
/** Ticked options of the goal block, which are not what was set for this session. */
const others = computed(() =>
  choiceBlocks(character)
    .filter(({ part }) => isGoalBlock(store.definition, part))
    .flatMap(({ choices }) => choices.filter((c) => c.kept && c.text !== current.value?.text).map((c) => c.text)),
);

/** The numbers that the table for this card value has a row for. */
const numbers = computed(() => {
  const field = goal.value?.field;
  const held = [field ? (character.fields[field] ?? []) : []].flat();
  const table = store.definition?.goalTables?.find(({ value }) => held.some((word) => sameWords(word, value)));
  const die = goal.value?.die ?? 0;
  return (table?.rows ?? [])
    .map((row) => row.roll)
    .filter((side) => side <= die)
    .sort((a, b) => a - b);
});
const tabled = computed(() => numbers.value.length > 0);
const tapped = computed(() => numbers.value.length <= MOST_BUTTONS);

const changing = ref(false);
const settable = computed(() => !premade.value && !current.value?.achieved);
const open = computed(() => settable.value && (!current.value || changing.value));
watch(
  () => current.value?.text,
  () => {
    changing.value = false;
    emit("changed");
  },
);
const roll = ref<string | number>("");
const typed = ref("");
const missing = ref("");
watch(roll, () => (missing.value = ""));

function useNumber() {
  const side = Number(roll.value);
  if (numbers.value.includes(side)) set({ roll: side });
  else missing.value = `The table has no row for ${side}. Roll again.`;
}

function set(what: { roll: number } | { text: string }) {
  const sent = store.send(
    { type: "goal.set", character: character.id, ...what },
    { done: `${label.value} set`, short: label.value },
  );
  if (!sent) return;
  changing.value = false;
  typed.value = "";
  roll.value = "";
}

const status = computed(() => {
  if (current.value?.achieved) {
    if (!premade.value) return "Achieved. A new one can be set next session.";
    if (allowed.value) return "Achieved. You may pick a new one.";
    return store.view?.hasGm ? "Achieved. The GM can allow a new one." : "Achieved.";
  }
  if (allowed.value) return "You may pick a new one.";
  return "";
});
</script>

<template>
  <div class="play-goal">
    <p
      v-if="current"
      class="written goal-text"
    >
      {{ current.text }}
    </p>
    <p
      v-else
      class="sub"
    >
      {{ premade ? "None picked yet." : "None for this session yet." }}
    </p>
    <p
      v-if="status"
      class="sub"
    >
      {{ status }}
    </p>
    <RouterLink
      v-if="premade && goalToPick(store.definition, character)"
      class="btn line"
      to="/choices"
    >
      Pick your {{ label }}
    </RouterLink>

    <fieldset
      v-if="open"
      class="goal-set"
      :disabled="!store.online"
    >
      <legend class="sr">
        Set your {{ label }}
      </legend>
      <template v-if="tabled && goal">
        <p :id="`${id}-roll`">
          Roll a d{{ goal.die }}, then {{ tapped ? "tap" : "enter" }} the number.
          {{ numbers.length < goal.die ? "Roll again if the table does not have it." : "" }}
        </p>
        <div
          v-if="tapped"
          class="goal-die"
          role="group"
          :aria-labelledby="`${id}-roll`"
        >
          <button
            v-for="side in numbers"
            :key="side"
            type="button"
            class="btn line"
            :disabled="store.waiting > 0"
            @click="set({ roll: side })"
          >
            {{ side }}
          </button>
        </div>
        <form
          v-else
          class="goal-form"
          @submit.prevent="useNumber"
        >
          <input
            v-model="roll"
            type="number"
            inputmode="numeric"
            min="1"
            :max="goal.die"
            required
            :aria-labelledby="`${id}-roll`"
          >
          <button
            type="submit"
            class="btn line"
            :disabled="store.waiting > 0"
          >
            Use this number
          </button>
          <p
            class="field-problem goal-missing"
            role="status"
          >
            {{ missing }}
          </p>
        </form>
      </template>
      <form
        class="goal-form"
        @submit.prevent="typed.trim() && set({ text: typed.trim() })"
      >
        <label class="field">
          {{ tabled ? "Or type it" : "Type it" }}
          <input
            v-model="typed"
            maxlength="1000"
          >
        </label>
        <button
          type="submit"
          class="btn line"
          :disabled="!typed.trim() || store.waiting > 0"
        >
          Set
        </button>
      </form>
      <button
        v-if="current"
        type="button"
        class="btn line"
        @click="changing = false"
      >
        Keep my {{ label }}
      </button>
    </fieldset>
    <button
      v-else-if="settable"
      type="button"
      class="btn line"
      :disabled="!store.online"
      @click="changing = true"
    >
      Change your {{ label }}
    </button>

    <div
      v-if="others.length"
      class="goal-sheet"
    >
      <h3>Ticked on your sheet</h3>
      <p
        v-for="text in others"
        :key="text"
        class="written"
      >
        {{ text }}
      </p>
    </div>

    <GoalActions
      v-if="!store.view?.hasGm"
      :character="character"
    />
    <p
      v-if="!store.online && (settable || !store.view?.hasGm)"
      class="sr"
    >
      Changing this needs a connection.
    </p>
  </div>
</template>

<style>
.play-goal {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  overflow-wrap: anywhere;
}
.goal-sheet {
  border-top: 1px solid var(--rule);
  padding-top: var(--space-2);
}
.goal-sheet h3 {
  margin: 0;
  color: var(--soot);
  font: var(--text-heading);
}
.goal-missing {
  flex-basis: 100%;
  margin: 0;
}
.goal-missing:empty {
  display: none;
}
.goal-set {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.goal-die {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(3rem, 1fr));
  gap: var(--space-2);
}
.goal-die .btn {
  min-width: 0;
  padding-inline: 0;
}
.goal-form {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2);
}
.goal-form > :first-child {
  flex: 1 1 10rem;
  min-width: 0;
}
</style>
