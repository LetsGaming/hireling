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
      {{ conditionName(store.definition, held) }}<AppIcon
        name="no"
        :size="16"
      /><span class="sr">{{ who ? `: remove from ${who}` : ": remove" }}</span>
    </button>
    <button
      type="button"
      class="chip add"
      :disabled="!store.online"
      @click="emit('add')"
    >
      <AppIcon
        name="plus"
        :size="18"
      />Add<span class="sr">{{ who ? ` a condition to ${who}` : " a condition" }}</span>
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
</style>
