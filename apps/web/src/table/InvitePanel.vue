<script setup lang="ts">
import { onMounted, onUnmounted, ref, useId } from "vue";
import AppIcon from "../components/AppIcon.vue";
import { useCloseOnBack } from "../components/close-on-back";
import JoinCode from "./JoinCode.vue";

/** The way in for players. It covers the whole screen, so that nothing of the table is shown to who scans it. */
const { code, seats } = defineProps<{
  code: string;
  seats: { id: string; name: string; player: string | null; away: boolean }[];
}>();
const emit = defineEmits<{ close: [] }>();
const heading = useId();
const root = ref<HTMLElement>();
useCloseOnBack(
  () => true,
  () => emit("close"),
);
let opener: HTMLElement | null = null;

onMounted(() => {
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  root.value?.focus({ preventScroll: true });
});
onUnmounted(() => {
  // What opened it may be gone once somebody has joined.
  if (opener?.isConnected) opener.focus({ preventScroll: true });
  else document.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
});

/** Tab goes round inside it. The code shown big keeps its own round. */
function keepInside(event: KeyboardEvent) {
  if (event.defaultPrevented || !root.value) return;
  const inside = [...root.value.querySelectorAll<HTMLElement>("button, summary, a[href]")];
  const [edge, other] = event.shiftKey ? [inside[0], inside.at(-1)] : [inside.at(-1), inside[0]];
  if (document.activeElement !== edge && document.activeElement !== root.value) return;
  event.preventDefault();
  other?.focus();
}
</script>

<template>
  <div
    ref="root"
    class="invite-cover"
    role="dialog"
    aria-modal="true"
    :aria-labelledby="heading"
    tabindex="-1"
    @keydown.esc="emit('close')"
    @keydown.tab="keepInside"
  >
    <section class="invite-in panel">
      <h2 :id="heading">
        Invite players
      </h2>
      <JoinCode :code="code" />
      <ul
        v-if="seats.length"
        class="table-list"
      >
        <li
          v-for="seat in seats"
          :key="seat.id"
        >
          <span>{{ seat.name }}</span>
          <span
            class="tag"
            :class="seat.player ? 'tone-ink' : 'tone-plain'"
          ><AppIcon
            :name="seat.player ? 'people' : 'paper'"
            :size="16"
          />{{ seat.player ? `Played by ${seat.player}${seat.away ? ", not connected" : ""}` : "No player yet" }}</span>
        </li>
      </ul>
      <div class="invite-foot">
        <button
          type="button"
          class="btn primary"
          @click="emit('close')"
        >
          Done
        </button>
      </div>
    </section>
  </div>
</template>

<style>
.invite-cover {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  overflow-y: auto;
  padding: var(--space-4);
  background: var(--paper);
}
/* A card in the middle of the cover: the code to scan at the left, the room code and what to do with it at the right. */
.invite-in {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  width: 100%;
  max-width: 38rem;
  margin: auto;
  padding: var(--space-4) var(--space-6);
  overflow-wrap: anywhere;
}
.invite-foot {
  display: flex;
  justify-content: flex-end;
}
.invite-in .join-code:not(.big) {
  display: grid;
  grid-template-columns: 12rem minmax(0, 1fr);
  align-items: start;
  gap: var(--space-3) var(--space-6);
}
.invite-in .join-code:not(.big) > * {
  grid-column: 2;
}
.invite-in .join-code:not(.big) svg {
  grid-area: 1 / 1 / span 4;
  width: 12rem;
  /* Enlarged text makes 12rem wider than a phone's card. */
  max-width: 100%;
}
.invite-in .join-code:not(.big) .unreachable {
  grid-column: 1 / -1;
}
.invite-in .join-code:not(.big) .room {
  display: block;
  padding-top: var(--space-1);
  /* The code stays on one line on a narrow phone with enlarged text. */
  font: 700 min(2.25rem, 11vw)/1.1 ui-monospace, Consolas, monospace;
  letter-spacing: 0.12em;
}
/* A phone has the code to scan first and the rest under it. */
@media (max-width: 34em) {
  .invite-in {
    padding: var(--space-3) var(--space-4);
  }
  .invite-in .join-code:not(.big) {
    grid-template-columns: minmax(0, 1fr);
  }
  .invite-in .join-code:not(.big) > *,
  .invite-in .join-code:not(.big) svg {
    grid-area: auto;
  }
}
</style>
