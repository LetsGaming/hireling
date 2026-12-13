<script setup lang="ts">
import { ref } from "vue";
import AppIcon from "../components/AppIcon.vue";
import { adminApi } from "./api";
import { focusOn } from "./focus";

const { jobId, page, gm, playerEdition } = defineProps<{
  jobId: string;
  page: number;
  /** A GM-only entry the reviewer has opened. */
  gm: boolean;
  playerEdition: boolean;
}>();

const root = ref<HTMLElement>();
const asking = ref(false);

async function ask(value: boolean) {
  asking.value = value;
  await focusOn("[data-safe]", root.value);
}
</script>

<template>
  <div
    ref="root"
    class="book"
  >
    <a
      v-if="gm || playerEdition"
      class="link"
      :href="adminApi.bookUrl(jobId, page, gm ? undefined : 'players')"
      target="_blank"
      rel="noopener"
    ><AppIcon
      name="external"
      :size="18"
    />Open PDF page {{ page }} in the book (new tab)</a>
    <template v-else-if="asking">
      <p>There is no copy of this book for players. The full file contains the GM chapters.</p>
      <div class="actions">
        <a
          class="link"
          :href="adminApi.bookUrl(jobId, page)"
          target="_blank"
          rel="noopener"
        ><AppIcon
          name="external"
          :size="18"
        />Open page {{ page }} of the full book anyway (new tab)</a>
        <button
          type="button"
          class="btn line"
          data-safe
          @click="ask(false)"
        >
          Keep it closed
        </button>
      </div>
    </template>
    <div
      v-else
      class="actions"
    >
      <button
        type="button"
        class="link"
        data-safe
        @click="ask(true)"
      >
        Open the full book
      </button>
    </div>
  </div>
</template>

<style>
.book {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-3);
}
</style>
