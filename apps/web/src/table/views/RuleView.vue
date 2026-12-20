<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import LicenceNotice from "../../components/LicenceNotice.vue";
import RuleMarks from "../RuleMarks.vue";
import RuleRows from "../RuleRows.vue";
import TableScreen from "../TableScreen.vue";
import { words } from "../api";
import { gmPeek, useGmPeek } from "../gmPeek";
import { bookLink, cachedRule, connections, noteLookedUp, paragraphs, rulePath, rulesApi, type RuleView } from "../rules";
import { useRuleRights } from "../ruleRights";
import { useSession } from "../session";

/** Above this the name needs the header's full width. */
const LONG_NAME = 24;

const store = useSession();
const peek = useGmPeek();
const definition = computed(() => (peek.value ? peek.value.definition : store.definition));
const route = useRoute();
const router = useRouter();

const id = computed(() => (route.path.startsWith("/rules/") ? String(route.params["id"] ?? "") : ""));
const entry = ref<RuleView | null>(null);
const problem = ref("");
const busy = ref(false);
const offline = computed(() => !peek.value && store.status === "offline");
const may = useRuleRights();

const seatKey = computed(() => (store.view ? `${store.view.me.seat}:${store.view.session.number}` : ""));

let latest = 0;
/** Read after the warning: such an entry is never kept on the phone, also not while the screen closes. */
let warned = false;
async function load() {
  const wanted = id.value;
  const turn = ++latest;
  if (entry.value?.id !== wanted) entry.value = null;
  problem.value = "";
  if (!wanted) return;
  if (offline.value) {
    const kept = seatKey.value ? cachedRule(seatKey.value, wanted) : undefined;
    if (kept) entry.value = kept;
    return;
  }
  try {
    // As the header is sent, which a GM seat does too.
    const asked = gmPeek.value !== null;
    const found = await rulesApi.entry(wanted);
    if (turn !== latest) return;
    warned = asked;
    entry.value = found;
  } catch (error) {
    if (turn === latest) problem.value = words(error);
  }
}
watch(id, load, { immediate: true });
watch(() => store.view?.revision, load);
watch(offline, (now) => {
  if (!now) void load();
});

watch([entry, seatKey], ([now, key]) => {
  if (now && key && !warned) noteLookedUp(key, now.id, now.title, now);
});

// Without words of its own, a section's summary only names the sections listed below it.
const body = computed(() => {
  const found = entry.value;
  if (!found) return [];
  return paragraphs(found.text || (found.sections.length ? "" : found.summary));
});
const flat = (text: string) => text.replace(/\s+/g, " ").trim();
/** The short answer, unless the text below opens with the same words. */
const summary = computed(() => {
  const found = entry.value;
  if (!found?.text) return "";
  const short = flat(found.summary).replace(/…$/, "");
  return flat(found.text).startsWith(short) ? "" : found.summary;
});
const original = computed(() => {
  const before = entry.value?.original;
  return before ? { title: before.title, text: paragraphs(before.text || before.summary) } : null;
});
const connected = computed(() => (entry.value ? connections(entry.value) : []));

function back() {
  if (router.options.history.state["back"]) router.back();
  else void router.push("/rules");
}

async function toggle() {
  const now = entry.value;
  if (!now) return;
  busy.value = true;
  try {
    await rulesApi.setOff(now.id, !now.off);
    await load();
  } catch (error) {
    problem.value = words(error);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <TableScreen
    :title="entry?.title ?? 'Rule'"
    :subtitle="definition?.system.name"
    quiet-subtitle
    current="rules"
    :anchor-bottom="false"
    :long-title="(entry?.title.length ?? 0) > LONG_NAME"
  >
    <template
      v-if="entry?.off"
      #title
    >
      <s class="head-title">{{ entry.title }}</s>
    </template>
    <template #back>
      <button
        type="button"
        class="iconlink back-btn"
        @click="back"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">Back</span>
      </button>
    </template>

    <p
      v-if="offline"
      class="table-notice"
    >
      {{ entry ? "Offline: this is the copy read earlier." : "Reading a rule needs a connection." }}
    </p>
    <div
      v-if="problem"
      class="table-notice"
    >
      <p role="alert">
        {{ problem }}
      </p>
      <RouterLink
        class="btn line"
        to="/rules"
      >
        Search the rules
      </RouterLink>
    </div>
    <p
      v-else-if="!entry && !offline"
      class="table-notice sub"
      role="status"
    >
      Loading the rule.
    </p>

    <article
      v-if="entry"
      class="rule-entry"
    >
      <RuleMarks
        v-if="entry.off"
        :entry="entry"
      />
      <p
        v-if="entry.partOf"
        class="crumb"
      >
        <span class="sub">Part of</span>
        <RouterLink :to="rulePath(entry.partOf.id)">
          {{ entry.partOf.title }}<AppIcon
            name="go"
            :size="14"
          />
        </RouterLink>
      </p>
      <p
        v-if="summary"
        class="prose summary"
        :class="{ off: entry.off }"
      >
        {{ summary }}
      </p>
      <p
        v-for="(part, index) in body"
        :key="index"
        class="prose"
        :class="{ off: entry.off }"
      >
        {{ part }}
      </p>
      <RuleMarks
        v-if="!entry.off"
        :entry="entry"
      />
      <details
        v-if="original"
        class="original"
      >
        <summary>Show the book's text</summary>
        <h2>{{ original.title }}</h2>
        <p
          v-for="(part, index) in original.text"
          :key="index"
          class="prose"
        >
          {{ part }}
        </p>
      </details>
      <section
        v-if="entry.sections.length"
        data-part="sections"
        class="section"
        aria-labelledby="sections"
      >
        <h2 id="sections">
          Sections
        </h2>
        <RuleRows :items="entry.sections" />
      </section>
      <section
        v-if="connected.length"
        data-part="connected"
        class="section"
        aria-labelledby="connected"
      >
        <h2 id="connected">
          Connected
        </h2>
        <RuleRows :items="connected" />
      </section>
      <a
        v-if="entry.page !== undefined && entry.book !== false"
        class="btn line"
        :href="bookLink(entry.page)"
        target="_blank"
        rel="noopener"
      >
        <AppIcon name="book" />Open book page {{ entry.page }}
      </a>
      <LicenceNotice :text="definition?.system.attribution" />
    </article>

    <template
      v-if="may && entry"
      #action
    >
      <p
        v-if="offline"
        class="sub"
      >
        Changing rules needs a connection.
      </p>
      <div class="rule-actions">
        <button
          type="button"
          class="btn line"
          :disabled="busy || offline"
          @click="toggle"
        >
          {{ entry.off ? "Turn it on again" : "Turn off" }}
        </button>
        <button
          type="button"
          class="btn line"
          :disabled="offline"
          @click="router.push(`${rulePath(entry.id)}/edit`)"
        >
          Edit this rule
        </button>
      </div>
    </template>
  </TableScreen>
</template>

<style>
.back-btn {
  padding: 0;
  background: none;
  border: 0;
}
.rule-entry {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding-top: var(--space-3);
  min-width: 0;
  overflow-wrap: anywhere;
}
.rule-entry .section {
  padding-top: var(--space-2);
}
.prose {
  max-width: 60ch;
  font: 400 1.1875rem/1.6 var(--font-serif);
  white-space: pre-line;
}
.prose.summary {
  font-weight: 700;
}
.prose.off {
  color: var(--soot);
}
/* A rule's name is read in full: no other line on the screen repeats it. */
.screen:has(.rule-entry) .screen-titles .head-title {
  display: block;
  -webkit-line-clamp: none;
  line-clamp: none;
}
.crumb {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: var(--space-2);
}
.crumb a {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 3rem;
  min-width: 3rem;
}
.original summary {
  min-height: 3rem;
  padding: var(--space-3) 0;
  cursor: pointer;
}
.original .prose {
  margin-top: var(--space-2);
}
.rule-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.rule-actions .btn {
  flex: 1 1 8rem;
}
</style>
