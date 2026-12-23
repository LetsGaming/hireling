<script setup lang="ts">
import { reactive, watch } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../components/AppIcon.vue";
import GmSeal from "../components/GmSeal.vue";
import { picturePath, rulePath, type Contents, type ContentsNode } from "./rules";

const {
  contents,
  link = rulePath,
  picture = picturePath,
  current = "",
  big = false,
} = defineProps<{
  contents: Contents;
  link?: (id: string) => string;
  picture?: (id: string) => string;
  /** The entry being read, which is marked and whose chapter stands open. */
  current?: string;
  /** The contents as a page of their own: chapters with their page and picture. */
  big?: boolean;
}>();

const TERMS = "\0terms";
/** The chapters that stand open. Only an open one draws its lines: a book has over a thousand. */
const open = reactive(new Set<string>());

const holds = (node: ContentsNode, id: string): boolean => node.id === id || node.children.some((child) => holds(child, id));
watch(
  () => [contents, current] as const,
  () => {
    if (!current) return;
    const chapter = contents.sections.find((node) => holds(node, current));
    if (chapter) open.add(chapter.id);
    else if (contents.terms.some((node) => node.id === current)) open.add(TERMS);
  },
  { immediate: true },
);

function toggled(id: string, event: Event) {
  if ((event.target as HTMLDetailsElement).open) open.add(id);
  else open.delete(id);
}

/** Everything below a chapter in order, each with how deep it lies. */
function below(node: ContentsNode, depth = 1): { node: ContentsNode; depth: number }[] {
  return node.children.flatMap((child) => [{ node: child, depth }, ...below(child, depth + 1)]);
}
const count = (node: ContentsNode): number => node.children.reduce((sum, child) => sum + 1 + count(child), 0);
const sections = (node: ContentsNode) => {
  const all = count(node);
  return `${all} ${all === 1 ? "section" : "sections"}${node.page === undefined ? "" : `, from page ${node.page}`}`;
};
const mark = (id: string) => (id === current ? "page" : undefined);
</script>

<template>
  <ul
    class="rule-contents"
    :class="{ big }"
  >
    <li
      v-for="chapter in contents.sections"
      :key="chapter.id"
    >
      <details
        v-if="chapter.children.length"
        :open="open.has(chapter.id)"
        @toggle="toggled(chapter.id, $event)"
      >
        <summary>
          <span class="chapter-name">
            <span class="chapter-title">{{ chapter.title }}</span>
            <span
              v-if="big"
              class="sub"
            >{{ sections(chapter) }}</span>
          </span>
          <GmSeal v-if="chapter.audience === 'gm'" />
          <img
            v-if="big && chapter.picture"
            class="chapter-picture"
            :src="picture(chapter.picture.id)"
            :width="chapter.picture.width"
            :height="chapter.picture.height"
            alt=""
            loading="lazy"
          >
          <AppIcon
            class="chapter-turn"
            name="go"
            :size="16"
          />
        </summary>
        <ul v-if="open.has(chapter.id)">
          <li>
            <RouterLink
              :to="link(chapter.id)"
              :aria-current="mark(chapter.id)"
            >
              <span>Start of the chapter<span class="sr">: {{ chapter.title }}</span></span>
            </RouterLink>
          </li>
          <li
            v-for="{ node, depth } in below(chapter)"
            :key="node.id"
          >
            <RouterLink
              :to="link(node.id)"
              :aria-current="mark(node.id)"
              :class="`depth-${Math.min(depth, 4)}`"
            >
              <span>{{ node.title }}</span>
              <GmSeal v-if="node.audience === 'gm'" />
            </RouterLink>
          </li>
        </ul>
      </details>
      <RouterLink
        v-else
        class="lone"
        :to="link(chapter.id)"
        :aria-current="mark(chapter.id)"
      >
        <span>{{ chapter.title }}</span>
        <GmSeal v-if="chapter.audience === 'gm'" />
      </RouterLink>
    </li>
    <li v-if="contents.terms.length">
      <details
        :open="open.has(TERMS)"
        @toggle="toggled(TERMS, $event)"
      >
        <summary>
          <span class="chapter-name">
            <span class="chapter-title">Terms and keywords</span>
            <span
              v-if="big"
              class="sub"
            >{{ contents.terms.length }} short entries, by name</span>
          </span>
          <AppIcon
            class="chapter-turn"
            name="go"
            :size="16"
          />
        </summary>
        <ul v-if="open.has(TERMS)">
          <li
            v-for="node in contents.terms"
            :key="node.id"
          >
            <RouterLink
              :to="link(node.id)"
              :aria-current="mark(node.id)"
            >
              <span>{{ node.title }}</span>
              <GmSeal v-if="node.audience === 'gm'" />
            </RouterLink>
          </li>
        </ul>
      </details>
    </li>
  </ul>
</template>

<style>
.rule-contents {
  min-width: 0;
  /* Not "anywhere": a name keeps its words whole and the row wraps instead. */
  overflow-wrap: break-word;
}
.rule-contents .gm-seal {
  flex: none;
}
.rule-contents summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--touch-min);
  padding: var(--space-1) 0;
  border-bottom: 1px solid var(--rule);
  cursor: pointer;
  list-style: none;
}
.rule-contents summary::-webkit-details-marker {
  display: none;
}
.rule-contents .chapter-name {
  flex: 1 1 8rem;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.rule-contents .chapter-title {
  font: 700 1.0625rem/1.3 var(--font-serif);
}
.rule-contents .chapter-turn {
  flex: none;
  color: var(--soot);
}
.rule-contents details[open] > summary .chapter-turn {
  transform: rotate(90deg);
}
.rule-contents a {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-height: var(--touch-min);
  padding: var(--space-1) var(--space-2) var(--space-1) var(--space-4);
  color: var(--ink);
  text-decoration: none;
}
.rule-contents a.lone {
  padding-left: 0;
  border-bottom: 1px solid var(--rule);
  font: 700 1.0625rem/1.3 var(--font-serif);
}
.rule-contents a.depth-2 {
  padding-left: var(--space-8);
}
.rule-contents a.depth-3 {
  padding-left: calc(var(--space-8) + var(--space-4));
}
.rule-contents a.depth-4 {
  padding-left: calc(var(--space-8) + var(--space-8));
}
.rule-contents a:is(.depth-2, .depth-3, .depth-4) {
  color: var(--soot);
}
/* The current entry is ink on a ground of its own. The bar is the rail's mark, and one bar is enough on a screen. */
.rule-contents a[aria-current] {
  color: var(--ink);
  font-weight: 700;
  background: var(--paper-sunken);
  border-radius: var(--radius-control);
}
.rule-contents a:hover {
  background: color-mix(in srgb, var(--ink) 6%, transparent);
}
.rule-contents details > ul {
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--rule);
}
.rule-contents.big summary {
  gap: var(--space-3);
  padding: var(--space-3) 0;
}
.rule-contents.big .chapter-title {
  font: var(--text-title);
}
.rule-contents.big .chapter-picture {
  flex: none;
  width: 4.5rem;
  height: 3.5rem;
  object-fit: cover;
  border: 1px solid var(--rule);
  background: #fff;
}
.rule-contents.big details > ul > li + li {
  border-top: 1px solid var(--rule);
}
.rule-contents.big a {
  font-size: 1.125rem;
}
</style>
