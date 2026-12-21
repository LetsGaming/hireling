<script setup lang="ts">
import type { ConditionInstance, Target } from "@hireling/shared";
import { nextTick, onMounted, onUnmounted, ref, watch } from "vue";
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
  /** One line that never grows and scrolls sideways; a tap on words without a rule opens the list. */
  strip?: boolean;
  /** Where conditions are given another way. */
  noAdd?: boolean;
}>();
const emit = defineEmits<{ add: []; list: [] }>();
const store = useSession();

/** The condition without a rule that is shown in full. */
const opened = ref("");

const line = ref<HTMLElement>();
/** More than the line shows: the button beside it, which always holds its place, then says how many there are. */
const more = ref(false);
function measure() {
  const element = line.value;
  more.value = Boolean(strip && element && conditions.length > 1 && element.scrollWidth > element.clientWidth + 1);
}
let watched: ResizeObserver | undefined;
onMounted(() => {
  if (!strip || !line.value) return;
  watched = new ResizeObserver(measure);
  watched.observe(line.value);
  void document.fonts?.ready.then(measure);
});
onUnmounted(() => watched?.disconnect());
watch(
  () => conditions.map((held) => held.instance).join(),
  () => void nextTick(measure),
);

/** A browser leaves a control that barely peeks out of the line where it is; a keyboard needs all of it. */
function reveal(event: FocusEvent) {
  const target = event.target as HTMLElement;
  if (strip && target.matches(":focus-visible")) target.scrollIntoView({ block: "nearest", inline: "nearest" });
}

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
    :class="{ strip, more, none: !conditions.length }"
  >
    <div
      ref="line"
      class="fit"
      @focusin="reveal"
    >
      <span
        v-if="strip && !conditions.length"
        class="sub no-conditions"
      >No conditions</span>
      <template
        v-for="held in conditions"
        :key="held.instance"
      >
        <!-- With an entry to read, the name opens it and only the cross removes. -->
        <span
          v-if="ruleOf(held)"
          class="chip linked"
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
          :class="{ open: opened === held.instance }"
        >
          <button
            type="button"
            class="chip-read"
            :aria-expanded="strip ? undefined : opened === held.instance"
            @click="strip ? emit('list') : (opened = opened === held.instance ? '' : held.instance)"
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
      v-if="strip"
      type="button"
      class="chip all"
      :class="{ idle: !more }"
      :aria-label="`All ${conditions.length} conditions`"
      @click="emit('list')"
    >
      <span>All</span> <span>{{ conditions.length }}</span>
    </button>
    <button
      v-if="!noAdd"
      type="button"
      class="chip add"
      :aria-label="strip ? `Add condition${who ? ` to ${who}` : ''}` : undefined"
      :disabled="!store.online"
      @click="emit('add')"
    >
      <AppIcon
        name="plus"
        :size="18"
      />
      <span v-if="strip">Add</span>
      <span v-else>Add condition<span
        v-if="who"
        class="sr"
      >{{ ` to ${who}` }}</span></span>
    </button>
    <p
      v-if="!noAdd && !store.online"
      class="sr"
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
.chips.strip {
  flex-wrap: nowrap;
  min-width: 0;
}
/* The scrollbar lies in the padding below, so the chips keep their height where one is drawn. */
.chips.strip .fit {
  /* Holds what a chip hides for screen readers, which would otherwise widen the page. */
  position: relative;
  display: flex;
  flex: 1;
  align-items: flex-start;
  gap: var(--space-2);
  min-width: 0;
  margin-bottom: calc(-1 * var(--space-2));
  padding-bottom: var(--space-2);
  overflow: auto hidden;
  scrollbar-width: thin;
}
/* What the line cuts off fades out towards the button that has all of it. */
.chips.strip.more .fit {
  mask-image: linear-gradient(to right, #000 calc(100% - 1.5rem), transparent);
}
.chips.strip.more .fit:focus-within {
  mask-image: none;
}
.chips.strip > .chip {
  flex: none;
  align-self: flex-start;
}
.chips.strip > .chip.all {
  flex-direction: column;
  justify-content: center;
  gap: 0;
  width: 2.75rem;
  min-width: 0;
  padding: 0;
  line-height: 1.1;
  font-weight: 700;
}
.chips.strip > .chip.all.idle {
  visibility: hidden;
}
.no-conditions {
  align-self: center;
  white-space: nowrap;
}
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
/* Room for a readable part of the name. */
.chips.strip .fit .chip.linked {
  min-width: min(8rem, 100%);
  max-width: min(12rem, 100%);
}
/* Over the border of the chip, so that each half is as tall as the chip itself. */
.chip-read,
.chip-remove {
  margin-block: -1px;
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
  color: var(--ink);
}
.chip-remove:disabled {
  color: var(--soot);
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
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-control);
  background: var(--paper-raised);
}
.chip.linked {
  color: var(--condition);
}
.chip.add {
  background: none;
  border-color: transparent;
  color: var(--lantern-ink);
  text-decoration: underline;
  text-underline-offset: 3px;
}
.chip.add:disabled {
  color: var(--soot);
}
</style>
