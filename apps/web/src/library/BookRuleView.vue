<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { ApiError } from "../admin/api";
import AppScreen from "../components/AppScreen.vue";
import BackButton from "../components/BackButton.vue";
import GmSeal from "../components/GmSeal.vue";
import { words } from "../table/api";
import RuleArticle from "../table/RuleArticle.vue";
import type { RuleView } from "../table/rules";
import { bookPath, entryPath, libraryApi, picturePath } from "./api";
import ChaptersWarning from "./ChaptersWarning.vue";
import { useBook } from "./useBook";
import { warned } from "./warning";

const route = useRoute();
const system = computed(() => String(route.params["system"] ?? ""));
const id = computed(() => String(route.params["id"] ?? ""));
const { book } = useBook(() => system.value);

const entry = ref<RuleView | null>(null);
const problem = ref("");
/** No such entry among what the reader has asked to see. */
const absent = ref(false);
const link = (other: string) => entryPath(system.value, other);
const picture = (held: string) => picturePath(system.value, held);

let latest = 0;
async function load() {
  const turn = ++latest;
  // The screen is being left.
  if (!id.value) return;
  if (entry.value?.id !== id.value) entry.value = null;
  problem.value = "";
  absent.value = false;
  try {
    const found = await libraryApi.entry(system.value, id.value);
    if (turn === latest) entry.value = found;
  } catch (error) {
    if (turn !== latest) return;
    if (error instanceof ApiError && error.status === 404) absent.value = true;
    else problem.value = words(error);
  }
}
watch([system, id, () => warned(system.value)], load, { immediate: true });
</script>

<template>
  <AppScreen
    :title="entry?.title ?? 'Rule'"
    :subtitle="book?.name"
    :loaded="Boolean(entry) || absent || Boolean(problem)"
    long-title
  >
    <template #back>
      <BackButton :home="bookPath(system)" />
    </template>
    <template #wait>
      <p
        class="table-notice sub"
        role="status"
      >
        Loading the rule.
      </p>
    </template>

    <div
      v-if="problem"
      class="table-notice"
    >
      <p role="alert">
        {{ problem }}
      </p>
      <button
        type="button"
        class="btn line"
        @click="load"
      >
        Try again
      </button>
    </div>
    <template v-else-if="absent">
      <ChaptersWarning
        v-if="!warned(system)"
        :system="system"
      >
        This entry may be in a hidden chapter.
      </ChaptersWarning>
      <div class="table-notice">
        <p v-if="warned(system)">
          This rulebook has no entry at that address.
        </p>
        <RouterLink
          class="btn line"
          :to="bookPath(system)"
        >
          Search this book
        </RouterLink>
      </div>
    </template>
    <RuleArticle
      v-else-if="entry"
      :entry="entry"
      :link="link"
      :picture="picture"
      :attribution="book?.attribution"
    >
      <template
        v-if="entry.audience === 'gm'"
        #head
      >
        <span><GmSeal /></span>
      </template>
    </RuleArticle>
  </AppScreen>
</template>
