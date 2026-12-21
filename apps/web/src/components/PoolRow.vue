<script setup lang="ts">
import { computed } from "vue";
import AppIcon from "./AppIcon.vue";
import RoleIcon from "./RoleIcon.vue";
import { MAX_BOXES } from "./boxes";
import type { PoolRowProps } from "./types";

const {
  label,
  value,
  min = 0,
  max = undefined,
  role,
  mark = undefined,
  valueWord,
  scopeLabel = undefined,
  who = undefined,
  thresholds = [],
  note = undefined,
  href = undefined,
  changed = false,
  locked = false,
  level = 2,
} = defineProps<PoolRowProps>();

const emit = defineEmits<{
  step: [delta: -1 | 1];
  /** `box` is the tapped box counted from 1, or undefined when no single box was hit. */
  set: [box: number | undefined];
}>();

const atMin = computed(() => locked || value <= min);
const atMax = computed(() => locked || (max !== undefined && value >= max));
const of = computed(() => (who ? ` for ${who}` : ""));
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
/** A limit the pool cannot pass would only read as trouble that is not there. */
const reachable = computed(() => thresholds.filter((t) => max === undefined || t.above < max));
/** A limit still ahead is named as one; once crossed, the note under the row says so. */
const word = computed(() =>
  [valueWord, ...reachable.value.filter((t) => value <= t.above).map((t) => `limit ${t.above}: ${lower(t.label)}`)].join(", "),
);
const limits = computed(() => new Set(reachable.value.map((threshold) => threshold.above)));

function pick(event: MouseEvent) {
  const box = (event.target as Element).closest<HTMLElement>("[data-box]");
  emit("set", box ? Number(box.dataset.box) : undefined);
}
</script>

<template>
  <li
    class="pool"
    :class="[`role-${role}`, { changed, locked }]"
  >
    <div class="pool-info">
      <component
        :is="`h${level}`"
        class="pool-name"
      >
        <component
          :is="href ? 'a' : 'span'"
          class="pool-title"
          :href="href"
        >
          <RoleIcon
            :role="role"
            :mark="mark"
          />{{ label }}
          <span
            v-if="scopeLabel"
            class="pool-scope"
          >{{ scopeLabel }}</span>
          <AppIcon
            v-if="href"
            name="go"
            :size="14"
          />
        </component>
      </component>
      <p class="pool-value">
        <span class="pool-figure">
          <span class="pool-num">{{ value }}</span><span
            v-if="max !== undefined"
            class="pool-max"
          >/{{ max }}</span>
        </span>
        {{ " " }}<span class="pool-word">{{ word }}</span>
        <!-- Said, not shown: the header says offline, and a longer line would move the steps. -->
        <span
          v-if="locked"
          class="sr"
        >, needs a connection</span>
      </p>
    </div>
    <div class="pool-step">
      <template v-if="role === 'harm'">
        <button
          type="button"
          class="step-btn"
          :disabled="atMin"
          :aria-label="`Heal ${label} by one${of}`"
          @click="emit('step', -1)"
        >
          <AppIcon name="minus" />Heal
        </button>
        <button
          type="button"
          class="step-btn"
          :disabled="atMax"
          :aria-label="`Hurt: ${label} by one${of}`"
          @click="emit('step', 1)"
        >
          <AppIcon name="plus" />Hurt
        </button>
      </template>
      <template v-else>
        <button
          type="button"
          class="step-btn worded"
          :disabled="atMin"
          :aria-label="`Spend ${label}: one less${of}`"
          @click="emit('step', -1)"
        >
          <AppIcon name="minus" />Spend
        </button>
        <button
          type="button"
          class="step-btn worded"
          :disabled="atMax"
          :aria-label="`Gain ${label}: one more${of}`"
          @click="emit('step', 1)"
        >
          <AppIcon name="plus" />Gain
        </button>
      </template>
    </div>
    <!-- For pointing only: the steps beside it do the same from a keyboard. -->
    <button
      v-if="max !== undefined && max <= MAX_BOXES"
      type="button"
      class="track"
      aria-hidden="true"
      tabindex="-1"
      :disabled="locked"
      @click="pick"
    >
      <span
        class="boxes"
        :class="{ cross: mark === 'cross' }"
        aria-hidden="true"
      >
        <span
          v-for="n in max"
          :key="n"
          class="box"
          :class="{ on: n <= value, limit: limits.has(n) }"
          :data-box="n"
        />
      </span>
      <span class="sr">{{ `Set ${label}, now ${value} of ${max}` }}</span>
    </button>
    <p
      v-if="note"
      class="pool-note"
    >
      <AppIcon
        name="down"
        :size="16"
      />{{ note }}
    </p>
  </li>
</template>

<style>
.pool {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  column-gap: var(--space-3);
  padding-top: var(--space-1);
  border-bottom: 1px solid var(--rule);
  color: var(--ink);
}
.pool.changed {
  background: var(--paper-raised);
  outline: 2px solid var(--ink);
  border-radius: var(--radius-sheet);
  margin-inline: -6px;
  padding-inline: 6px;
}
.pool-info {
  flex: 1 1 7.5rem;
  min-width: 0;
}
.pool-name {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  font: 700 1.0625rem/1.4 var(--font-sans);
}
.pool-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow-wrap: anywhere;
}
/* Enlarged text: the name takes a line rather than splitting beside what names the pool's owner. */
@media (max-width: 19em) {
  .pool-title {
    flex-wrap: wrap;
  }
}
/* The link is 44px high and overlaps the value below it, so it must paint above it. */
a.pool-title {
  position: relative;
  z-index: 1;
  min-height: 3rem;
  min-width: 2.75rem;
  padding-block: 10px;
  margin: -4px 0 -16px;
  color: inherit;
  text-decoration: none;
}
.pool-scope {
  flex: none;
  white-space: nowrap;
  font-weight: 400;
}
.pool-value {
  font-family: var(--font-serif);
  font-weight: 700;
  line-height: 1;
}
.pool-figure {
  white-space: nowrap;
}
.pool-num {
  font-size: 2.5rem;
}
.pool-max {
  font-size: 1.5rem;
  color: var(--soot);
}
.pool-word {
  font: 500 1rem/1.3 var(--font-sans);
  color: var(--soot);
}
.pool-note {
  flex: 1 1 100%;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 1rem;
  color: var(--soot);
}
.pool-step {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.step-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  min-width: 4.75rem;
  min-height: 3rem;
  padding: 0 var(--space-2);
  background: var(--paper-raised);
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-control);
  font-weight: 700;
}
.step-btn:hover:not(:disabled) {
  filter: brightness(1.12);
}
.step-btn:active:not(:disabled) {
  background: var(--paper-sunken);
}
.track {
  display: flex;
  flex: 0 0 100%;
  justify-content: flex-start;
  align-items: center;
  min-height: 3rem;
  max-width: 100%;
  padding: 0;
  background: none;
  border: 0;
}
/* The boxes are the value: they stay as clear offline as online. */
.track:disabled {
  color: inherit;
}
.role-harm .pool-name,
.role-harm .boxes {
  color: var(--harm);
}
.role-own .pool-name,
.role-own .boxes {
  color: var(--resource);
}
.role-party .pool-name,
.role-party .boxes {
  color: var(--party);
}
.role-gm .pool-name,
.role-gm .boxes {
  color: var(--gm);
}
.boxes {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}
.box {
  width: var(--pool-box);
  height: var(--pool-box);
  border: 2px solid var(--rule-strong);
  border-radius: var(--radius-sheet);
}
.box.limit {
  margin-right: var(--space-2);
  box-shadow: 7px 0 0 -3px var(--ink);
}
.role-party .box {
  border-radius: var(--radius-pill);
}
.role-gm .box {
  transform: rotate(45deg) scale(0.76);
}
.role-harm .box.on {
  border-color: currentColor;
  background:
    linear-gradient(to top left, transparent calc(50% - 3px), currentColor calc(50% - 2px), currentColor calc(50% + 2px), transparent calc(50% + 3px)),
    color-mix(in srgb, currentColor 24%, transparent);
}
.role-harm .cross .box.on {
  background:
    linear-gradient(to top left, transparent calc(50% - 2px), currentColor calc(50% - 1px), currentColor calc(50% + 1px), transparent calc(50% + 2px)),
    linear-gradient(to top right, transparent calc(50% - 2px), currentColor calc(50% - 1px), currentColor calc(50% + 1px), transparent calc(50% + 2px)),
    color-mix(in srgb, currentColor 24%, transparent);
}
.role-own .box.on,
.role-party .box.on,
.role-gm .box.on {
  border-color: currentColor;
  background: currentColor;
}
/* A short phone has to fit every pool above the dock: the boxes share a line with the steps. */
@media (max-height: 60em) and (min-width: 20em) {
  .pool {
    padding-top: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      "info info"
      "track step"
      "note note";
    column-gap: var(--space-2);
  }
  .pool-info {
    grid-area: info;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: var(--space-3);
  }
  .pool-num {
    font-size: 1.75rem;
  }
  .pool-step {
    grid-area: step;
    justify-self: end;
  }
  .pool > .track {
    grid-area: track;
    min-height: 2.75rem;
  }
  .pool-note {
    grid-area: note;
  }
  .pool .step-btn {
    min-height: 2.75rem;
  }
  .pool .boxes {
    gap: 2px;
  }
  .pool .box {
    width: 1.125rem;
    height: 1.125rem;
  }
}
/* The narrowest phones: smaller boxes and steps keep a pool of eight on one line, above the dock. */
@media (min-width: 20em) and (max-width: 22em) and (max-height: 60em) {
  .pool {
    column-gap: var(--space-1);
  }
  .pool .box {
    width: 1rem;
    height: 1rem;
  }
  .pool-step {
    gap: var(--space-1);
  }
  .pool .step-btn {
    min-width: 4rem;
    padding: 0 var(--space-1);
  }
}
/* The word says it: a narrower phone keeps the room for the boxes instead of the sign. */
@media (max-width: 23em) {
  .step-btn.worded .icon {
    display: none;
  }
}
/* On one's own sheet the steps stand beside name and boxes, where the width lets a pool stay two lines. */
@media (max-height: 60em) and (min-width: 23em) {
  .sheet-pools .pool {
    grid-template-areas:
      "info step"
      "track step"
      "note note";
  }
  .sheet-pools .pool-info {
    align-self: end;
  }
  .sheet-pools .pool-step {
    align-self: center;
    gap: var(--space-1);
  }
  /* The boxes' tap area reaches up into the line of text, which takes no taps. */
  .sheet-pools .pool > .track {
    margin-top: calc(-1 * var(--space-2));
  }
  /* A linked name does: below it the boxes keep their own room. */
  .sheet-pools .pool:has(a.pool-title) > .track {
    margin-top: 0;
  }
}
@media (forced-colors: active) {
  /* Keeps the fill, both harm marks and the threshold, which the system palette would drop. */
  .pool .boxes {
    color: CanvasText;
  }
  .pool .box {
    forced-color-adjust: none;
    border-color: CanvasText;
  }
  .pool .box.limit {
    box-shadow: 7px 0 0 -3px CanvasText;
  }
}
</style>
