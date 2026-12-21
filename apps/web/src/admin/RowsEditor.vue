<script setup lang="ts">
import { inject, ref, nextTick } from "vue";
import { focusOn } from "./focus";
import { type Column, type Row, type Shape, TARGETS } from "./shapes";

const { fieldKey, label, shape, invalid } = defineProps<{
  fieldKey: string;
  label: string;
  shape: Shape;
  /** The name of the control that holds a problem, and the problem. */
  invalid: { at: string; problem: string } | null;
}>();

const rows = defineModel<Row[]>("rows", { required: true });
const root = ref<HTMLElement>();
const name = (index: number, column: string) => `${fieldKey}.${index}.${column}`;
const targets = inject(TARGETS, () => []);

/** What a column offers, keeping a current value that is not among them so it is never lost. */
function options(column: Column, current: string | undefined) {
  if (column.choices) return column.choices;
  if (!column.refers) return null;
  const offered = targets(column.refers);
  if (offered.length === 0) return null;
  const known = offered.some(([id]) => id === current);
  return [["", "Choose"] as const, ...(current && !known ? [[current, current] as const] : []), ...offered];
}

async function add() {
  // A choice starts on its first value, so a new row never shows an empty box.
  const row = Object.fromEntries(shape.columns.map((c) => [c.key, c.choices?.[0]?.[0] ?? ""]));
  rows.value = [...rows.value, row];
  // The new rows come back through the parent, a tick later.
  await nextTick();
  await focusOn(`[data-row="${rows.value.length - 1}"] :is(input, select)`, root.value);
}

async function drop(index: number) {
  rows.value = rows.value.filter((_, at) => at !== index);
  await focusOn("[data-add]", root.value);
}
</script>

<template>
  <fieldset
    ref="root"
    class="rows"
  >
    <legend>{{ label }}</legend>
    <p
      v-if="!rows.length"
      class="hint"
    >
      None.
    </p>
    <div
      v-for="(row, index) in rows"
      :key="index"
      :data-row="index"
      class="row"
    >
      <label
        v-for="column in shape.columns"
        :key="column.key"
        class="field"
      >
        {{ column.label }}{{ column.optional ? " (may be empty)" : "" }}
        <select
          v-if="options(column, row[column.key])"
          v-model="row[column.key]"
          :name="name(index, column.key)"
          :aria-invalid="invalid?.at === name(index, column.key) || undefined"
        >
          <option
            v-for="[value, text] in options(column, row[column.key])"
            :key="value"
            :value="value"
          >{{ text }}</option>
        </select>
        <textarea
          v-else-if="column.long"
          v-model="row[column.key]"
          :name="name(index, column.key)"
          :aria-invalid="invalid?.at === name(index, column.key) || undefined"
          rows="3"
        />
        <input
          v-else
          v-model="row[column.key]"
          :name="name(index, column.key)"
          :inputmode="column.type === 'number' ? 'numeric' : undefined"
          :aria-invalid="invalid?.at === name(index, column.key) || undefined"
          autocapitalize="off"
          spellcheck="false"
        >
        <span
          v-if="invalid?.at === name(index, column.key)"
          class="field-problem"
          role="alert"
        >{{ invalid.problem }}</span>
      </label>
      <button
        type="button"
        class="link"
        @click="drop(index)"
      >
        Remove {{ shape.item }} {{ index + 1 }}
      </button>
    </div>
    <button
      type="button"
      class="btn line"
      data-add
      @click="add"
    >
      Add {{ shape.item }}
    </button>
  </fieldset>
</template>

<style>
.rows {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-3);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.rows legend {
  margin-bottom: var(--space-1);
  padding: 0;
  font-weight: 500;
}
.row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2) var(--space-3);
  width: 100%;
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--rule);
}
.row > .field {
  flex: 1 1 9rem;
}
</style>
