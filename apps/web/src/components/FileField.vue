<script setup lang="ts">
import { useTemplateRef } from "vue";

/** A file picker in the app's own words; the browser's button and its "no file" text are not shown. */
defineOptions({ inheritAttrs: false });
const { choose = "Choose a file", chosen = "" } = defineProps<{
  choose?: string;
  /** What is chosen, said under the button. */
  chosen?: string | undefined;
}>();
const input = useTemplateRef<HTMLInputElement>("input");
defineExpose({
  clear() {
    if (input.value) input.value.value = "";
  },
});
</script>

<template>
  <span class="file-pick">
    <span class="file-face">
      <input
        ref="input"
        type="file"
        v-bind="$attrs"
      >
      <!-- Hidden from the field's name: the input says what it is and what it holds. -->
      <span
        class="btn line"
        aria-hidden="true"
      >{{ choose }}</span>
    </span>
    <span
      v-if="chosen"
      class="file-chosen"
      aria-hidden="true"
    >{{ chosen }}</span>
  </span>
</template>

<style>
.file-pick {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
  min-width: 0;
}
.file-face {
  display: grid;
  position: relative;
  max-width: 100%;
}
/* Lies over the face, so that a click, a drop and the focus are the browser's own. */
.file-face > input[type="file"] {
  position: absolute;
  inset: 0;
  z-index: 1;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 0;
  overflow: hidden;
  opacity: 0;
  cursor: pointer;
}
.file-face > input:focus-visible + .btn {
  outline: 3px solid var(--lantern-ink);
  outline-offset: 2px;
}
.file-face > input[aria-invalid="true"] + .btn {
  border-color: var(--harm);
  border-style: dashed;
}
.file-face > input:disabled {
  cursor: default;
}
.file-face > input:disabled + .btn {
  border-style: dashed;
  color: var(--soot);
}
.file-chosen {
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
