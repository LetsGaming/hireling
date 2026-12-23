<script setup lang="ts">
import { computed, nextTick, useTemplateRef, watch } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import LicenceNotice from "../../components/LicenceNotice.vue";
import RuleContents from "../RuleContents.vue";
import RuleHits from "../RuleHits.vue";
import RuleRows from "../RuleRows.vue";
import RuleSearchField from "../RuleSearchField.vue";
import TableScreen from "../TableScreen.vue";
import { useGmPeek } from "../gmPeek";
import { lookedUp, rulesApi, search } from "../rules";
import { useRuleRights } from "../ruleRights";
import { useSession } from "../session";
import { useContents } from "../useContents";
import { useRuleSearch } from "../useRuleSearch";

const store = useSession();
const peek = useGmPeek();
const definition = computed(() => (peek.value ? peek.value.definition : store.definition));
const offline = computed(() => !peek.value && store.status === "offline");
const may = useRuleRights();

const { asked, query, hits, problem, reload, stale, missing, announcement } = useRuleSearch({
  here: () => "/rules",
  find: rulesApi.search,
  blocked: () => offline.value,
});
watch(offline, (now) => {
  if (!now) void reload();
});
const { contents, load: readContents } = useContents(
  () => {
    const view = store.view;
    if (offline.value || (!view && !peek.value)) return "";
    return `table ${view ? `${view.me.seat}:${view.session.number}` : ""} ${peek.value?.campaign ?? ""}`;
  },
  rulesApi.contents,
);
const empty = computed(() => contents.value && !contents.value.sections.length && !contents.value.terms.length);
watch(
  () => store.view?.revision,
  () => {
    void reload();
    void readContents();
  },
);

const field = useTemplateRef<InstanceType<typeof RuleSearchField>>("field");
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
</script>

<template>
  <TableScreen
    title="Rules"
    :subtitle="definition?.system.name"
    quiet-subtitle
    current="rules"
    wide
    :anchor-bottom="false"
    :announcement="announcement"
  >
    <div class="rules-columns">
      <div class="rules-side">
        <div class="panel">
          <RuleSearchField
            ref="field"
            v-model="query"
          />
        </div>
        <section
          v-if="!offline && !problem && !asked() && recent.length"
          data-part="recent"
          class="section panel"
          aria-labelledby="recent"
        >
          <h2 id="recent">
            Looked up this session
          </h2>
          <RuleRows :items="recent" />
        </section>
      </div>
      <div class="rules-main panel">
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
            @click="reload"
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
        <RuleHits
          v-else-if="asked()"
          :items="hits"
        />
        <template v-else>
          <section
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
              This rulebook has no rules in Hireling yet. The admin can upload the book.
            </p>
            <RuleContents
              v-else
              :contents="contents"
              big
            />
          </section>
        </template>

        <!-- After the contents, which it stands under: put there first, it would be pushed down by them. -->
        <LicenceNotice
          v-if="contents || offline || asked()"
          :text="definition?.system.attribution"
        />
      </div>
    </div>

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
/* The search and what was looked up, then what the search or the book gives: one below the other on a phone. */
.rules-columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-3);
  min-width: 0;
  padding-block: var(--space-2);
}
.rules-side {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
}
.rules-columns .panel > .section:first-child,
.rules-columns .section.panel {
  padding-top: var(--space-3);
}
@media (min-width: 68em) and (min-height: 40em) {
  .rules-columns {
    grid-template-columns: minmax(0, 22rem) minmax(0, 1fr);
    align-items: start;
    gap: var(--space-4);
    padding-block: var(--space-4);
  }
}
/* With room the chapters stand in columns, so that the book is in sight at once. */
@media (min-width: 68em) and (min-height: 40em) {
  .rules-main .rule-contents.big {
    columns: 24rem;
    column-gap: var(--space-8);
  }
  .rules-main .rule-contents.big > li {
    break-inside: avoid;
  }
}
</style>
