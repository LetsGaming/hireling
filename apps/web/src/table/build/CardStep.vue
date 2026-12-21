<script setup lang="ts">
import type { CharacterView, Command } from "@hireling/shared";
import { computed } from "vue";
import ListField from "./ListField.vue";
import PortraitField from "./PortraitField.vue";
import SavedField from "./SavedField.vue";
import { useSheetWriter } from "./writer";

/** Name, card, portrait and introduction of one character. */
const { character } = defineProps<{ character: CharacterView }>();
const sheet = useSheetWriter();

const MAX_TEXT = 4000;

const cardFields = computed(() => sheet.definition?.cardFields ?? []);
const written = computed(() => cardFields.value.filter((f) => f.kind === "text" || f.kind === "list"));
const pictureLabel = computed(() => cardFields.value.find((f) => f.kind === "image")?.label ?? "Portrait");
const introLabel = computed(() => cardFields.value.find((f) => f.kind === "intro")?.label ?? "Introduction");
const suggestions = computed(() => (sheet.definition?.keywords ?? []).map((k) => k.label));
/** The values that have a table of goals, offered on the field that picks it. */
const tabled = (field: string): string[] =>
  field === sheet.definition?.goal?.field ? (sheet.definition.goalTables ?? []).map((table) => table.value) : [];

const send = (command: Command, label: string): boolean =>
  sheet.send(command, { done: `${label} saved`, short: label });

const rename = (name: string) => send({ type: "character.name", character: character.id, name }, "Name");
const setField = (field: string, label: string, value: string | string[]) =>
  send({ type: "character.field", character: character.id, field, value }, label);
const setIntro = (text: string) => send({ type: "character.intro", character: character.id, text }, introLabel.value);
</script>

<template>
  <div class="form card-step">
    <SavedField
      label="Name"
      :value="character.name"
      :maxlength="60"
      required
      :save="rename"
    />
    <slot name="after-name" />
    <template
      v-for="field in written"
      :key="field.id"
    >
      <ListField
        v-if="field.kind === 'list'"
        :id="`${character.id} ${field.id}`"
        :label="field.label"
        :values="[character.fields[field.id] ?? []].flat()"
        :suggestions="[...new Set([...tabled(field.id), ...suggestions])]"
        :save="(value) => setField(field.id, field.label, value)"
      />
      <SavedField
        v-else
        :label="field.label"
        :value="[character.fields[field.id] ?? []].flat().join(', ')"
        :suggestions="tabled(field.id)"
        :save="(value) => setField(field.id, field.label, value)"
      />
    </template>
    <PortraitField
      :character="character"
      :label="pictureLabel"
    />
    <SavedField
      :label="introLabel"
      kind="area"
      :value="character.intro ?? ''"
      :maxlength="MAX_TEXT"
      hint="Others at the table can see this, unless you hide it in Settings."
      :save="setIntro"
    />
    <slot />
  </div>
</template>
