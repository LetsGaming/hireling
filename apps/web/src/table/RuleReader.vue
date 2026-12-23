<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from "vue";
import AppIcon from "../components/AppIcon.vue";
import RuleContents from "./RuleContents.vue";
import { picturePath, rulePath, type Contents } from "./rules";

/**
 * The frame of a rule page. On a phone the contents open over the page; on a wide screen they
 * stand beside it, and a wider one also lists what the page itself holds.
 */
const {
  contents,
  book = "",
  link = rulePath,
  picture = picturePath,
  current = "",
  outline = [],
  awaited = true,
} = defineProps<{
  /** Null until they are read. */
  contents: Contents | null;
  /** False where no contents will come, as without a connection: no room is kept for their button. */
  awaited?: boolean;
  /** The book's name, above its contents. */
  book?: string | undefined;
  link?: ((id: string) => string) | undefined;
  picture?: ((id: string) => string) | undefined;
  current?: string;
  /** The headings of this page, by the id of each element. */
  outline?: { id: string; title: string }[];
}>();

const sheet = useTemplateRef<HTMLDialogElement>("sheet");
watch(
  () => current,
  () => sheet.value?.close(),
);

async function show() {
  sheet.value?.showModal();
  await nextTick();
  sheet.value?.querySelector<HTMLElement>("[aria-current]")?.scrollIntoView({ block: "center" });
}

/** Without a hash in the address: the router would take it for another page. */
function go(id: string) {
  const heading = document.getElementById(id);
  heading?.scrollIntoView({ block: "start" });
  heading?.focus({ preventScroll: true });
}
</script>

<template>
  <div class="rule-reader">
    <nav
      v-if="contents"
      class="reader-contents panel"
      aria-label="Contents"
    >
      <p class="sub reader-book">
        {{ book }}
      </p>
      <RuleContents
        :contents="contents"
        :link="link"
        :picture="picture"
        :current="current"
      />
    </nav>

    <div class="reader-page">
      <!-- There before the contents are, so that their arrival moves nothing. -->
      <button
        v-if="contents || awaited"
        type="button"
        class="btn line reader-open"
        :disabled="!contents"
        @click="show"
      >
        <AppIcon name="menu" />Contents
      </button>
      <div class="reader-text panel">
        <slot />
      </div>
    </div>

    <nav
      v-if="outline.length > 1"
      class="reader-outline panel"
      aria-labelledby="reader-outline"
    >
      <h2 id="reader-outline">
        On this page
      </h2>
      <ul>
        <li
          v-for="item in outline"
          :key="item.id"
        >
          <a
            :href="`#${item.id}`"
            @click.prevent="go(item.id)"
          >{{ item.title }}</a>
        </li>
      </ul>
    </nav>

    <dialog
      v-if="contents"
      ref="sheet"
      class="reader-sheet"
      aria-labelledby="reader-sheet"
    >
      <div class="reader-sheet-head">
        <h2 id="reader-sheet">
          Contents
        </h2>
        <button
          type="button"
          class="btn line"
          @click="sheet?.close()"
        >
          Close
        </button>
      </div>
      <RuleContents
        :contents="contents"
        :link="link"
        :picture="picture"
        :current="current"
      />
    </dialog>
  </div>
</template>

<style>
.rule-reader {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
}
.reader-contents,
.reader-outline {
  display: none;
}
.reader-page {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.reader-open {
  align-self: flex-end;
  margin-block: var(--space-2);
}
.reader-text {
  min-width: 0;
}
.rule-reader {
  padding-bottom: var(--space-4);
}
.reader-sheet {
  /* Of the page, not of the window: a scrollbar takes its share of the window. */
  width: min(30rem, 100%);
  max-width: none;
  height: 100dvh;
  max-height: none;
  margin: 0 0 0 auto;
  padding: 0 var(--space-4) var(--space-6);
  border: 0;
  border-left: 1px solid var(--rule-strong);
  background: var(--paper);
  color: var(--ink);
  overflow-y: auto;
}
.reader-sheet::backdrop {
  background: color-mix(in srgb, var(--ink) 35%, transparent);
}
.reader-sheet-head {
  position: sticky;
  top: 0;
  z-index: 1;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) 0;
  border-bottom: 3px double var(--rule);
  background: var(--paper);
}
@media (min-width: 64em) {
  .screen:has(.rule-reader) {
    max-width: 66rem;
  }
  /* The header stands over the page, not over the contents beside it. */
  .screen:has(.rule-reader) .screen-head {
    margin-left: 19rem;
  }
  .rule-reader {
    grid-template-columns: 17rem minmax(0, 1fr);
    column-gap: var(--space-4);
    padding-top: var(--space-4);
  }
  /* A panel of its own beside the text, with its own scroll: a long chapter does not carry the page away. */
  .reader-contents {
    display: block;
    position: sticky;
    top: calc(var(--head-height, 0px) + var(--space-4));
    align-self: start;
    max-height: calc(100dvh - var(--head-height, 0px) - var(--foot-height, 0px) - var(--space-8));
    overflow-y: auto;
  }
  /* Beside the rail of the table the header is the frame's, and the three parts stand in the middle of the room. */
  .screen:has(.bottom-nav):has(.rule-reader) .screen-head {
    margin-inline: 0;
  }
  .screen:has(.bottom-nav) .rule-reader {
    width: 100%;
    max-width: 100rem;
    margin-inline: auto;
  }
  .reader-book {
    padding-bottom: var(--space-2);
  }
  .reader-open {
    display: none;
  }
}
@media (min-width: 82em) {
  .screen:has(.reader-outline) {
    max-width: 82rem;
  }
  .screen:has(.reader-outline) .screen-head {
    margin-right: 16rem;
  }
  .rule-reader:has(.reader-outline) {
    grid-template-columns: 17rem minmax(0, 1fr) 14rem;
  }
  .reader-outline {
    display: block;
    position: sticky;
    top: calc(var(--head-height, 0px) + var(--space-4));
    align-self: start;
    max-height: calc(100dvh - var(--head-height, 0px) - var(--foot-height, 0px) - var(--space-8));
    overflow-y: auto;
  }
  .reader-outline h2 {
    padding-bottom: var(--space-2);
    border-bottom: 1px solid var(--rule);
    color: var(--soot);
    font: var(--text-caption);
  }
  .reader-outline a {
    display: flex;
    align-items: center;
    min-height: 2.75rem;
    border-bottom: 1px solid var(--rule);
    color: var(--ink);
    font: var(--text-caption);
    text-decoration: none;
  }
  .reader-outline a:hover {
    text-decoration: underline;
  }
}
</style>
