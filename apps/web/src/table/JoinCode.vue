<script setup lang="ts">
import { generate } from "lean-qr";
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from "vue";
import AppIcon from "../components/AppIcon.vue";
import CopyButton from "../components/CopyButton.vue";
import { useCloseOnBack } from "../components/close-on-back";
import { loopback, reachAdvice } from "./reach";

const { code, folded = false } = defineProps<{
  code: string;
  /** The QR code waits behind a heading of its own, so that the page stays short. */
  folded?: boolean;
}>();
const QUIET = 4;

const unreachable = loopback();
const big = ref(false);
const emit = defineEmits<{ big: [shown: boolean] }>();
watch(big, (shown) => emit("big", shown));
onBeforeUnmount(() => big.value && emit("big", false));
const close = useTemplateRef<HTMLButtonElement>("close");
const show = useTemplateRef<HTMLButtonElement>("show");

async function toggle(open: boolean) {
  big.value = open;
  await nextTick();
  (open ? close : show).value?.focus();
}
useCloseOnBack(
  () => big.value,
  () => void toggle(false),
);

/** Escape closes the big code alone, not what it lies in. */
function closeBig(event: KeyboardEvent) {
  if (!big.value) return;
  event.stopPropagation();
  void toggle(false);
}

/** While it covers the screen, Tab goes round inside it. */
function keepInside(event: KeyboardEvent) {
  if (!big.value) return;
  const inside = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("button")];
  const [edge, other] = event.shiftKey ? [inside[0], inside.at(-1)] : [inside.at(-1), inside[0]];
  if (document.activeElement !== edge) return;
  event.preventDefault();
  other?.focus();
}
const address = computed(() => `${location.origin}/join?code=${code}`);
const modules = computed(() => {
  const qr = generate(address.value);
  let path = "";
  for (let y = 0; y < qr.size; y++) {
    for (let x = 0; x < qr.size; x++) if (qr.get(x, y)) path += `M${x + QUIET} ${y + QUIET}h1v1h-1z`;
  }
  return { path, side: qr.size + 2 * QUIET };
});
</script>

<template>
  <div
    class="join-code"
    :class="{ big, folded }"
    :role="big ? 'dialog' : undefined"
    :aria-modal="big ? 'true' : undefined"
    :aria-label="big ? 'Join the table' : undefined"
    @keydown.esc="closeBig"
    @keydown.tab="keepInside"
  >
    <p class="join-say">
      {{ folded ? "Room code" : "Scan to join, or enter the room code" }} <b class="room">{{ code }}</b>
    </p>
    <CopyButton
      class="join-copy"
      :text="code"
      label="Copy the code"
    />
    <p
      v-if="unreachable"
      class="unreachable"
    >
      <AppIcon
        name="warn"
        :size="18"
      />{{ reachAdvice() }}
    </p>
    <component
      :is="folded ? 'details' : 'div'"
      v-if="!unreachable"
      :class="folded ? 'join-qr' : 'join-open'"
    >
      <summary v-if="folded">
        Show the QR code
      </summary>
      <svg
        :viewBox="`0 0 ${modules.side} ${modules.side}`"
        role="img"
        :aria-label="`QR code to join with room code ${code}`"
        shape-rendering="crispEdges"
      >
        <rect
          :width="modules.side"
          :height="modules.side"
          fill="#fff"
        />
        <path
          :d="modules.path"
          fill="#000"
        />
      </svg>
      <button
        v-if="big"
        ref="close"
        type="button"
        class="btn line"
        @click="toggle(false)"
      >
        Close
      </button>
      <button
        v-else
        ref="show"
        type="button"
        class="btn line"
        @click="toggle(true)"
      >
        Show the code full screen
      </button>
    </component>
  </div>
</template>

<style>
.join-code {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  overflow-wrap: anywhere;
}
/* Without the fold the code to scan comes first. */
.join-open {
  display: contents;
}
.join-open > .btn {
  order: 2;
}
.join-code:not(.folded) > .join-say,
.join-code:not(.folded) > .join-copy {
  order: 1;
}
.join-qr {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  width: 100%;
}
.join-qr summary {
  padding-block: var(--space-3);
  cursor: pointer;
}
.join-code.big .join-qr {
  align-items: center;
}
.join-code.big summary {
  display: none;
}
/* Black on white in both themes: cameras read it, and not every one reads it inverted. */
.join-code svg {
  width: 100%;
  max-width: 13rem;
  height: auto;
  border-radius: var(--radius-sheet);
}
.join-code.big {
  position: fixed;
  inset: 0;
  z-index: 50;
  align-items: center;
  justify-content: center;
  padding: var(--space-4);
  background: var(--paper);
  font-size: 1.5rem;
  text-align: center;
}
.join-code.big svg {
  width: min(80vw, 70vh);
  max-width: none;
}
.join-code.big .room {
  font-size: 2.5rem;
}
.unreachable {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  font-weight: 700;
}
.room {
  font-size: 1.25rem;
  letter-spacing: 0.08em;
  user-select: all;
}
</style>
