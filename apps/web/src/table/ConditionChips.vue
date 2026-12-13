<script setup lang="ts">
import type { ConditionInstance, Target } from "@hireling/shared";
import AppIcon from "../components/AppIcon.vue";
import { useSession } from "./session";
import { conditionName } from "./sheet";

const { conditions, target, who = "" } = defineProps<{
  conditions: ConditionInstance[];
  target: Target;
  /** Named in the button labels when several people's chips share a screen. */
  who?: string;
}>();
const emit = defineEmits<{ add: [] }>();
const store = useSession();

function remove(held: ConditionInstance) {
  const name = conditionName(store.definition, held);
  store.send(
    { type: "condition.remove", target, instance: held.instance },
    { done: `${name} removed`, short: `Removing ${name}` },
  );
}
</script>

<template>
  <div class="chips">
    <button
      v-for="held in conditions"
      :key="held.instance"
      type="button"
      class="chip"
      :disabled="!store.online"
      @click="remove(held)"
    >
      <span class="chip-text">{{ conditionName(store.definition, held) }}</span><AppIcon
        name="no"
        class="remove"
        :size="16"
      /><span
        v-if="store.online"
        class="sr"
      >{{ who ? `: remove from ${who}` : ": remove" }}</span>
    </button>
    <button
      type="button"
      class="chip add"
      :disabled="!store.online"
      @click="emit('add')"
    >
      <template v-if="store.online">
        <AppIcon
          name="plus"
          :size="18"
        /><span>Add<span class="sr">{{ who ? ` a condition to ${who}` : " a" }}</span>{{ who ? "" : " " }}<span
          v-if="!who"
          :class="{ sr: conditions.length }"
        >condition</span></span>
      </template>
      <template v-else>
        <span class="sr">{{ who ? `Add a condition to ${who}` : "Add a condition" }}: </span>
        <span class="add-why">needs a connection</span>
      </template>
    </button>
  </div>
</template>

<style>
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 3rem;
  min-width: 3rem;
  max-width: 100%;
  padding: 0 14px;
  overflow-wrap: anywhere;
  border: 2px solid var(--rule-strong);
  border-radius: var(--radius-control);
  background: var(--paper-raised);
}
.chip.add {
  background: none;
  border-style: dashed;
}
/* Offline the chips still say what applies, so only the way to remove one goes. */
.chip:disabled {
  opacity: 1;
}
.chip:disabled .remove {
  visibility: hidden;
}
.add-why {
  max-width: 6.5rem;
  line-height: 1.15;
  color: var(--soot);
}
</style>
