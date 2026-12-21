<script setup lang="ts">
import type { CharacterView } from "@hireling/shared";
import { computed } from "vue";
import GoalActions from "../GoalActions.vue";
import { useSession } from "../session";

const { character } = defineProps<{ character: CharacterView }>();
const store = useSession();
const label = computed(() => store.definition?.goal?.label);

const hidden = computed(
  () =>
    character.goalHidden &&
    {
      none: "None yet. This sheet keeps it from the GM.",
      set: "Set. This sheet keeps its words from the GM.",
      achieved: "Achieved. This sheet keeps its words from the GM.",
    }[character.goalHidden],
);
</script>

<template>
  <div
    v-if="label"
    class="gm-goal"
  >
    <h4>{{ label }}</h4>
    <p
      v-if="character.goal"
      class="written"
    >
      {{ character.goal.text }}
    </p>
    <p
      v-else
      class="sub"
    >
      {{ hidden || "None yet." }}
    </p>
    <p
      v-if="character.goal?.achieved"
      class="sub"
    >
      Achieved.
    </p>
    <p
      v-if="character.goalAllowed"
      class="sub"
    >
      A new one is allowed.
    </p>
    <GoalActions :character="character" />
  </div>
</template>

<style>
.gm-goal {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}
.gm-goal h4 {
  margin: 0;
}
</style>
