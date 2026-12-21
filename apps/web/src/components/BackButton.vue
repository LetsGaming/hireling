<script setup lang="ts">
import { useRouter } from "vue-router";
import AppIcon from "./AppIcon.vue";

/** `home` is where it leads when there is nothing to go back to, such as on a followed link. */
const { home } = defineProps<{ home: string }>();
const router = useRouter();

function back() {
  if (router.options.history.state["back"]) router.back();
  else void router.push(home);
}
</script>

<template>
  <button
    type="button"
    class="iconlink back-btn"
    @click="back"
  >
    <AppIcon
      name="back"
      :size="24"
    /><span class="sr">Back</span>
  </button>
</template>

<style>
.back-btn {
  padding: 0;
  background: none;
  border: 0;
}
</style>
