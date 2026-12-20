<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, useTemplateRef, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import LicenceNotice from "../../components/LicenceNotice.vue";
import RuleMarks from "../RuleMarks.vue";
import RuleRows from "../RuleRows.vue";
import TableScreen from "../TableScreen.vue";
import { words } from "../api";
import { useGmPeek } from "../gmPeek";
import { lookedUp, type RuleHit, rulePath, rulesApi, search } from "../rules";
import { useRuleRights } from "../ruleRights";
import { useSession } from "../session";

const TYPING_MS = 250;

const store = useSession();
const peek = useGmPeek();
const definition = computed(() => (peek.value ? peek.value.definition : store.definition));
const route = useRoute();
const router = useRouter();

const asked = () => String(route.query["q"] ?? "");
const query = ref(asked());
const hits = ref<RuleHit[]>([]);
/** The question `hits` answers; nothing is called missing before its answer is here. */
const answered = ref<string>();
const problem = ref("");
const offline = computed(() => !peek.value && store.status === "offline");
const may = useRuleRights();

let latest = 0;
async function load(q: string) {
  const turn = ++latest;
  problem.value = "";
  if (offline.value) return;
  try {
    const found = await rulesApi.search(q);
    if (turn !== latest) return;
    hits.value = found;
    answered.value = q;
  } catch (error) {
    if (turn === latest) problem.value = words(error);
  }
}

// The address holds the question, so that going back shows the same results.
let timer: ReturnType<typeof setTimeout> | undefined;
watch(query, (typed) => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const q = typed.trim();
    if (q !== asked()) void router.replace({ path: "/rules", query: q ? { q } : {} });
  }, TYPING_MS);
});
watch(
  () => (route.path === "/rules" ? asked() : undefined),
  (q) => {
    if (q === undefined) return;
    if (q !== query.value.trim()) query.value = q;
    void load(q);
  },
  { immediate: true },
);
watch(offline, (now) => {
  if (!now) void load(asked());
});
watch(
  () => store.view?.revision,
  () => void load(asked()),
);
onUnmounted(() => clearTimeout(timer));

const field = useTemplateRef<HTMLInputElement>("field");
watch(field, async (input) => {
  if (!input || !search.wanted) return;
  search.wanted = false;
  await nextTick();
  input.focus();
});

const recent = computed(() => {
  const view = store.view;
  return view && !peek.value ? lookedUp(`${view.me.seat}:${view.session.number}`) : [];
});

const stale = computed(() => answered.value !== asked());
const settled = computed(() => !stale.value && !problem.value);
const missing = computed(() => Boolean(asked()) && settled.value && !hits.value.length);
const announcement = computed(() => {
  if (!asked() || !settled.value) return "";
  return hits.value.length ? `${hits.value.length} found` : "Nothing found";
});
const meta = (hit: RuleHit) => [hit.page === undefined ? "" : `Page ${hit.page}.`, hit.summary].filter(Boolean).join(" ");
</script>

<template>
  <TableScreen
    title="Rules"
    :subtitle="definition?.system.name"
    quiet-subtitle
    current="rules"
    :anchor-bottom="false"
    :announcement="announcement"
  >
    <form
      class="searchbox"
      role="search"
      @submit.prevent="field?.blur()"
    >
      <label class="field">
        Search rules
        <input
          id="rule-search"
          ref="field"
          v-model="query"
          type="search"
          maxlength="100"
          enterkeyhint="search"
          autocomplete="off"
          placeholder="A word or two"
        >
      </label>
    </form>

    <div
      v-if="offline"
      class="table-notice"
    >
      <p>Searching the rules needs a connection.{{ recent.length ? " These were read earlier:" : "" }}</p>
      <RuleRows
        v-if="recent.length"
        :items="recent"
      />
    </div>
    <div
      v-else-if="problem"
      class="table-notice"
    >
      <p role="alert">
        {{ problem }}
      </p>
      <button
        type="button"
        class="btn line"
        @click="load(asked())"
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
      <RouterLink
        v-if="may"
        class="btn line"
        :to="{ path: '/rules-add', query: { title: asked() } }"
      >
        <AppIcon name="plus" />Add a missing rule
      </RouterLink>
      <RouterLink
        v-if="!peek"
        class="btn line"
        :to="{ path: '/journal', query: { note: `Look up: ${asked()}` } }"
      >
        <AppIcon name="log" />Make a note of it
      </RouterLink>
    </div>
    <p
      v-else-if="asked() && stale"
      class="table-notice sub"
      role="status"
    >
      Searching.
    </p>
    <ul
      v-else-if="asked()"
      class="hits"
      aria-label="Results"
    >
      <li
        v-for="hit in hits"
        :key="hit.id"
      >
        <!-- The link is the title alone, stretched over the row, so that its name stays short. -->
        <div
          class="hit"
          :class="{ off: hit.off }"
        >
          <RouterLink
            class="hit-title"
            :to="rulePath(hit.id)"
            :aria-describedby="`hit-${hit.id}`"
          >
            <s v-if="hit.off">{{ hit.title }}</s><template v-else>{{ hit.title }}</template>
          </RouterLink>
          <RuleMarks :entry="hit" />
          <span
            :id="`hit-${hit.id}`"
            class="hit-text"
          >{{ meta(hit) }}</span>
        </div>
      </li>
    </ul>
    <template v-else>
      <section
        v-if="recent.length"
        data-part="recent"
        class="section"
        aria-labelledby="recent"
      >
        <h2 id="recent">
          Looked up this session
        </h2>
        <RuleRows :items="recent" />
      </section>
      <section
        data-part="browse"
        class="section"
        aria-labelledby="browse"
      >
        <h2 id="browse">
          Browse the book
        </h2>
        <p
          v-if="stale"
          class="sub"
          role="status"
        >
          Searching.
        </p>
        <p
          v-else-if="!hits.length"
          class="sub"
        >
          This rulebook has no rules in Hireling yet. The admin can upload the book.
        </p>
        <RuleRows
          v-else
          :items="hits"
        />
      </section>
    </template>

    <LicenceNotice :text="definition?.system.attribution" />

    <template
      v-if="may && !missing && !offline"
      #action
    >
      <RouterLink
        class="btn line"
        to="/rules-add"
      >
        <AppIcon name="plus" />Add a missing rule
      </RouterLink>
    </template>
  </TableScreen>
</template>

<style>
.searchbox {
  padding-top: var(--space-3);
}
.searchbox input {
  font-size: 1.1875rem;
}
.hits > li {
  border-bottom: 1px solid var(--rule);
}
.hits .hit {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-height: 3.75rem;
  padding: var(--space-2) 0;
  color: var(--ink);
  text-decoration: none;
  overflow-wrap: anywhere;
}
.hits .hit a {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  text-align: left;
  min-height: 3rem;
  color: inherit;
  text-decoration: none;
}
.hits .hit a::after {
  position: absolute;
  inset: 0;
  content: "";
}
.hits .hit.off {
  color: var(--soot);
}
.hit-title {
  font: 700 1.1875rem/1.3 var(--font-serif);
}
.hit-text {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  overflow: hidden;
  color: var(--soot);
  line-height: 1.35;
}
</style>
