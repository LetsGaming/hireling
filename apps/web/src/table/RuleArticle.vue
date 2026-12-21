<script setup lang="ts">
import { computed } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../components/AppIcon.vue";
import LicenceNotice from "../components/LicenceNotice.vue";
import RuleMarks from "./RuleMarks.vue";
import RuleRows from "./RuleRows.vue";
import { connections, paragraphs, rulePath, type RuleView } from "./rules";

const { entry, link = rulePath, attribution = undefined } = defineProps<{
  entry: RuleView;
  link?: (id: string) => string;
  attribution?: string | undefined;
}>();

// Without words of its own, a section's summary only names the sections listed below it.
const body = computed(() => paragraphs(entry.text || (entry.sections.length ? "" : entry.summary)));
const flat = (text: string) => text.replace(/\s+/g, " ").trim();
/** The short answer, unless the text below opens with the same words. */
const summary = computed(() => {
  if (!entry.text) return "";
  const short = flat(entry.summary).replace(/…$/, "");
  return flat(entry.text).startsWith(short) ? "" : entry.summary;
});
const original = computed(() => {
  const before = entry.original;
  return before ? { title: before.title, text: paragraphs(before.text || before.summary) } : null;
});
const connected = computed(() => connections(entry));
</script>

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
      <RuleRows
        :items="connected"
        :link="link"
      />
    </section>
    <slot />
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
</style>
