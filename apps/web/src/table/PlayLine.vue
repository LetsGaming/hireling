<script setup lang="ts">
import { RouterLink } from "vue-router";
import AppIcon from "../components/AppIcon.vue";

/** One line under the pools that opens what it names: a screen of its own, or a panel. */
const { label, words, to = undefined } = defineProps<{ label: string; words: string; to?: string | undefined }>();
const emit = defineEmits<{ open: [] }>();
</script>

<template>
  <component
    :is="to ? RouterLink : 'button'"
    class="play-line"
    v-bind="to ? { to } : { type: 'button' }"
    @click="to ? undefined : emit('open')"
  >
    <span class="play-line-label">{{ label }}</span>
    <span class="play-line-words">{{ words }}</span>
    <AppIcon
      name="go"
      :size="16"
    />
  </component>
</template>

<style>
.play-line {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  min-height: 2.75rem;
  padding: 0;
  color: inherit;
  text-align: left;
  text-decoration: none;
  background: none;
  border: 0;
  border-bottom: 1px solid var(--rule);
}
/* As wide as its word, so that a long one like "Objective" stays whole. */
.play-line-label {
  flex: 0 0 auto;
  min-width: 3rem;
  max-width: 45%;
  color: var(--soot);
  font-size: 1rem;
}
/* Two lines here; all of it where the line leads. */
.play-line-words {
  flex: 1;
  min-width: 0;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  font-family: var(--font-serif);
  line-height: 1.25;
  overflow-wrap: anywhere;
}
.play-line > .icon {
  flex: none;
}
/* Enlarged text: the label takes a line, so that no word of the rest is split. */
@media (max-width: 19em) {
  .play-line {
    flex-wrap: wrap;
    row-gap: 0;
  }
  .play-line-label {
    flex-basis: 100%;
    max-width: none;
  }
}
</style>
