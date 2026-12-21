<script setup lang="ts">
import type { CharacterView } from "@hireling/shared";
import { computed, ref, useId, watch } from "vue";
import AppIcon from "../components/AppIcon.vue";
import { useSession } from "./session";

/** The goals a pre-made may pick from. A pick is final, so it takes a second tap. */
const { heading, choices, character, note = undefined } = defineProps<{
  heading: string;
  choices: { text: string; kept: boolean }[];
  character: CharacterView;
  note?: string | undefined;
}>();
const store = useSession();
const group = useId();

const label = computed(() => store.definition?.goal?.label ?? "");
const locked = computed(() => Boolean(character.goal) && !character.goalAllowed);
const done = (text: string) => Boolean(character.goalsAchieved?.includes(text));
const picked = ref<string>();
watch(
  () => [character.goal?.text, character.goalAllowed],
  () => (picked.value = undefined),
);
const asking = ref(false);
// A refused pick leaves the screen as it was.
watch(
  () => store.failed.length,
  (now, before) => {
    if (now > before) cancel();
  },
);
const busy = computed(() => store.waiting > 0);

const state = computed(() => {
  if (!locked.value) return `Pick one. It stays until it is achieved.`;
  const allows = (what: string) =>
    store.view?.hasGm ? `The GM can allow ${what}.` : `You can allow ${what} on your sheet.`;
  return character.goal?.achieved ? `Achieved. ${allows("a new one")}` : `Picked until achieved. ${allows("a change")}`;
});

function choose(text: string) {
  picked.value = text;
  asking.value = true;
}
function cancel() {
  picked.value = undefined;
  asking.value = false;
}
function confirm() {
  const text = picked.value;
  if (text === undefined) return;
  const command = { type: "goal.pick", character: character.id, text } as const;
  if (store.send(command, { done: `${label.value} picked`, short: label.value })) asking.value = false;
}
</script>

<template>
  <fieldset
    class="choice-block goal-pick"
    :disabled="!store.online"
  >
    <legend>{{ heading }}</legend>
    <p
      v-if="note"
      class="sub"
    >
      {{ note }}
    </p>
    <p class="sub">
      {{ state }}
    </p>
    <label
      v-for="(choice, index) in choices"
      :key="index"
      class="check choice-row"
    >
      <input
        type="radio"
        class="tick"
        :name="group"
        :checked="picked === undefined ? character.goal?.text === choice.text : picked === choice.text"
        :disabled="locked || busy || done(choice.text)"
        @change="choose(choice.text)"
      >
      <span class="written">{{ choice.text }}
        <span
          v-if="done(choice.text)"
          class="tag tone-ink"
        ><AppIcon
          name="ok"
          :size="16"
        />Done</span>
      </span>
    </label>
    <div
      v-if="asking && !locked"
      class="goal-confirm"
      role="group"
      :aria-label="`Pick this ${label}?`"
    >
      <p>Pick this {{ label }}? You cannot change it yourself.</p>
      <button
        type="button"
        class="btn primary"
        :disabled="busy"
        @click="confirm"
      >
        Pick it
      </button>
      <button
        type="button"
        class="btn line"
        @click="cancel"
      >
        Not yet
      </button>
    </div>
  </fieldset>
</template>

<style>
.goal-confirm {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.goal-confirm p {
  flex: 1 1 100%;
}
.goal-confirm button {
  flex: 1 1 8rem;
}
</style>
