<script setup lang="ts">
import type { CharacterView } from "@hireling/shared";
import { computed, ref } from "vue";
import { ApiError } from "../../admin/api";
import { tableApi, words } from "../api";
import { ownPicture } from "../sheet";

const { character, label } = defineProps<{ character: CharacterView; label: string }>();

const MAX_BYTES = 2 * 1024 * 1024;
const message = ref("");
const picture = computed(() => ownPicture(character.portrait));

async function upload(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  if (file.size > MAX_BYTES) return void (message.value = "That picture is larger than 2 MB.");
  message.value = "Sending the picture.";
  try {
    await tableApi.portrait(character.id, file);
    message.value = "Picture saved.";
  } catch (error) {
    message.value =
      error instanceof ApiError && error.status === 404 ? "This server does not take pictures." : words(error);
  } finally {
    // Choosing the same file again has to be noticed.
    input.value = "";
  }
}
</script>

<template>
  <div class="portrait-field">
    <img
      v-if="picture"
      class="portrait"
      :src="picture"
      :alt="`Portrait of ${character.name}`"
    >
    <label class="field">
      {{ label }}
      <span class="hint">A PNG or JPEG up to 2 MB. Others at the table can see it.</span>
      <input
        type="file"
        accept="image/png,image/jpeg"
        @change="upload"
      >
    </label>
    <p role="status">
      {{ message }}
    </p>
  </div>
</template>

<style>
.portrait-field {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}
.portrait-field .field {
  flex: 1 1 10rem;
}
.portrait-field p {
  flex-basis: 100%;
}
</style>
