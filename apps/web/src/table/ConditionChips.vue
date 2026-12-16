<script setup lang="ts">
import type { ConditionInstance, Target } from "@hireling/shared";
import { nextTick, onMounted, onUnmounted, ref, useTemplateRef, watch } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../components/AppIcon.vue";
import { useSession } from "./session";
import { rulePath } from "./rules";
import { conditionName } from "./sheet";

const { conditions, target, who = "", strip = false, noAdd = false } = defineProps<{
  conditions: ConditionInstance[];
  target: Target;
  /** Named in the button labels when several people's chips share a screen. */
  who?: string;
  /** Rows that never grow: what does not fit is counted on a button that opens the list. */
  strip?: boolean;
  /** Where conditions are given another way. */
  noAdd?: boolean;
}>();
const emit = defineEmits<{ add: []; list: [] }>();
const store = useSession();

/** The condition without a rule that is shown in full. */
const opened = ref("");

const area = useTemplateRef<HTMLElement>("area");
const more = useTemplateRef<HTMLElement>("more");
const shown = ref(Infinity);

/** How many of the chips, in order, the rows hold when they break as a wrapping flex line does. */
function fitting(widths: number[], room: number, rows: number): number {
  let row = 1;
  let used = 0;
  const first = widths.findIndex((width) => {
    if (used && used + width > room) {
      row += 1;
      used = 0;
    }
    used += width;
    return row > rows || used > room;
  });
  return first < 0 ? widths.length : first;
}

/** Chips that do not fit stay in place unseen, so their widths can still be measured. */
function fit() {
  const box = area.value;
  if (!strip || !box) return;
  const gap = parseFloat(getComputedStyle(box).columnGap) || 0;
  const widths = [...box.children].map((chip) => (chip as HTMLElement).offsetWidth + gap);
  // With enlarged text the button has a column of its own and takes nothing from the chips.
  const beside = getComputedStyle(box.parentElement as HTMLElement).display !== "contents";
  const button = beside && more.value ? more.value.offsetWidth + gap : 0;
  const room = box.clientWidth + button + gap;
  // The stylesheet lets the chips wrap where there is height for a second row.
  const lines = getComputedStyle(box).flexWrap === "wrap" ? 2 : 1;
  if (fitting(widths, room, lines) === widths.length) {
    shown.value = Infinity;
    return;
  }
  // The button takes its own width before any chip is placed; about 3rem until it is drawn.
  const left = room - (beside ? button || 56 : 0);
  shown.value = Math.max(1, fitting(widths, left, lines));
}

let observer: ResizeObserver | undefined;
onMounted(() => {
  const box = area.value;
  if (!strip || !box || typeof ResizeObserver === "undefined") return;
  observer = new ResizeObserver(fit);
  // Fitting gives the same answer with or without the button, so its own effect on the width settles.
  observer.observe(box);
  void document.fonts?.ready.then(fit);
});
onUnmounted(() => observer?.disconnect());
watch(
  () => [conditions.map((c) => c.instance).join(), store.online],
  // Twice: the first pass may draw the button, whose real width the second one uses.
  () => void nextTick(fit).then(() => nextTick(fit)),
  { immediate: true },
);

const ruleOf = (held: ConditionInstance) =>
  store.definition?.conditions.find((c) => c.id === held.condition)?.ruleEntry;

function remove(held: ConditionInstance) {
  const name = conditionName(store.definition, held);
  store.send(
    { type: "condition.remove", target, instance: held.instance },
    { done: `${name} removed${who ? ` from ${who}` : ""}`, short: `Removing ${name}` },
  );
}
</script>

<template>
  <div
    class="chips"
    :class="{ strip, none: !conditions.length }"
  >
    <div
      ref="area"
      class="fit"
    >
      <template
        v-for="(held, index) in conditions"
        :key="held.instance"
      >
        <!-- With an entry to read, the name opens it and only the cross removes. -->
        <span
          v-if="ruleOf(held)"
          class="chip linked"
          :class="{ unfit: index >= shown }"
        >
          <RouterLink
            class="chip-read"
            :to="rulePath(ruleOf(held)!)"
            :aria-label="`${conditionName(store.definition, held)}: read the rule`"
          >
            <span class="chip-text">{{ conditionName(store.definition, held) }}</span><AppIcon
              name="go"
              :size="14"
            />
          </RouterLink>
          <button
            type="button"
            class="chip-remove"
            :disabled="!store.online"
            @click="remove(held)"
          >
            <AppIcon
              name="no"
              class="remove"
              :size="16"
            /><span class="sr">Remove {{ conditionName(store.definition, held) }}{{ who ? ` from ${who}` : "" }}</span>
          </button>
        </span>
        <!-- A tap on the words reads them in full: only the cross removes. -->
        <span
          v-else
          class="chip linked"
          :class="{ unfit: index >= shown, open: opened === held.instance }"
        >
          <button
            type="button"
            class="chip-read"
            :aria-expanded="opened === held.instance"
            @click="opened = opened === held.instance ? '' : held.instance"
          >
            <span class="chip-text">{{ conditionName(store.definition, held) }}</span>
          </button>
          <button
            type="button"
            class="chip-remove"
            :disabled="!store.online"
            @click="remove(held)"
          >
            <AppIcon
              name="no"
              class="remove"
              :size="16"
            /><span class="sr">Remove {{ conditionName(store.definition, held) }}{{ who ? ` from ${who}` : "" }}</span>
          </button>
        </span>
      </template>
    </div>
    <button
      v-if="strip && conditions.length > shown"
      ref="more"
      type="button"
      class="chip more"
      @click="emit('list')"
    >
      <span
        class="plus"
        aria-hidden="true"
      >+</span>{{ conditions.length - shown }}<span class="word"> more</span><span class="sr"> conditions</span>
    </button>
    <button
      v-if="!noAdd"
      type="button"
      class="chip add"
      :class="{ holds: conditions.length }"
      :disabled="!store.online"
      @click="emit('add')"
    >
      <template v-if="store.online">
        <AppIcon
          name="plus"
          :size="18"
        /><span
          v-if="strip && conditions.length"
          aria-hidden="true"
        >Add</span><span :class="{ sr: strip && conditions.length }">Add condition<span
          v-if="who"
          class="sr"
        >{{ ` to ${who}` }}</span></span>
      </template>
      <template v-else>
        <AppIcon
          name="plus"
          :size="18"
        />
        <span aria-hidden="true">{{ strip && conditions.length ? "Add" : "Add condition" }}</span>
        <span class="sr">Adding a condition{{ who ? ` to ${who}` : "" }} needs a connection.</span>
      </template>
    </button>
    <p
      v-if="!strip && !noAdd && !store.online"
      class="sub why"
    >
      Changing conditions needs a connection.
    </p>
  </div>
</template>

<style>
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.chips .chip.open .chip-text {
  overflow: visible;
  white-space: normal;
}
.chips .fit {
  display: contents;
}
.chips > .why {
  flex: 1 1 100%;
}
.chips.strip {
  flex-wrap: nowrap;
  min-width: 0;
}
.chips.strip .fit {
  position: relative;
  display: flex;
  flex: 1;
  gap: var(--space-2);
  min-width: 0;
  overflow: hidden;
}
.chips.strip > .chip {
  flex: none;
}
/* The row keeps its height while empty, so that nothing moves later: what is in it starts at the top left. */
.chips.strip {
  align-items: flex-start;
}
.chips.strip.none {
  justify-content: flex-start;
}
/* Empty, it takes no room and no gap. */
.chips.strip.none .fit {
  display: none;
}
/* The same width shown or not, so that fitting gives one answer. */
.chips.strip .fit .chip {
  flex: none;
  width: max-content;
  min-width: 3.5rem;
  max-width: min(9rem, 100%);
}
/* The row clips what sticks out of it, so the focus ring goes inside. */
.chips.strip .fit .chip:focus-visible,
.chips.strip .fit .chip :focus-visible {
  outline-offset: -5px;
}
/* Two targets in one chip: the name reads, the cross removes. */
.chips .chip.linked,
.sheet-strip .chips .chip.linked {
  align-items: stretch;
  gap: 0;
  padding: 0;
}
/* Room for a readable part of the name; what has none left is counted instead. */
.chips.strip .fit .chip.linked {
  min-width: min(8rem, 100%);
  max-width: min(12rem, 100%);
}
/* Over the border of the chip, so that each half is as tall as the chip itself. */
.chip-read,
.chip-remove {
  margin-block: -2px;
}
.chip-read {
  display: inline-flex;
  flex: 1;
  align-items: center;
  gap: 4px;
  min-width: 2.75rem;
  padding: 0 4px 0 10px;
  color: inherit;
  text-decoration: none;
  background: none;
  border: 0;
}
.chip-remove {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 3rem;
  padding: 0;
  background: none;
  border: 0;
  border-left: 1px solid var(--rule-strong);
}
/* Offline the chips still say what applies, so only the way to remove one goes. */
.chip-remove:disabled {
  display: none;
}
.chip-read:has(+ .chip-remove:disabled) {
  padding-right: 10px;
}
.chips .chip.more {
  gap: 0;
}
.chip.more .plus {
  display: none;
}
.chip.more .word {
  white-space: pre;
}
.chips.strip .fit .chip.unfit {
  position: absolute;
  top: 0;
  left: 0;
  visibility: hidden;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 3rem;
  min-width: 3rem;
  max-width: 100%;
  padding: 0 14px;
  overflow-wrap: break-word;
  border: 2px solid var(--rule-strong);
  border-radius: var(--radius-control);
  background: var(--paper-raised);
}
.chip.add {
  background: none;
  border-style: dashed;
}
.chips .chip:disabled {
  opacity: 1;
}
.chips .chip.add:disabled {
  padding: 0 12px;
}
</style>
