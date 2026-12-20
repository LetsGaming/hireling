<script setup lang="ts">
import { nextTick, ref, useTemplateRef, watch } from "vue";
import NameField from "./NameField.vue";

/** The player's name: asked for while this phone does not know it, and offered for change afterwards. */
const { problem = undefined } = defineProps<{ problem?: string | undefined }>();
const value = defineModel<string>({ required: true });
const asking = ref(!value.value.trim());
const root = useTemplateRef<HTMLElement>("root");
watch(
  () => problem,
  (next) => {
    if (next) asking.value = true;
  },
);

async function change() {
  asking.value = true;
  await nextTick();
  root.value?.querySelector("input")?.focus();
}
</script>

<template>
  <div ref="root">
    <NameField
      v-if="asking"
      v-model="value"
      label="Your name"
      field="player"
      autocomplete="nickname"
      :problem="problem"
    />
    <p
      v-else
      class="known-name"
    >
      <span>Your name: <b>{{ value }}</b></span>
      <button
        type="button"
        class="link"
        @click="change"
      >
        Change<span class="sr"> your name</span>
      </button>
    </p>
  </div>
</template>

<style>
.known-name {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  overflow-wrap: anywhere;
}
</style>
