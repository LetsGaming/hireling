<script setup lang="ts">
import ProblemNote from "../admin/ProblemNote.vue";
import { droppedUnsent } from "./campaigns";
</script>

<template>
  <ProblemNote v-if="droppedUnsent">
    <p>
      {{ droppedUnsent }} unsent {{ droppedUnsent === 1 ? "change was" : "changes were" }} dropped: this phone no longer
      holds that seat.
    </p>
    <button
      type="button"
      class="btn line"
      @click="droppedUnsent = 0"
    >
      Close
    </button>
  </ProblemNote>
</template>
