<script setup lang="ts">
import { plainText } from "@hireling/shared";
import { computed, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../components/AppIcon.vue";
import LicenceNotice from "../components/LicenceNotice.vue";
import RuleMarks from "./RuleMarks.vue";
import RuleRows from "./RuleRows.vue";
import { renderRule } from "./markdown";
import { connections, picturePath, rulePath, type RuleView } from "./rules";

const {
  entry,
  link = rulePath,
  picture = picturePath,
  attribution = undefined,
} = defineProps<{
  entry: RuleView;
  link?: (id: string) => string;
  /** Where a picture of this entry is fetched. */
  picture?: (id: string) => string;
  attribution?: string | undefined;
}>();

// Without words of its own, a section's summary only names the sections listed below it.
const body = computed(() => renderRule(entry.text || (entry.sections.length ? "" : entry.summary)));
const flat = (text: string) => text.replace(/\s+/g, " ").trim();
/** The short answer, unless the text below opens with the same words. */
const summary = computed(() => {
  if (!entry.text) return "";
  const short = flat(entry.summary).replace(/…$/, "");
  return flat(plainText(entry.text)).startsWith(short) ? "" : entry.summary;
});
const original = computed(() => {
  const before = entry.original;
  return before ? { title: before.title, html: renderRule(before.text || before.summary) } : null;
});
/** One that cannot be fetched, as on a phone without a connection, leaves no broken frame. */
const missing = ref(new Set<string>());
const pictures = computed(() => (entry.pictures ?? []).filter((held) => !missing.value.has(held.id)));
/** No wider than the file, and no taller than leaves the text in sight. */
const sized = ({ width, height }: { width: number; height: number }) => ({
  width: `min(100%, ${width}px, ${(14 * width) / height}rem)`,
});
const connected = computed(() => connections(entry));
/** A longer list shows only its likeliest and gets a field to narrow it. */
const LIKELIEST = 5;
const many = computed(() => connected.value.length > LIKELIEST);
const find = ref("");
const all = ref(false);
watch(
  () => entry.id,
  () => {
    missing.value = new Set();
    find.value = "";
    all.value = false;
  },
);
const listed = computed(() => {
  if (!many.value) return connected.value;
  const term = find.value.trim().toLowerCase();
  if (term) return connected.value.filter((item) => item.title.toLowerCase().includes(term));
  return all.value ? connected.value : connected.value.slice(0, LIKELIEST);
});
</script>

<!-- eslint-disable vue/no-v-html -- renderRule escapes HTML and draws no links or images -->
<template>
  <article class="rule-entry">
    <slot name="head" />
    <RuleMarks
      v-if="entry.off"
      :entry="entry"
    />
    <p
      v-if="entry.partOf"
      class="crumb"
    >
      <span class="sub">Part of</span>
      <RouterLink :to="link(entry.partOf.id)">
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
    <div
      v-if="pictures.length"
      class="pictures"
    >
      <img
        v-for="(held, at) in pictures"
        :key="held.id"
        :src="picture(held.id)"
        :width="held.width"
        :height="held.height"
        :style="sized(held)"
        :alt="`Picture ${at + 1} from the book for ${entry.title}`"
        loading="lazy"
        @error="missing.add(held.id)"
      >
    </div>
    <div
      v-if="body"
      class="prose body"
      :class="{ off: entry.off }"
      v-html="body"
    />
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
      <div
        class="prose body"
        v-html="original.html"
      />
    </details>
    <slot />
    <section
      v-if="entry.sections.length"
      data-part="sections"
      class="section"
      aria-labelledby="sections"
    >
      <h2 id="sections">
        Sections
      </h2>
      <RuleRows
        :items="entry.sections"
        :link="link"
      />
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
      <label
        v-if="many"
        class="field"
      >
        Find a connected rule
        <input
          v-model="find"
          type="search"
          name="find-connected"
          autocomplete="off"
        >
      </label>
      <RuleRows
        id="connected-rules"
        :items="listed"
        :link="link"
      />
      <p
        v-if="!listed.length"
        class="sub"
        role="status"
      >
        No connected rule by that name.
      </p>
      <button
        v-if="many && !find.trim()"
        type="button"
        class="btn line"
        aria-controls="connected-rules"
        :aria-expanded="all"
        @click="all = !all"
      >
        {{ all ? `Show only ${LIKELIEST}` : `Show all ${connected.length}` }}
      </button>
    </section>
    <LicenceNotice :text="attribution" />
  </article>
</template>

<style>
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
.rule-entry [data-part="connected"] {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.pictures {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: var(--space-3);
  max-width: 60ch;
  min-width: 0;
}
.pictures img {
  height: auto;
  border: 1px solid var(--rule);
}
.prose {
  max-width: 60ch;
  font: 400 1.1875rem/1.6 var(--font-serif);
  white-space: pre-line;
}
.prose.body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  white-space: normal;
}
.prose.body > * {
  margin: 0;
}
.prose.body h3 {
  margin-top: var(--space-2);
}
.prose.body ul {
  list-style: disc;
}
.prose.body :is(ul, ol) {
  padding-left: 1.5rem;
}
.prose.body blockquote {
  padding-left: var(--space-3);
  border-left: 4px solid var(--rule-strong);
}
.prose.body pre {
  white-space: pre-wrap;
}
/* A wide table keeps its words whole and scrolls sideways by itself. */
.table-scroll {
  max-width: 100%;
  overflow-x: auto;
}
.table-scroll table {
  border-collapse: collapse;
  font: 400 1rem/1.4 var(--font-sans);
  overflow-wrap: normal;
}
.table-scroll :is(th, td) {
  padding: var(--space-2) var(--space-3) var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
  text-align: left;
  vertical-align: top;
}
.table-scroll :is(th, td):first-child:not(.wordy) {
  white-space: nowrap;
}
.table-scroll .wordy {
  min-width: 10ch;
}
.table-scroll .wordy.long {
  min-width: min(32ch, 75vw);
}
.table-scroll th {
  border-bottom-color: var(--rule-strong);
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
.original .prose.body {
  margin-top: var(--space-2);
}
</style>
