<script setup lang="ts">
import FileField from "../../components/FileField.vue";
import type { CharacterView } from "@hireling/shared";
import { computed, ref, useId } from "vue";
import { ApiError } from "../../admin/api";
import { tableApi, words } from "../api";
import { ownPicture } from "../sheet";
import { shrink } from "./picture";

const hintId = useId();

const { character, label } = defineProps<{ character: CharacterView; label: string }>();

const message = ref("");
const picture = computed(() => ownPicture(character.portrait));

async function remove() {
  message.value = "Removing the picture.";
  try {
    await tableApi.removePortrait(character.id);
    message.value = "Picture removed.";
  } catch (error) {
    message.value = words(error);
  }
}

async function upload(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  message.value = "Sending the picture.";
  try {
    const small = await shrink(file).catch(() => null);
    if (!small) {
      message.value = "That picture could not be read. Choose a PNG or JPEG.";
      return;
    }
    await tableApi.portrait(character.id, small);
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
      <span
        :id="hintId"
        class="hint"
        aria-hidden="true"
      >A photo or a drawing. Others at the table can see it.</span>
      <FileField
        accept="image/png,image/jpeg"
        choose="Choose a picture"
        :aria-describedby="hintId"
        @change="upload"
      />
    </label>
    <button
      v-if="picture"
      type="button"
      class="link"
      @click="remove"
    >
      Remove the picture
    </button>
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
