<script setup lang="ts">
import { ref } from "vue";
import { adminApi } from "./api";
import type { ReviewEntry } from "./entries";
import { focusOn } from "./focus";

const { jobId, entry, busy, remove } = defineProps<{
  jobId: string;
  entry: ReviewEntry;
  busy: boolean;
  remove: (picture: string) => Promise<boolean>;
}>();

const root = ref<HTMLElement>();
const asking = ref("");

async function ask(picture: string) {
  asking.value = picture;
  await focusOn("[data-safe]", root.value);
}

async function keep(picture: string) {
  asking.value = "";
  await focusOn(`[data-remove="${picture}"]`, root.value);
}

async function confirm(picture: string) {
  if (await remove(picture)) asking.value = "";
}
</script>

<template>
  <section
    ref="root"
    class="entry-pictures"
    aria-label="Pictures"
  >
    <h3>Pictures</h3>
    <ul>
      <li
        v-for="(picture, at) in entry.pictures"
        :key="picture.id"
      >
        <img
          :src="adminApi.pictureUrl(jobId, picture.id)"
          :width="picture.width"
          :height="picture.height"
          :alt="`Picture ${at + 1} of this entry, from PDF page ${picture.page}`"
          loading="lazy"
        >
        <template v-if="asking === picture.id">
          <p>Remove this picture? Only importing the book again brings it back.</p>
          <div class="actions">
            <button
              type="button"
              class="btn primary"
              :disabled="busy"
              @click="confirm(picture.id)"
            >
              Remove it
            </button>
            <button
              type="button"
              class="btn line"
              data-safe
              @click="keep(picture.id)"
            >
              Keep it
            </button>
          </div>
        </template>
        <button
          v-else
          type="button"
          class="btn line"
          :data-remove="picture.id"
          :disabled="busy"
          @click="ask(picture.id)"
        >
          Remove picture {{ at + 1 }}
        </button>
      </li>
    </ul>
  </section>
</template>

<style>
.entry-pictures {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}
.entry-pictures ul {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: var(--space-4);
  margin: 0;
  padding: 0;
  list-style: none;
}
.entry-pictures li {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  max-width: min(16rem, 100%);
}
.entry-pictures img {
  max-width: 100%;
  height: auto;
  border: 1px solid var(--rule);
}
</style>
