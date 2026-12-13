<script setup lang="ts">
import { generate } from "lean-qr";
import { computed } from "vue";
import AppIcon from "../components/AppIcon.vue";
import CopyButton from "../components/CopyButton.vue";

const { code } = defineProps<{ code: string }>();
const QUIET = 4;

// A loopback name points at the machine itself, so a phone following such a code would find nothing.
const unreachable = /^(localhost|.*\.localhost|127\..*|\[::1\]|0\.0\.0\.0)$/.test(location.hostname);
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
  <div class="join-code">
    <p
      v-if="unreachable"
      class="unreachable"
    >
      <AppIcon
        name="warn"
        :size="18"
      />Phones cannot reach this code: it points at this computer only. Open the app by its network address.
    </p>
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
    <p>Scan to join, or enter the room code <b class="room">{{ code }}</b></p>
    <CopyButton
      :text="code"
      label="Copy the code"
    />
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
/* Black on white in both themes: cameras read it, and not every one reads it inverted. */
.join-code svg {
  width: 100%;
  max-width: 13rem;
  height: auto;
  border-radius: var(--radius-sheet);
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
