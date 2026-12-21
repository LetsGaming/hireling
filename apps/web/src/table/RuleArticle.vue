<script setup lang="ts">
import { plainText } from "@hireling/shared";
import { computed, ref, useTemplateRef, watch } from "vue";
import { RouterLink, useRouter } from "vue-router";
import AppIcon from "../components/AppIcon.vue";
import LicenceNotice from "../components/LicenceNotice.vue";
import RuleMarks from "./RuleMarks.vue";
import RuleRows from "./RuleRows.vue";
import { renderRule } from "./markdown";
import { connections, picturePath, rulePath, type Named, type Picture, type RuleView } from "./rules";

const {
  entry,
  link = rulePath,
  picture = picturePath,
  attribution = undefined,
  home = undefined,
} = defineProps<{
  entry: RuleView;
  link?: (id: string) => string;
  /** Where a picture of this entry is fetched. */
  picture?: (id: string) => string;
  attribution?: string | undefined;
  /** The book or list this entry is reached from, as the first step of its path. */
  home?: { title: string; to: string } | undefined;
}>();

const router = useRouter();
const linking = (mentions: Named[] | undefined) => ({
  mentions: mentions ?? [],
  href: (id: string) => router.resolve(link(id)).href,
});

const parts = computed(() => entry.parts ?? []);
// Without words of its own, a section's summary only names the sections listed below it.
const body = computed(() =>
  renderRule(entry.text || (entry.sections.length ? "" : entry.summary), linking(entry.mentions)),
);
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
const shown = (pictures: Picture[] | undefined) => (pictures ?? []).filter((held) => !missing.value.has(held.id));
const pictures = computed(() => shown(entry.pictures));
/** A tall first picture stands beside the text where there is room; the others follow the text. */
const portrait = computed(() => {
  const [first] = pictures.value;
  return first && first.height > first.width ? first : undefined;
});
const plates = computed(() => pictures.value.filter((held) => held !== portrait.value));
/** No wider than the file, and no taller than leaves the text in sight. */
const sized = ({ width, height }: Picture) => ({ width: `min(100%, ${width}px, ${(22 * width) / height}rem)` });

const below = computed(() =>
  parts.value.map((part) => ({
    ...part,
    anchor: `part-${part.id}`,
    html: renderRule(part.text || part.summary, linking(part.mentions)),
    pictures: shown(part.pictures),
  })),
);

/** What is on this page already is not offered again. */
const connected = computed(() => {
  const here = new Set([entry.id, ...parts.value.map((part) => part.id), ...(entry.path ?? []).map((step) => step.id)]);
  return connections(entry).filter((item) => !here.has(item.id));
});
/** A longer list shows only its likeliest; the rest opens below them. */
const LIKELIEST = 6;
const first = computed(() => connected.value.slice(0, LIKELIEST));
const rest = computed(() => connected.value.slice(LIKELIEST));

const large = useTemplateRef<HTMLDialogElement>("large");
const enlarged = ref<{ held: Picture; alt: string } | null>(null);
function enlarge(held: Picture, alt: string) {
  enlarged.value = { held, alt };
  large.value?.showModal();
}

watch(
  () => entry.id,
  () => {
    missing.value = new Set();
    large.value?.close();
  },
);

/** A link drawn into the text opens inside the app, as every other link does. */
function follow(event: MouseEvent) {
  const target = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[data-rule]") : null;
  const id = target?.dataset["rule"];
  if (!id || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  void router.push(link(id));
}

const alt = (title: string, at: number) => `Picture ${at + 1} from the book for ${title}`;
</script>

<!-- eslint-disable vue/no-v-html -- renderRule escapes HTML; its only links are the app's own addresses -->
<template>
  <article
    class="rule-entry"
    @click="follow"
  >
    <nav
      v-if="home || entry.path?.length"
      class="rule-path"
      aria-label="Where this is in the book"
    >
      <ol>
        <li v-if="home">
          <RouterLink :to="home.to">
            {{ home.title }}
          </RouterLink>
        </li>
        <li
          v-for="step in entry.path ?? []"
          :key="step.id"
        >
          <RouterLink :to="link(step.id)">
            {{ step.title }}
          </RouterLink>
        </li>
      </ol>
    </nav>
    <slot name="head" />
    <RuleMarks
      v-if="entry.off"
      :entry="entry"
    />

    <div class="rule-body">
      <figure
        v-if="portrait"
        class="plate beside"
      >
        <button
          type="button"
          @click="enlarge(portrait, alt(entry.title, 0))"
        >
          <img
            :src="picture(portrait.id)"
            :width="portrait.width"
            :height="portrait.height"
            :alt="alt(entry.title, 0)"
            @error="missing.add(portrait.id)"
          >
          <span class="sr">Show it larger</span>
        </button>
      </figure>
      <p
        v-if="summary"
        class="prose summary"
        :class="{ off: entry.off }"
      >
        {{ summary }}
      </p>
      <div
        v-if="body"
        class="prose body"
        :class="{ off: entry.off }"
        v-html="body"
      />
      <div
        v-if="plates.length"
        class="plates"
      >
        <figure
          v-for="(held, at) in plates"
          :key="held.id"
          class="plate"
          :style="sized(held)"
        >
          <button
            type="button"
            @click="enlarge(held, alt(entry.title, at + (portrait ? 1 : 0)))"
          >
            <img
              :src="picture(held.id)"
              :width="held.width"
              :height="held.height"
              :alt="alt(entry.title, at + (portrait ? 1 : 0))"
              loading="lazy"
              @error="missing.add(held.id)"
            >
            <span class="sr">Show it larger</span>
          </button>
        </figure>
      </div>
    </div>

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
      v-for="part in below"
      :key="part.id"
      class="rule-part"
      :class="{ deep: part.depth > 1 }"
      :aria-labelledby="part.anchor"
    >
      <div class="part-head">
        <component
          :is="part.depth > 1 ? 'h3' : 'h2'"
          :id="part.anchor"
          tabindex="-1"
        >
          <s v-if="part.off">{{ part.title }}</s><template v-else>
            {{ part.title }}
          </template>
        </component>
        <RouterLink
          class="part-alone"
          :to="link(part.id)"
        >
          Open alone<span class="sr">: {{ part.title }}</span>
        </RouterLink>
      </div>
      <RuleMarks :entry="part" />
      <div
        v-if="part.pictures.length"
        class="plates"
      >
        <figure
          v-for="(held, at) in part.pictures"
          :key="held.id"
          class="plate"
          :style="sized(held)"
        >
          <button
            type="button"
            @click="enlarge(held, alt(part.title, at))"
          >
            <img
              :src="picture(held.id)"
              :width="held.width"
              :height="held.height"
              :alt="alt(part.title, at)"
              loading="lazy"
              @error="missing.add(held.id)"
            >
            <span class="sr">Show it larger</span>
          </button>
        </figure>
      </div>
      <div
        v-if="part.html"
        class="prose body"
        :class="{ off: part.off }"
        v-html="part.html"
      />
    </section>

    <section
      v-if="entry.sections.length && !below.length"
      data-part="sections"
      class="section"
      aria-labelledby="sections"
    >
      <h2 id="sections">
        In this section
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
      <h2
        id="connected"
        tabindex="-1"
      >
        See also
      </h2>
      <RuleRows
        :items="first"
        :link="link"
      />
      <details
        v-if="rest.length"
        class="more-connected"
      >
        <summary>{{ rest.length }} more</summary>
        <RuleRows
          :items="rest"
          :link="link"
        />
      </details>
    </section>

    <nav
      v-if="entry.previous || entry.next"
      class="rule-pager"
      aria-label="Before and after this in the book"
    >
      <RouterLink
        v-if="entry.previous"
        class="pager-previous"
        :to="link(entry.previous.id)"
      >
        <span class="sub">Previous</span>
        <span class="pager-name">{{ entry.previous.title }}</span>
      </RouterLink>
      <RouterLink
        v-if="entry.next"
        class="pager-next"
        :to="link(entry.next.id)"
      >
        <span class="sub">Next</span>
        <span class="pager-name">{{ entry.next.title }}</span>
      </RouterLink>
    </nav>
    <LicenceNotice :text="attribution" />

    <dialog
      ref="large"
      class="plate-large"
      aria-label="Picture from the book"
      @click="large?.close()"
      @close="enlarged = null"
    >
      <img
        v-if="enlarged"
        :src="picture(enlarged.held.id)"
        :width="enlarged.held.width"
        :height="enlarged.held.height"
        :alt="enlarged.alt"
      >
      <button
        type="button"
        class="btn line"
      >
        <AppIcon name="no" />Close
      </button>
    </dialog>
  </article>
</template>

<style>
.rule-entry {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding-top: var(--space-3);
  min-width: 0;
  max-width: 44rem;
  overflow-wrap: anywhere;
}
.rule-entry .section {
  padding-top: var(--space-2);
}
.rule-entry [data-part="connected"] {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-top: var(--space-4);
}
.rule-path ol {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: var(--space-2);
  color: var(--soot);
  font: var(--text-caption);
}
.rule-path li {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}
.rule-path li + li::before {
  content: "/";
  color: var(--rule-strong);
}
.rule-path a {
  display: inline-flex;
  align-items: center;
  min-height: 2.75rem;
  min-width: 2.75rem;
  color: var(--soot);
}
/* A link in a line of text: the line keeps its height, the place to tap reaches past the word. */
.prose a[data-rule] {
  margin: 0 -8px;
  padding: 10px 8px;
}

/* The text runs around a portrait where the page is wide enough for both. */
.rule-body {
  display: flow-root;
  max-width: 68ch;
}
.rule-body > * + * {
  margin-top: var(--space-3);
}
/* A picture is a plate: a hairline edge and the white ground it was printed on, in both themes. */
.plate {
  margin: 0;
  max-width: 100%;
}
.plate button {
  display: block;
  width: 100%;
  padding: 0;
  border: 1px solid var(--rule);
  border-radius: 0;
  background: #fff;
  cursor: zoom-in;
}
.plate img {
  display: block;
  width: 100%;
  height: auto;
}
.plate.beside img {
  width: auto;
  max-width: 100%;
  max-height: 20rem;
  margin: 0 auto;
}
@media (min-width: 40em) {
  .plate.beside {
    float: right;
    width: min(45%, 16rem);
    margin: var(--space-1) 0 var(--space-3) var(--space-6);
  }
  .plate.beside img {
    width: 100%;
    max-height: none;
  }
}
.plates {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: var(--space-3);
  min-width: 0;
  clear: both;
}
.plate-large {
  max-width: 100vw;
  max-height: 100dvh;
  margin: auto;
  padding: var(--space-3);
  border: 1px solid var(--rule-strong);
  background: var(--paper);
  color: var(--ink);
}
.plate-large::backdrop {
  background: color-mix(in srgb, var(--ink) 55%, transparent);
}
.plate-large img {
  display: block;
  width: auto;
  height: auto;
  max-width: calc(100vw - 2 * var(--space-4));
  max-height: calc(100dvh - 6rem);
  margin-bottom: var(--space-3);
  background: #fff;
  cursor: zoom-out;
}

.prose {
  max-width: 68ch;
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
/* Beside a portrait the paragraphs must flow around it, which a flex column cannot. */
.rule-body > .prose.body {
  display: block;
}
.rule-body > .prose.body > * + * {
  margin-top: var(--space-3);
}
.prose.body > * {
  margin: 0;
}
.prose.body h3 {
  margin-top: var(--space-3);
}
.prose.body ul {
  list-style: disc;
}
.prose.body :is(ul, ol) {
  padding-left: 1.5rem;
}
.prose.body blockquote {
  padding-left: var(--space-4);
  border-left: 3px double var(--rule);
  font-style: italic;
}
.prose.body pre {
  white-space: pre-wrap;
}
/* A run of labelled lines: one ruled block, label beside value. */
.stat-block {
  display: grid;
  grid-template-columns: minmax(6.5rem, max-content) minmax(0, 1fr);
  clear: both;
  border-block: 2px solid var(--ink);
  font: var(--text-body);
}
.stat-block :is(dt, dd) {
  margin: 0;
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
.stat-block > :nth-last-child(-n + 2) {
  border-bottom: 0;
}
.stat-block dt {
  padding-right: var(--space-4);
  font-weight: 700;
}
@media (max-width: 24em) {
  .stat-block {
    grid-template-columns: minmax(0, 1fr);
  }
  .stat-block dt {
    padding-bottom: 0;
    border-bottom: 0;
  }
  .stat-block dd {
    padding-top: 0;
  }
}
/* A wide table keeps its words whole and scrolls sideways by itself. */
.table-scroll {
  max-width: 100%;
  overflow-x: auto;
  clear: both;
}
.table-scroll table {
  border-collapse: collapse;
  font: 400 1rem/1.4 var(--font-sans);
  overflow-wrap: normal;
}
.table-scroll caption {
  padding-bottom: var(--space-2);
  font-weight: 700;
  text-align: left;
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
  border-bottom: 2px solid var(--ink);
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

/* A section printed inside the entry above it. */
.rule-part {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: var(--space-4);
  padding-top: var(--space-4);
  border-top: 1px solid var(--rule);
  clear: both;
}
.rule-part.deep {
  margin-top: 0;
  padding-top: var(--space-2);
  border-top: 0;
}
.part-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0 var(--space-3);
  max-width: 68ch;
}
.part-head h2 {
  font: 700 1.5rem/1.25 var(--font-serif);
}
.part-head h3 {
  font: 700 1.25rem/1.3 var(--font-serif);
}
.part-head :is(h2, h3) {
  flex: 1 1 12rem;
  min-width: 0;
  scroll-margin-top: var(--space-4);
}
.part-alone {
  display: inline-flex;
  align-items: center;
  min-height: 2.75rem;
  color: var(--soot);
  font: var(--text-caption);
}
.more-connected summary {
  display: flex;
  align-items: center;
  min-height: var(--touch-min);
  color: var(--lantern-ink);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.rule-pager {
  display: flex;
  flex-wrap: wrap;
  column-gap: var(--space-4);
  margin-top: var(--space-6);
  border-top: 3px double var(--rule);
  /* A name keeps its words whole; with large text the two stand one above the other. */
  overflow-wrap: break-word;
}
.rule-pager a {
  flex: 1 1 9rem;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  min-height: 4.5rem;
  padding: var(--space-3) 0;
  text-decoration: none;
}
.rule-pager .pager-next {
  align-items: flex-end;
  margin-left: auto;
  text-align: right;
}
.rule-pager .pager-name {
  max-width: 100%;
  font: 700 1.125rem/1.3 var(--font-serif);
  text-decoration: underline;
  text-underline-offset: 3px;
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
