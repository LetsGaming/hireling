<script setup lang="ts">
import { inject, onMounted, onUnmounted, ref, useId } from "vue";
import { useCloseOnBack } from "../components/close-on-back";
import { modalPanel } from "../components/modal";

const { title, closeLabel = "Cancel" } = defineProps<{ title: string; closeLabel?: string }>();
const emit = defineEmits<{ close: [] }>();
const modal = inject(modalPanel, undefined);
const heading = useId();
const root = ref<HTMLElement>();
useCloseOnBack(
  () => true,
  () => emit("close"),
);
let opener: HTMLElement | null = null;

// Focus moves into the panel and goes back to what opened it.
onMounted(() => {
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  root.value?.focus({ preventScroll: true });
});
onUnmounted(() => opener?.focus({ preventScroll: true }));
</script>

<template>
  <section
    ref="root"
    class="panel-body"
    tabindex="-1"
    :role="modal ? 'dialog' : undefined"
    :aria-modal="modal ? 'true' : undefined"
    :aria-labelledby="heading"
    @keydown.esc="emit('close')"
  >
    <div class="panel-head">
      <h2 :id="heading">
        {{ title }}
      </h2>
      <button
        type="button"
        class="link"
        @click="emit('close')"
      >
        {{ closeLabel }}
      </button>
    </div>
    <slot />
  </section>
</template>

<style>
.panel-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  overflow-wrap: anywhere;
}
/* On a wide screen the choices stay together, not spread across it. */
.panel-body {
  width: 100%;
  max-width: 42rem;
  margin-inline: auto;
}
.panel-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
}
/* A title that has no room beside the button keeps its words whole and sends the button below. */
.panel-head > h2 {
  flex: 1 1 auto;
  min-width: 0;
}
.panel-head > .link {
  flex: none;
  margin-left: auto;
}
</style>
