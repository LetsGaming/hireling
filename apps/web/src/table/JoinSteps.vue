<script setup lang="ts">
import { loopback } from "./reach";

const unreachable = loopback();
const origin = location.origin;
</script>

<template>
  <ol
    v-if="!unreachable"
    class="howto"
  >
    <li>Open {{ origin }} on the other phone.</li>
    <li>Tap Join a table.</li>
    <li>Type the room code, or point the camera at the QR code.</li>
  </ol>
</template>

<style>
.howto {
  margin: 0;
  padding-left: 1.4rem;
  overflow-wrap: anywhere;
}
.howto li {
  margin-bottom: var(--space-2);
}
</style>
