<script setup lang="ts">
import { computed } from "vue";
import { useSession } from "../session";
import { useReaders } from "./facts";

/** One tap for each player who does not know the fact yet, the one it is meant for first. */
const { known = [], meant = undefined } = defineProps<{ known?: string[] | undefined; meant?: string | undefined }>();
const emit = defineEmits<{ reveal: [seats: string[]] }>();
const store = useSession();
const { players } = useReaders();

const seat = computed(() => store.view?.characters.find((c) => c.id === meant)?.seat);
const rest = computed(() => {
  const others = players.value.filter((p) => !known.includes(p.seat));
  return [...others.filter((p) => p.seat === seat.value), ...others.filter((p) => p.seat !== seat.value)];
});
</script>

<template>
  <div
    v-if="rest.length"
    class="reveal-to"
    role="group"
    aria-label="Reveal to"
  >
    <span
      class="sub"
      aria-hidden="true"
    >Reveal to</span>
    <button
      v-for="player in rest"
      :key="player.seat"
      type="button"
      class="btn"
      :class="player.seat === seat ? 'primary' : 'line'"
      :disabled="!store.online"
      @click="emit('reveal', [player.seat])"
    >
      <span class="sr">Reveal to </span>{{ player.name }}
    </button>
    <button
      v-if="rest.length > 1"
      type="button"
      class="btn line"
      :disabled="!store.online"
      @click="emit('reveal', rest.map((p) => p.seat))"
    >
      <span class="sr">Reveal to </span>Everyone else
    </button>
  </div>
</template>

<style>
.reveal-to {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  padding-top: var(--space-2);
}
</style>
