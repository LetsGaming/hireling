<script setup lang="ts">
import { computed, nextTick, useTemplateRef, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";
import AppIcon from "../components/AppIcon.vue";
import GmSeal from "../components/GmSeal.vue";
import { below } from "./contentsTree";
import { ROOMY, useMedia } from "./media";
import { picturePath, rulePath, type Contents, type ContentsNode } from "./rules";

/**
 * The contents as a page of their own: the chapters stay where they are, and the sections of the chosen one fill the
 * panel beside them. A phone has no room beside, so there a chapter is a page. The choice is in the address.
 */
const { contents, link = rulePath, picture = picturePath } = defineProps<{
  contents: Contents;
  link?: (id: string) => string;
  picture?: (id: string) => string;
}>();

const TERMS = "*terms";
const route = useRoute();
const roomy = useMedia(ROOMY);

const count = (node: ContentsNode): number => node.children.reduce((sum, child) => sum + 1 + count(child), 0);
const words = (node: ContentsNode) => {
  const all = count(node);
  return `${all} ${all === 1 ? "section" : "sections"}${node.page === undefined ? "" : `, from page ${node.page}`}`;
};

const chapters = computed(() => [
  ...contents.sections.map((node) => ({
    id: node.id,
    title: node.title,
    gm: node.audience === "gm",
    picture: node.picture,
    /** A chapter with nothing below it is read at once. */
    lone: !node.children.length,
    words: node.children.length ? words(node) : "",
  })),
  ...(contents.terms.length
    ? [{ id: TERMS, title: "Terms and keywords", gm: false, picture: undefined, lone: false, words: `${contents.terms.length} short ${contents.terms.length === 1 ? "entry" : "entries"}, by name` }]
    : []),
]);

const asked = computed(() => {
  const value = route.query["chapter"];
  return chapters.value.find((c) => !c.lone && c.id === value)?.id;
});
/** With room there is always a chapter beside the list, so that the panel is never empty. */
const chosen = computed(() => asked.value ?? (roomy.value ? chapters.value.find((c) => !c.lone)?.id : undefined));
const chapter = computed(() => chapters.value.find((c) => c.id === chosen.value));
const lines = computed(() => {
  if (chosen.value === TERMS) return contents.terms.map((node) => ({ node, depth: 1 }));
  const found = contents.sections.find((node) => node.id === chosen.value);
  return found ? below(found) : [];
});

const to = (id: string | undefined) => ({ query: { ...route.query, chapter: id } });

const root = useTemplateRef<HTMLElement>("root");
const heading = useTemplateRef<HTMLElement>("heading");
// A phone's chapter is a page: it starts at its top, wherever the list had been scrolled to.
watch(asked, async (now) => {
  if (!now || roomy.value) return;
  await nextTick();
  root.value?.scrollIntoView({ block: "start" });
  heading.value?.focus({ preventScroll: true });
});
</script>

<template>
  <div
    ref="root"
    class="chapter-browser"
    :class="{ reading: !roomy && chosen }"
  >
    <ul
      v-if="roomy || !chosen"
      class="chapter-list"
      aria-label="Chapters"
    >
      <li
        v-for="entry in chapters"
        :key="entry.id"
      >
        <RouterLink
          class="chapter-link"
          :to="entry.lone ? link(entry.id) : to(entry.id)"
          :aria-current="entry.id === chosen ? 'true' : undefined"
        >
          <span class="chapter-name">
            <span class="chapter-title">{{ entry.title }}</span>
            <span
              v-if="entry.words"
              class="sub"
            >{{ entry.words }}</span>
          </span>
          <GmSeal v-if="entry.gm" />
          <img
            v-if="entry.picture"
            class="chapter-picture"
            :src="picture(entry.picture.id)"
            :width="entry.picture.width"
            :height="entry.picture.height"
            alt=""
            loading="lazy"
          >
          <AppIcon
            class="chapter-turn"
            name="go"
            :size="16"
          />
        </RouterLink>
      </li>
    </ul>
    <section
      v-if="chapter"
      :key="chapter.id"
      class="chapter-sections"
      aria-labelledby="chapter-heading"
    >
      <RouterLink
        v-if="!roomy"
        class="chapter-back link"
        :to="to(undefined)"
        :aria-current="undefined"
      >
        <AppIcon
          name="back"
          :size="16"
        />All chapters
      </RouterLink>
      <h3
        id="chapter-heading"
        ref="heading"
        tabindex="-1"
      >
        {{ chapter.title }}
      </h3>
      <ul>
        <li v-if="chapter.id !== TERMS">
          <RouterLink :to="link(chapter.id)">
            <span>Start of the chapter<span class="sr">: {{ chapter.title }}</span></span>
          </RouterLink>
        </li>
        <li
          v-for="{ node, depth } in lines"
          :key="node.id"
        >
          <RouterLink
            :to="link(node.id)"
            :class="`depth-${Math.min(depth, 4)}`"
          >
            <span>{{ node.title }}</span>
            <GmSeal v-if="node.audience === 'gm'" />
          </RouterLink>
        </li>
      </ul>
    </section>
  </div>
</template>

<style>
.chapter-browser {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: var(--space-4);
  min-width: 0;
  /* Not "anywhere": a name keeps its words whole and the row wraps instead. */
  overflow-wrap: break-word;
}
.chapter-browser .gm-seal {
  flex: none;
}
.chapter-browser a {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--touch-min);
  color: var(--ink);
  text-decoration: none;
}
.chapter-browser a:hover {
  background: color-mix(in srgb, var(--ink) 6%, transparent);
}
.chapter-list > li,
.chapter-sections li + li {
  border-top: 1px solid var(--rule);
}
.chapter-browser a.chapter-link {
  padding: var(--space-2);
}
/* The chosen chapter is ink on a ground of its own, as the current entry of a contents list is. */
.chapter-browser a.chapter-link[aria-current] {
  background: var(--paper-sunken);
  border-radius: var(--radius-control);
}
.chapter-name {
  flex: 1 1 8rem;
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.chapter-title {
  font: 700 1.0625rem/1.3 var(--font-serif);
}
.chapter-turn {
  flex: none;
  color: var(--soot);
}
.chapter-picture {
  flex: none;
  width: 3.5rem;
  height: 2.75rem;
  object-fit: cover;
  border: 1px solid var(--rule);
  background: #fff;
}
.chapter-sections {
  min-width: 0;
}
.chapter-sections h3 {
  font: var(--text-title);
  padding-block: var(--space-2);
}
.chapter-sections a {
  justify-content: space-between;
  padding: var(--space-1) var(--space-2);
  font-size: 1.125rem;
}
.chapter-browser .chapter-back {
  justify-content: flex-start;
  color: var(--link);
}
.chapter-sections a.depth-2 {
  padding-left: var(--space-8);
}
.chapter-sections a.depth-3 {
  padding-left: calc(var(--space-8) + var(--space-4));
}
.chapter-sections a.depth-4 {
  padding-left: calc(var(--space-8) + var(--space-8));
}
.chapter-sections a:is(.depth-2, .depth-3, .depth-4) {
  color: var(--soot);
}
/* Side by side both stay below the header. The sections scroll by themselves, at one height for every chapter. */
@media (min-width: 48em) {
  .chapter-browser {
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  }
}
@media (min-width: 48em) and (min-height: 38em) {
  .chapter-list,
  .chapter-sections {
    position: sticky;
    top: calc(var(--head-height, 6rem) + var(--space-4));
    max-height: calc(100dvh - var(--head-height, 6rem) - var(--foot-height, 0px) - var(--space-8));
    overflow-y: auto;
  }
  .chapter-sections {
    height: calc(100dvh - var(--head-height, 6rem) - var(--foot-height, 0px) - var(--space-8));
  }
}
</style>
