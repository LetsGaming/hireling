<script setup lang="ts">
import { computed, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";
import AppIcon from "../components/AppIcon.vue";
import AppScreen from "../components/AppScreen.vue";
import LicenceNotice from "../components/LicenceNotice.vue";
import ScreenDock from "../components/ScreenDock.vue";
import RuleHits from "../table/RuleHits.vue";
import RuleContents from "../table/RuleContents.vue";
import RuleSearchField from "../table/RuleSearchField.vue";
import { useContents } from "../table/useContents";
import { useRuleSearch } from "../table/useRuleSearch";
import { bookPath, entryPath, libraryApi, picturePath } from "./api";
import ChaptersWarning from "./ChaptersWarning.vue";
import { useBook } from "./useBook";
import { warned } from "./warning";

const route = useRoute();
/** Kept while the screen is left, so that nothing is asked about an empty book. */
let last = "";
const system = computed(() => (last = String(route.params["system"] ?? last)));

const { book, unknown, failed, load } = useBook(() => system.value);
const { asked, query, hits, problem, reload, stale, missing, announcement } = useRuleSearch({
  here: () => bookPath(system.value),
  find: (q) => libraryApi.search(system.value, q),
});
watch(
  () => warned(system.value),
  () => void reload(),
);
const {
  contents,
  failed: unread,
  load: readContents,
} = useContents(
  () => (system.value ? `library ${system.value} ${warned(system.value)}` : ""),
  () => libraryApi.contents(system.value),
);
const link = (id: string) => entryPath(system.value, id);
const picture = (id: string) => picturePath(system.value, id);
const trouble = computed(() => failed.value || problem.value || unread.value);
const empty = computed(() => contents.value && !contents.value.sections.length && !contents.value.terms.length);

function again() {
  void load();
  void reload();
  void readContents();
}
</script>

<template>
  <AppScreen
    :title="book?.name ?? 'Rulebook'"
    :announcement="announcement"
    long-title
  >
    <template #back>
      <RouterLink
        class="iconlink"
        to="/"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">Back to the start page</span>
      </RouterLink>
    </template>

    <div
      v-if="unknown"
      class="table-notice"
    >
      <p>There is no rulebook at that address.</p>
      <RouterLink
        class="btn line"
        to="/"
      >
        Choose a rulebook
      </RouterLink>
    </div>
    <template v-else>
      <RuleSearchField v-model="query" />
      <ChaptersWarning
        v-if="!warned(system)"
        :system="system"
      />
      <div
        v-if="trouble"
        class="table-notice"
      >
        <p role="alert">
          {{ trouble }}
        </p>
        <button
          type="button"
          class="btn line"
          @click="again"
        >
          Try again
        </button>
      </div>
      <div
        v-else-if="missing"
        class="table-notice"
      >
        <p>No rule by the name "{{ asked() }}". Try a shorter word.</p>
        <button
          type="button"
          class="btn line"
          @click="query = ''"
        >
          Clear the search and browse
        </button>
      </div>
      <p
        v-else-if="asked() && stale"
        class="table-notice sub"
        role="status"
      >
        Searching.
      </p>
      <RuleHits
        v-else-if="asked()"
        :items="hits"
        :link="link"
      />
      <section
        v-else
        data-part="browse"
        class="section"
        aria-labelledby="browse"
      >
        <h2 id="browse">
          Contents
        </h2>
        <p
          v-if="!contents"
          class="sub"
          role="status"
        >
          Reading the contents.
        </p>
        <p
          v-else-if="empty"
          class="sub"
        >
          This rulebook has no rules in Hireling yet.
        </p>
        <RuleContents
          v-else
          :contents="contents"
          :link="link"
          :picture="picture"
          big
        />
      </section>
      <!-- After the contents, which it stands under: put there first, it would be pushed down by them. -->
      <LicenceNotice
        v-if="contents || trouble || asked()"
        :text="book?.attribution"
      />
    </template>

    <template
      v-if="book"
      #dock
    >
      <ScreenDock>
        <RouterLink
          class="btn line"
          :to="{ path: '/campaigns/new', query: { system } }"
        >
          Start a campaign with this book
        </RouterLink>
      </ScreenDock>
    </template>
  </AppScreen>
</template>
