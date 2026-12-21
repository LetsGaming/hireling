<script setup lang="ts">
import type { BackgroundSection, CharacterView } from "@hireling/shared";
import { computed, nextTick, ref, useTemplateRef } from "vue";
import { picksGoal, withoutOptionText } from "../sheet";
import SavedField from "./SavedField.vue";
import { useDraft, useStepCommit } from "./drafts";
import { mirror } from "./mirror";
import { useSheetWriter } from "./writer";

/** The written background of one character. */
const { character } = defineProps<{ character: CharacterView }>();
const sheet = useSheetWriter();

const MAX_TEXT = 4000;
const MAX_SECTIONS = 20;
const HEADING = "Background";

const MAX_OPTIONS = 20;
const OPTIONS_HEADING = "Options";

/**
 * Of another's blocks with options only the picked ones are here, so only the owner changes or removes them.
 * A pre-made's goals stay as they came.
 */
const fixed = (section: BackgroundSection) =>
  Boolean(section.choices) && (!character.mine || picksGoal(sheet.definition, character, section));
/** A pre-made sheet brings its own options. */
const adds = computed(() => character.mine && character.origin !== "imported");

/** Absent when this viewer may not see it; a list sent from here would then wipe it. */
const sections = mirror(() => character.background ?? []);
const heading = useDraft(`${character.id} heading`);
const text = useDraft(`${character.id} text`);

function write(next: BackgroundSection[]): boolean {
  const command = { type: "character.background", character: character.id, sections: withoutOptionText(next) } as const;
  if (!sheet.send(command, { done: `${HEADING} saved`, short: HEADING })) return false;
  sections.value = next;
  return true;
}
const change = (index: number, part: "heading" | "text", value: string) =>
  write(sections.value.map((section, i) => (i === index ? { ...section, [part]: value } : section)));

/** The section about to be removed, waiting for a yes. */
const removing = ref<number>();
const root = useTemplateRef<HTMLElement>("root");

async function ask(index: number) {
  removing.value = index;
  await nextTick();
  root.value?.querySelector<HTMLElement>("[data-keep]")?.focus();
}

function remove(index: number) {
  if (write(sections.value.filter((_, i) => i !== index))) removing.value = undefined;
}

function add() {
  const title = heading.value.trim();
  const body = text.value.trim();
  if (!title && !body) return;
  if (write([...sections.value, { heading: title || HEADING, text: body }])) heading.value = text.value = "";
}
useStepCommit(add);

const optionsHeading = useDraft(`${character.id} options heading`);
const optionLines = useDraft(`${character.id} options lines`);
const optionsPick = useDraft(`${character.id} options pick`);
const MAX_OPTION = 1000;
const options = computed(() =>
  optionLines.value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean),
);
const tooLong = computed(() => options.value.some((line) => line.length > MAX_OPTION));
const optionProblem = computed(() => {
  if (options.value.length > MAX_OPTIONS) return `At most ${MAX_OPTIONS} options.`;
  return tooLong.value ? `Keep each option to ${MAX_OPTION} characters or fewer.` : "";
});

function addOptions() {
  if (!options.value.length || optionProblem.value || sections.value.length >= MAX_SECTIONS) return;
  const choose = Math.min(Math.max(Math.trunc(Number(optionsPick.value)) || 1, 1), options.value.length);
  const block = {
    heading: optionsHeading.value.trim() || OPTIONS_HEADING,
    text: "",
    choices: options.value.map((text) => ({ text, kept: false })),
    choose,
    // One to pick is offered as radio buttons.
    ...(choose === 1 ? { most: 1 } : {}),
  };
  if (write([...sections.value, block])) optionsHeading.value = optionLines.value = optionsPick.value = "";
}
useStepCommit(addOptions);
</script>

<template>
  <section
    v-if="character.background"
    ref="root"
    class="form"
    aria-labelledby="background"
  >
    <div>
      <h2 id="background">
        {{ HEADING }}
      </h2>
      <p class="sub">
        Read by the owner, and by a GM unless the sheet keeps a part from the GM. Of options, others read the picked ones only.
      </p>
    </div>
    <fieldset
      v-for="(section, index) in sections"
      :key="index"
      class="background-section"
    >
      <legend class="sr">
        {{ `Section ${index + 1}` }}
      </legend>
      <p
        v-if="fixed(section)"
        class="sub"
      >
        <b>{{ section.heading }}</b>: {{ character.mine ? "came with this sheet." : "only its player picks and changes this." }}
      </p>
      <SavedField
        v-else
        label="Heading"
        :value="section.heading"
        required
        :save="(value) => change(index, 'heading', value)"
      />
      <SavedField
        v-if="!section.choices"
        label="Text"
        kind="area"
        :value="section.text"
        :maxlength="MAX_TEXT"
        :save="(value) => change(index, 'text', value)"
      />
      <template v-else-if="!fixed(section) || picksGoal(sheet.definition, character, section)">
        <ul class="background-options">
          <li
            v-for="(choice, at) in section.choices"
            :key="at"
            class="written"
          >
            {{ choice.text }}
          </li>
        </ul>
        <p class="sub">
          The options of this block are picked under Choices.
        </p>
      </template>
      <div
        v-if="removing === index && !fixed(section)"
        class="section-confirm"
        role="group"
        :aria-label="`Remove ${section.heading}?`"
      >
        <p>Remove the section {{ section.heading }} and its text?</p>
        <button
          type="button"
          class="btn destructive"
          @click="remove(index)"
        >
          Remove
        </button>
        <button
          type="button"
          class="btn line"
          data-keep
          @click="removing = undefined"
        >
          Keep it
        </button>
      </div>
      <button
        v-else-if="!fixed(section)"
        type="button"
        class="link"
        @click="ask(index)"
      >
        Remove<span class="sr">{{ ` section ${section.heading}` }}</span>
      </button>
    </fieldset>
    <form
      v-if="sections.length < MAX_SECTIONS"
      class="form"
      data-add="background"
      @submit.prevent="add"
    >
      <label class="field">
        New heading
        <input
          v-model="heading"
          maxlength="120"
        >
      </label>
      <label class="field">
        New text
        <textarea
          v-model="text"
          rows="4"
          :maxlength="MAX_TEXT"
        />
      </label>
      <button
        type="submit"
        class="btn line"
        :disabled="!(heading.trim() || text.trim())"
      >
        Add section
      </button>
    </form>
    <form
      v-if="adds && sections.length < MAX_SECTIONS"
      class="form"
      data-add="options"
      @submit.prevent="addOptions"
    >
      <h3>A block with options</h3>
      <label class="field">
        Heading of the options
        <input
          v-model="optionsHeading"
          maxlength="120"
        >
      </label>
      <label class="field">
        Options, one on each line
        <textarea
          v-model="optionLines"
          rows="4"
        />
      </label>
      <label class="field">
        How many to pick
        <input
          v-model="optionsPick"
          type="number"
          inputmode="numeric"
          min="1"
          :max="MAX_OPTIONS"
          placeholder="1"
        >
      </label>
      <p
        v-if="optionProblem"
        class="field-problem"
        role="alert"
      >
        {{ optionProblem }}
      </p>
      <button
        type="submit"
        class="btn line"
        :disabled="!options.length || Boolean(optionProblem)"
      >
        Add options
      </button>
    </form>
  </section>
</template>

<style>
.section-confirm {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.section-confirm p {
  flex: 1 1 100%;
}
.background-options {
  margin: 0;
  padding-left: var(--space-4);
}
.background-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  margin: 0;
  padding: 0 0 var(--space-2);
  border: 0;
  border-bottom: 1px solid var(--rule);
}
</style>
