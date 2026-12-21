<script setup lang="ts">
import { useId, watch } from "vue";
import AppIcon from "./AppIcon.vue";
import type { SlipAnswer } from "./types";

const {
  title,
  text,
  emphasis = undefined,
  answers = [],
  position = undefined,
  laterLabel = "Later",
  guardMs = 400,
  rule = undefined,
} = defineProps<{
  title: string;
  text: string;
  emphasis?: string | undefined;
  /** The first answer is the filled button. */
  answers?: SlipAnswer[];
  /** For example "1 of 2". */
  position?: string | undefined;
  laterLabel?: string;
  /** Taps are ignored for this long after a new reminder appears. */
  guardMs?: number;
  /** The address of the entry that explains this. */
  rule?: string | undefined;
}>();

const emit = defineEmits<{ answer: [id: string]; later: []; read: [] }>();
const heading = useId();

let shownAt = performance.now();
watch(
  () => `${title}\n${emphasis}\n${text}`,
  () => (shownAt = performance.now()),
);

/** A keyboard activation has `detail` 0 and cannot be a stray tap. */
const stray = (event: MouseEvent) => event.detail > 0 && performance.now() - shownAt < guardMs;

function answer(id: string, event: MouseEvent) {
  if (!stray(event)) emit("answer", id);
}
function later(event: MouseEvent) {
  if (!stray(event)) emit("later");
}
function read(event: MouseEvent) {
  event.preventDefault();
  if (!stray(event)) emit("read");
}
</script>

<template>
  <section
    class="slip"
    :aria-labelledby="heading"
  >
    <div class="slip-head">
      <AppIcon name="note" />
      <h2 :id="heading">
        {{ title }}
      </h2>
      <span v-if="position">{{ position }}</span>
      <button
        v-if="laterLabel"
        type="button"
        class="link"
        @click="later"
      >
        {{ laterLabel }}
      </button>
    </div>
    <p><b v-if="emphasis">{{ emphasis }}</b> {{ text }}</p>
    <a
      v-if="rule"
      class="link slip-rule"
      :href="rule"
      @click="read"
    >
      Read the rule
    </a>
    <div
      v-if="answers.length"
      class="slip-answers"
    >
      <button
        v-for="(option, index) in answers"
        :key="option.id"
        type="button"
        class="btn"
        :class="index === 0 ? 'solid' : 'line'"
        @click="answer(option.id, $event)"
      >
        {{ option.label }}
      </button>
    </div>
  </section>
</template>

<style>
.slip {
  background: var(--note);
  color: var(--on-note);
  border: 2px solid var(--on-note);
  border-radius: var(--radius-control);
  padding: var(--space-2) var(--space-3) var(--space-3);
  box-shadow: var(--shadow-lift);
  overflow-wrap: anywhere;
  animation: slip-rise 0.18s ease-out;
}
@keyframes slip-rise {
  from {
    transform: translateY(16px);
  }
  to {
    transform: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .slip {
    animation: none;
  }
}
.slip-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.slip-head h2 {
  flex: 1 1 0;
  min-width: 0;
}
.slip .link {
  color: var(--on-note);
}
.slip p {
  margin-bottom: 10px;
  font-size: 1.1875rem;
  line-height: 1.4;
}
.slip :focus-visible {
  outline-color: var(--on-note);
}
.slip-rule {
  margin-bottom: var(--space-2);
}
.slip-answers {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.slip-answers .btn {
  flex: 1 1 8rem;
}
.slip .btn.solid {
  background: var(--on-note);
  color: var(--note);
}
.slip .btn.line {
  border-color: var(--on-note);
  color: var(--on-note);
}
/* Enlarged text: tighter, and the answers stay at the foot of the panel while the words scroll. */
@media (max-width: 19em) {
  .slip {
    padding: var(--space-1) var(--space-2) var(--space-2);
  }
  .slip-head > .icon {
    display: none;
  }
  .slip-head h2 {
    flex-basis: 8rem;
    font-size: 1rem;
  }
  .slip-head .link {
    margin-left: auto;
    min-height: 2rem;
  }
  .slip p {
    margin-bottom: var(--space-1);
    font-size: 1rem;
    line-height: 1.3;
  }
  .slip-answers {
    position: sticky;
    bottom: -10px;
    margin-top: var(--space-3);
    padding-block: var(--space-1);
    background: var(--note);
  }
  /* The words fade out where they run under the answers, so that a cut line reads as more to scroll. */
  .slip-answers::before {
    content: "";
    position: absolute;
    right: 0;
    bottom: 100%;
    left: 0;
    height: var(--space-3);
    background: linear-gradient(transparent, var(--note));
    pointer-events: none;
  }
  .slip-answers .btn {
    flex: 1 1 5rem;
    min-width: 0;
    padding-inline: var(--space-1);
    font-size: 1rem;
    overflow-wrap: anywhere;
  }
}
</style>
