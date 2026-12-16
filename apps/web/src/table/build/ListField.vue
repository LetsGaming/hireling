<script setup lang="ts">
import { useId } from "vue";
import { useDraft, useStepCommit } from "./drafts";
import { mirror } from "./mirror";

const hintId = useId();

/** A card field that holds several words. */
const { id, label, values, suggestions, save } = defineProps<{
  /** Names the draft of this field among all sheets. */
  id: string;
  label: string;
  values: string[];
  suggestions: string[];
  save: (values: string[]) => boolean;
}>();

const MAX_WORDS = 20;
const words = mirror(() => values);
const typed = useDraft(id);
const options = useId();

function send(next: string[]): boolean {
  if (!save(next)) return false;
  words.value = next;
  return true;
}

function add() {
  const typedWords = typed.value.split(",").map((word) => word.trim());
  const fresh = [...new Set(typedWords)].filter((word) => word && !words.value.includes(word));
  if (!fresh.length || send([...words.value, ...fresh].slice(0, MAX_WORDS))) typed.value = "";
}
useStepCommit(add);
</script>

<template>
  <div class="list-field">
    <form
      class="add-row"
      :data-list="label"
      @submit.prevent="add"
    >
      <label class="field">
        {{ label }}
        <span
          :id="hintId"
          class="hint"
          aria-hidden="true"
        >Separate several with commas.</span>
        <input
          v-model="typed"
          maxlength="120"
          :list="options"
          :aria-describedby="hintId"
        >
      </label>
      <datalist :id="options">
        <option
          v-for="word in suggestions"
          :key="word"
          :value="word"
        />
      </datalist>
      <button
        type="submit"
        class="btn line"
        :disabled="!typed.trim()"
      >
        Add<span class="sr">{{ ` to ${label}` }}</span>
      </button>
    </form>
    <ul
      v-if="words.length"
      :aria-label="label"
    >
      <li
        v-for="(word, index) in words"
        :key="word"
        class="sheet-entry-head"
      >
        <b>{{ word }}</b>
        <button
          type="button"
          class="link"
          @click="send(words.filter((_, i) => i !== index))"
        >
          Remove<span class="sr">{{ ` ${word}` }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>
