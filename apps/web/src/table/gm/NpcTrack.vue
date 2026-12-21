<script setup lang="ts">
defineProps<{ value: number; max: number; name: string; disabled: boolean }>();
const emit = defineEmits<{ correct: [event: MouseEvent] }>();
</script>

<!-- For pointing only: the steps of the line do the same from a keyboard. -->
<template>
  <button
    type="button"
    class="track"
    tabindex="-1"
    :disabled="disabled"
    @click="emit('correct', $event)"
  >
    <span
      class="boxes"
      aria-hidden="true"
    >
      <span
        v-for="n in max"
        :key="n"
        class="box"
        :class="{ on: n <= value }"
        :data-box="n"
      />
    </span>
    <span class="sr">{{ name }}</span>
  </button>
</template>
