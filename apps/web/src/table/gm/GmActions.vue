<script setup lang="ts">
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import { device } from "../device";
import { useSession } from "../session";

/** What the GM does most, in reach from every tab. */
/** With `lead`, declaring a test is the one filled button of the table. */
const { lead = false } = defineProps<{ lead?: boolean }>();
const emit = defineEmits<{ declare: [] }>();
const store = useSession();
</script>

<template>
  <div class="gm-actions">
    <RouterLink
      class="btn line"
      to="/enemies/add"
      :title="device.keys ? 'Add enemies (A)' : undefined"
      :aria-keyshortcuts="device.keys ? 'a' : undefined"
      :data-shortcut="device.keys ? 'A' : undefined"
    >
      <AppIcon
        name="plus"
        :size="18"
      />Add enemies
    </RouterLink>
    <button
      v-if="!store.definition || store.definition.testCategories.length"
      type="button"
      class="btn"
      :class="lead ? 'primary' : 'line'"
      :disabled="!store.online || !store.view?.characters.length"
      :title="device.keys ? 'Declare a test (D)' : undefined"
      :aria-keyshortcuts="device.keys ? 'd' : undefined"
      :data-shortcut="device.keys ? 'D' : undefined"
      @click="emit('declare')"
    >
      Declare a test
    </button>
    <slot />
    <p
      v-if="store.definition?.testCategories.length && (!store.online || !store.view?.characters.length)"
      :class="store.online ? 'sub why' : 'sr'"
    >
      {{ store.online ? "Nobody has a character to test yet." : "Declaring a test needs a connection." }}
    </p>
  </div>
</template>

<style>
.gm-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.dock-action .gm-actions > * {
  flex: 1 1 8rem;
}
.gm-actions > .why {
  flex: 1 1 100%;
}
</style>
