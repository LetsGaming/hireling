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
.panel-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
}
/* With enlarged text the title wraps inside its own space and the close button stays on its line. */
.panel-head > h2 {
  flex: 1 1 0;
  min-width: 0;
}
.panel-head > .link {
  flex: none;
}
</style>
