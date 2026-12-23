<script setup lang="ts">
import { computed, onMounted, onUnmounted, provide, useId, useTemplateRef, watch } from "vue";
import { modalPanel } from "./modal";

const {
  title,
  subtitle = undefined,
  announcement = "",
  skipLabel = "Go to the new message",
  anchorBottom = false,
  wide = false,
  modal = false,
  stickyHead = false,
  longTitle = false,
  loaded = true,
} = defineProps<{
  title: string;
  subtitle?: string | undefined;
  /** Read out by screen readers when it changes. */
  announcement?: string;
  skipLabel?: string;
  /** Keeps the content next to the thumb, at the bottom of the screen. */
  anchorBottom?: boolean;
  /** For work that is also done on a laptop. */
  wide?: boolean;
  /** The panel is a choice to be made first: what lies behind it cannot be reached. */
  modal?: boolean;
  /** The header holds controls that must stay in reach while the page scrolls. */
  stickyHead?: boolean;
  /** A long name gets the header's full width, under Back and the tools. */
  longTitle?: boolean;
  /** False while the screen waits for its data: the `wait` slot stands in for the content. */
  loaded?: boolean;
}>();

// The heading is the name of the page. The app's own name keeps the title the address gave.
watch(
  () => title,
  (now) => {
    if (typeof document !== "undefined" && now !== "Hireling") document.title = `${now} | Hireling`;
  },
  { immediate: true, flush: "post" },
);

/** What sticks between the header and the foot needs to know how high they are. */
const head = useTemplateRef<HTMLElement>("head");
const foot = useTemplateRef<HTMLElement>("foot");
let sizes: ResizeObserver | undefined;
onMounted(() => {
  if (typeof ResizeObserver === "undefined") return;
  sizes = new ResizeObserver((entries) => {
    for (const { target, borderBoxSize } of entries) {
      const name = target === head.value ? "--head-height" : "--foot-height";
      document.documentElement.style.setProperty(name, `${borderBoxSize[0]?.blockSize ?? 0}px`);
    }
  });
  for (const part of [head.value, foot.value]) if (part) sizes.observe(part);
});
onUnmounted(() => sizes?.disconnect());

const panel = useId();
provide(
  modalPanel,
  computed(() => modal),
);

/** The panel is a wrapper; the focus belongs on the panel inside it, which also hears Escape. */
function toPanel() {
  const over = document.getElementById(panel);
  (over?.querySelector<HTMLElement>("[tabindex='-1']") ?? over)?.focus();
}
</script>

<template>
  <div
    class="screen"
    :class="{ wide, loose: $slots.overlay && !modal }"
  >
    <p
      class="sr"
      role="status"
    >
      {{ announcement }}
    </p>
    <a
      v-if="$slots.overlay && !modal"
      class="skip"
      :href="`#${panel}`"
      @click.prevent="toPanel"
    >{{ skipLabel }}</a>
    <header
      ref="head"
      class="screen-head"
      :class="{ sticky: stickyHead, stacked: longTitle }"
      :inert="modal"
    >
      <slot name="back" />
      <div class="screen-titles">
        <h1 tabindex="-1">
          <slot name="title">
            <span class="head-title">{{ title }}</span>
          </slot>
        </h1>
        <!-- Always there, so that a subtitle arriving late takes no new room. -->
        <p class="sub screen-sub">
          <span
            class="screen-subtitle"
          >{{ subtitle }}</span>
          <slot name="meta" />
        </p>
      </div>
      <slot name="status" />
    </header>
    <slot name="notice" />
    <div
      v-if="!loaded"
      class="screen-wait"
    >
      <slot name="wait" />
    </div>
    <!-- Hidden until then, not moved: what the header takes meanwhile shifts nothing on the screen. -->
    <main
      v-show="loaded"
      class="screen-main"
      :inert="modal"
    >
      <div
        v-if="anchorBottom"
        class="screen-grow"
      />
      <slot />
    </main>
    <div
      ref="foot"
      class="screen-foot"
    >
      <div
        class="dockwrap"
        :class="{ covered: $slots.overlay }"
      >
        <slot name="dock" />
        <div
          v-if="$slots.overlay"
          :id="panel"
          class="over"
          tabindex="-1"
        >
          <slot name="overlay" />
        </div>
      </div>
      <div
        class="screen-nav"
        :inert="modal"
      >
        <slot name="nav" />
      </div>
    </div>
    <!-- What covers the whole screen, the foot too: outside the content, whose layers end below the foot. -->
    <slot name="cover" />
  </div>
</template>

<style>
.screen {
  display: flex;
  flex-direction: column;
  --screen-max: 30rem;
  min-height: 100dvh;
  max-width: var(--screen-max);
  margin: 0 auto;
  background: radial-gradient(120% 55% at 50% 100%, var(--lantern-pool), transparent 70%);
}
@media (min-width: 60rem) {
  .screen {
    --screen-max: 40rem;
  }
}
.screen.wide {
  --screen-max: 80rem;
}
/*
 * A laptop has the sections in a rail at the left, which leaves the height to the screen. The rail
 * stands at the screen's own left edge, also where the screen is narrower than the window.
 */
@media (min-width: 68em) and (min-height: 40em) {
  /*
   * One frame for every screen of the table: the rail at the window's left edge and the content in all
   * the room beside it, with a gutter between them. The rail, the title and the tools stand in one place
   * from screen to screen. A screen for reading or filling in keeps its column, in the middle of that room.
   */
  .screen:has(.bottom-nav) {
    --rail: 12rem;
    --gutter: var(--space-2);
    max-width: none;
    margin: 0;
    padding-left: calc(var(--rail) + var(--gutter));
    padding-right: var(--gutter);
  }
  .screen:has(.bottom-nav) .screen-nav {
    position: fixed;
    top: 0;
    bottom: 0;
    left: 0;
    width: var(--rail);
  }
  /* A rule page lays out its own columns in that room, whatever width it asks for without the rail. */
  .screen:has(.bottom-nav):has(.rule-reader) {
    max-width: none;
  }
  .screen:has(.bottom-nav):not(.wide, :has(.rule-reader)) > .screen-main,
  .screen:has(.bottom-nav):not(.wide, :has(.rule-reader)) > .screen-wait,
  .screen:has(.bottom-nav):not(.wide, :has(.rule-reader)) .dockwrap {
    width: 100%;
    max-width: var(--screen-max);
    margin-inline: auto;
  }
}
/* A wide window keeps the content clear of the rail and of its own edge. */
@media (min-width: 100em) and (min-height: 40em) {
  .screen:has(.bottom-nav) {
    --gutter: var(--space-6);
  }
}
.screen-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
  padding: 10px var(--space-4) var(--space-2);
  border-bottom: 3px double var(--rule);
}
/* A title that grows by a line moves neither Back nor the tools. */
.screen-head > :not(.screen-titles) {
  align-self: flex-start;
}
.screen-head.sticky {
  position: sticky;
  top: 0;
  z-index: 2;
  background: var(--paper);
}
html:has(.screen-head.sticky) {
  --head-room: var(--head-height, 6rem);
  scroll-padding-top: 8rem;
}
/*
 * The header stays in view, so that the way back, the search and the menu are always one tap away.
 * On a low or a very narrow window it scrolls with the page: there it would take the screen.
 */
@media (min-height: 38em) and (min-width: 20em) {
  .screen-head {
    position: sticky;
    top: 0;
    z-index: 2;
    background: var(--paper);
  }
  /* What else pins itself to the top stands under this. */
  html:has(.screen-head) {
    --head-room: var(--head-height, 6rem);
    scroll-padding-top: calc(var(--head-height, 6rem) + var(--space-2));
  }
}
.screen-titles {
  /* The viewport share keeps the title beside Back under enlarged text. */
  flex: 1 1 min(9rem, 40vw);
  min-width: 0;
  overflow-wrap: break-word;
}
/* Back takes room too: on a small phone the title gives way, so the tools stay on the first row. */
:where(.screen-head:has(> .iconlink)) .screen-titles {
  flex-basis: min(7rem, 35vw);
}
/* A narrow phone: the margins around Back and the tools are the title's, so that its words stay whole. */
@media (width < 22em) {
  .screen-head:has(> .iconlink) {
    column-gap: var(--space-1);
    padding-right: var(--space-2);
  }
  .screen-head:has(> .iconlink) .head-tools {
    gap: var(--space-1);
  }
}
/* Enlarged text: the title gets its own row under Back and the tools, so no word is split. */
@media (max-width: 17em) {
  .screen-titles {
    flex-basis: 100%;
    order: 1;
  }
}
.head-title {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
}
/* A small phone gives a long name one line more. */
@media (width < 22em) {
  .screen-titles .head-title {
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }
}
/* Enlarged text holds few words to a line. */
@media (width < 20em) {
  .screen-titles .head-title,
  .screen-titles .screen-subtitle {
    -webkit-line-clamp: 4;
    line-clamp: 4;
  }
}
.screen-head.stacked .screen-titles {
  flex-basis: 100%;
  order: 1;
}
@media (min-width: 64em) {
  .screen-titles h1 {
    font-size: 2.5rem;
  }
}
.screen-sub {
  min-height: 1lh;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: var(--space-2);
}
.screen-subtitle {
  flex: 1 1 5rem;
  min-width: 0;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
}
/* One width for every status word, so that a change of status never wraps the header anew. */
.screen-sub > .tag {
  flex: 0 0 6.5rem;
}
/* No box of its own, and what it says stands at the foot, where the header's growth does not reach it. */
.screen-wait {
  display: contents;
}
.screen-wait > * {
  margin-inline: var(--space-4);
}
.screen-wait > :first-child {
  margin-top: auto;
}
.screen-main {
  /* Keeps the raised pool name links below the dock and the panel. */
  isolation: isolate;
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 0 var(--space-4) var(--space-3);
}
.screen-main > * {
  flex: none;
}
.screen-main > .screen-grow {
  flex: 1 0 0;
}
.screen-foot {
  position: sticky;
  bottom: 0;
  background: var(--paper);
}
html:has(.screen) {
  scroll-padding-bottom: 12rem;
}
html:has(.over) {
  scroll-padding-bottom: 20rem;
}
.dockwrap {
  position: relative;
}
/* Hidden, not removed: the dock keeps its height, so nothing above it moves. */
.dockwrap.covered > .dock {
  visibility: hidden;
}
.over {
  /* Above the raised title and pool name links. */
  z-index: 3;
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  max-height: 60dvh;
  overflow: auto;
  padding: 10px var(--space-4);
  background: var(--paper-raised);
  border-top: 1px solid var(--rule);
}
.skip {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.skip:focus {
  position: static;
  width: auto;
  height: auto;
  clip-path: none;
  padding: var(--space-3) var(--space-4);
}
/* Room to scroll the last rows above the panel. */
.screen:has(.over) {
  --over-room: 8rem;
  min-height: calc(100dvh + var(--over-room));
}
/* What lies behind this panel can still be used, so all of it must scroll clear of the panel. */
.screen.loose:has(.over) {
  --over-room: 60dvh;
}
html:has(.screen.loose .over) {
  scroll-padding-bottom: calc(60dvh + 5rem);
}
.screen:has(.over) .screen-main::after {
  content: "";
  flex: none;
  height: var(--over-room);
}
/* 38em exceeds 609px only with enlarged text. */
@media (min-height: 609px) and (max-height: 38em) {
  .screen-foot {
    position: static;
  }
  .screen-foot,
  .dockwrap,
  .dock {
    display: contents;
  }
  /* The foot scrolls with the page, but what happened, with Undo or Retry, stays in sight. */
  .dock-status {
    position: sticky;
    bottom: 0;
    z-index: 1;
    padding: 10px var(--space-4);
    background: var(--paper-raised);
    border-top: 1px solid var(--rule);
  }
  .dock-action {
    padding: 10px var(--space-4);
    background: var(--paper-raised);
  }
  html:has(.dock-status) {
    scroll-padding-bottom: calc(6rem + 30px);
  }
  .dock-status:has(.strip.empty) {
    position: static;
    background: none;
    border-color: transparent;
  }
  .over {
    position: fixed;
    max-height: 75dvh;
  }
  .screen:has(.over) {
    padding-bottom: 75dvh;
    min-height: calc(175dvh + var(--over-room));
  }
  html:has(.screen.loose .over) {
    scroll-padding-bottom: calc(75dvh + 1rem);
  }
}
/* A zoomed phone is narrow and low at once: a fixed foot would leave a slot for the screen itself. */
@media (max-height: 19em), (max-width: 16em) and (max-height: 30em) {
  .screen-foot {
    position: static;
  }
  .screen-foot,
  .dockwrap,
  .dock {
    display: contents;
  }
  .dock-status {
    position: sticky;
    bottom: 0;
    z-index: 1;
    padding: 10px var(--space-4);
    background: var(--paper-raised);
    border-top: 1px solid var(--rule);
  }
  .dock-action {
    padding: 10px var(--space-4);
    background: var(--paper-raised);
  }
  html:has(.dock-status) {
    scroll-padding-bottom: calc(6rem + 30px);
  }
  .dock-status:has(.strip.empty) {
    position: static;
    background: none;
    border-color: transparent;
  }
  .over {
    position: fixed;
    max-height: 75dvh;
  }
  .screen:has(.over) {
    padding-bottom: 75dvh;
    min-height: calc(175dvh + var(--over-room));
  }
  html:has(.screen.loose .over) {
    scroll-padding-bottom: calc(75dvh + 1rem);
  }
}
/* Enlarged text: a panel takes more of the screen, so that its choices are in it. */
@media (max-width: 19em) and (min-height: 500px) {
  .over {
    max-height: 85dvh;
  }
}
.over:has(.slip) {
  scroll-padding-bottom: 6rem;
}
@media (max-height: 600px) {
  .screen-foot:has(.bottom-nav) {
    bottom: -3.75rem;
  }
  /* The navigation tucked away below the edge comes back while it has the focus. */
  .screen-foot:has(.bottom-nav :focus-visible) {
    bottom: 0;
  }
}
</style>
