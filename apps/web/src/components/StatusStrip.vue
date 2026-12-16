<script setup lang="ts">
import AppIcon from "./AppIcon.vue";
import type { IconName } from "./icons";
import type { StripAction, StripTone } from "./types";

const { message = "", tone = "plain", icon = undefined, actions = [] } = defineProps<{
  message?: string;
  tone?: StripTone;
  icon?: IconName | undefined;
  actions?: StripAction[];
}>();
const emit = defineEmits<{ action: [id: string] }>();
</script>

<template>
  <div
    class="strip"
    :class="{ empty: !message && !actions.length }"
  >
    <!-- Always rendered, so a later message is announced. -->
    <p
      :class="`tone-${tone}`"
      role="status"
    >
      <AppIcon
        v-if="icon && message"
        :name="icon"
        :size="18"
      /><span>{{ message }}</span>
    </p>
    <button
      v-for="item in actions"
      :key="item.id"
      type="button"
      class="link"
      @click="emit('action', item.id)"
    >
      <AppIcon
        v-if="item.icon"
        :name="item.icon"
        :size="18"
      />{{ item.label }}
    </button>
  </div>
</template>

<style>
.strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  min-height: 3rem;
}
.strip p {
  flex: 1;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  overflow-wrap: anywhere;
  line-height: 1.3;
}
/* A second line of actions would change the dock height. Below 19em the text is enlarged and has to wrap. */
@media (max-width: 19em) {
  .strip {
    flex-wrap: wrap;
  }
  .strip p {
    flex-basis: 8rem;
  }
}
</style>
