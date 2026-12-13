<script setup lang="ts">
import { ref } from "vue";

const { text, label } = defineProps<{ text: string; label: string }>();
// Only secure pages have a clipboard; elsewhere the text beside it is selected by hand.
const possible = typeof navigator !== "undefined" && Boolean(navigator.clipboard);
const copied = ref("");

async function copy() {
  copied.value = await navigator.clipboard.writeText(text).then(
    () => text,
    () => "",
  );
}
</script>

<template>
  <button
    v-if="possible"
    type="button"
    class="btn line"
    @click="copy"
  >
    {{ copied === text ? "Copied" : label }}
  </button>
</template>
