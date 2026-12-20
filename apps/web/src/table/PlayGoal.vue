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
const id = useId();

/** A die with more sides than this has the number typed instead of tapped. */
const MOST_BUTTONS = 20;

const goal = computed(() => store.definition?.goal);
const label = computed(() => goal.value?.label ?? "");
const premade = computed(() => character.origin === "imported");
const current = computed(() => character.goal);
const allowed = computed(() => premade.value && character.goalAllowed);
/** Ticked options of the goal block beside the current goal. */
const others = computed(() =>
  choiceBlocks(character)
    .filter(({ part }) => isGoalBlock(store.definition, part))
    .flatMap(({ choices }) => choices.filter((c) => c.kept && c.text !== current.value?.text).map((c) => c.text)),
);

const tabled = computed(() => {
  const field = goal.value?.field;
  const held = [field ? (character.fields[field] ?? []) : []].flat();
  return Boolean(store.definition?.goalTables?.some(({ value }) => held.some((word) => sameWords(word, value))));
});

const changing = ref(false);
const settable = computed(() => !premade.value && !current.value?.achieved);
const open = computed(() => settable.value && (!current.value || changing.value));
watch(
  () => current.value?.text,
  () => (changing.value = false),
);
const roll = ref<string | number>("");
const typed = ref("");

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
  <section
    class="play-goal"
    :aria-labelledby="id"
  >
    <h2 :id="id">
      {{ label }}
    </h2>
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
      v-for="text in others"
      :key="text"
      class="written"
    >
      {{ text }}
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
          Roll a d{{ goal.die }}, then {{ goal.die > MOST_BUTTONS ? "enter" : "tap" }} the number.
        </p>
        <div
          v-if="goal.die <= MOST_BUTTONS"
          class="goal-die"
          role="group"
          :aria-labelledby="`${id}-roll`"
        >
          <button
            v-for="side in goal.die"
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
          @submit.prevent="set({ roll: Number(roll) })"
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

    <GoalActions
      v-if="!store.view?.hasGm"
      :character="character"
    />
    <p
      v-if="!store.online && (settable || !store.view?.hasGm)"
      class="sub"
    >
      Changing this needs a connection.
    </p>
  </section>
</template>

<style>
.play-goal {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  margin-block: var(--space-2);
  overflow-wrap: anywhere;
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
