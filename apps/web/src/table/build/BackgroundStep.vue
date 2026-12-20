<script setup lang="ts">
import type { BackgroundSection, CharacterView } from "@hireling/shared";
import { nextTick, ref, useTemplateRef } from "vue";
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

/** Of another's blocks with options only the picked ones are here, so only the owner changes or removes them. */
const fixed = (section: BackgroundSection) => Boolean(section.choices) && !character.mine;

/** Absent when this viewer may not see it; a list sent from here would then wipe it. */
const sections = mirror(() => character.background ?? []);
const heading = useDraft(`${character.id} heading`);
const text = useDraft(`${character.id} text`);

function write(next: BackgroundSection[]): boolean {
  const command = { type: "character.background", character: character.id, sections: next } as const;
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
        <b>{{ section.heading }}</b>: only its player picks and changes this.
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
      <p
        v-else-if="!fixed(section)"
        class="sub"
      >
        The options of this block are picked under Choices.
      </p>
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
