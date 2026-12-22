<script setup lang="ts">
import type { CharacterView, Target } from "@hireling/shared";
import { computed, useId } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import type { PoolListItem } from "../../components/types";
import ConditionChips from "../ConditionChips.vue";
import PoolBlock from "../PoolBlock.vue";
import SheetDetails from "../SheetDetails.vue";
import GmGoal from "./GmGoal.vue";

/** One character on the GM's table: a line with what is glanced at, and the rest once opened. */
const { character, player = undefined, away = false, target, rows, open } = defineProps<{
  character: CharacterView;
  /** Who plays it on a phone. */
  player?: string | null | undefined;
  /** Its player's phone is not connected right now. */
  away?: boolean;
  target: Target;
  rows: PoolListItem[];
  open: boolean;
}>();
const emit = defineEmits<{ toggle: []; condition: [] }>();
const body = useId();

const brief = computed(() =>
  rows
    .filter((row) => row.role === "harm")
    .map((row) => `${row.label} ${row.value}${row.max === undefined ? "" : `/${row.max}`}`)
    .join(", "),
);
const conditions = computed(() => character.conditions?.length ?? 0);
</script>

<template>
  <li class="gm-character">
    <h3>
      <button
        type="button"
        class="gm-open"
        :aria-expanded="open"
        :aria-controls="body"
        @click="emit('toggle')"
      >
        <AppIcon
          name="go"
          :size="16"
        />
        <span class="gm-name">{{ character.name }}</span>
        <span
          v-if="away"
          class="tag tone-plain gm-away"
        ><AppIcon
          name="offline"
          :size="16"
        />Not connected</span>
        <span class="sub gm-brief">{{ brief }}<template v-if="conditions"><template v-if="brief">, </template><span class="condition">{{ conditions }} {{ conditions === 1 ? "condition" : "conditions" }}</span></template></span>
      </button>
    </h3>
    <div
      v-show="open"
      :id="body"
      class="gm-body"
    >
      <p class="sub">
        {{ player ? `Played by ${player}${away ? ", not connected" : ""}` : "No player yet" }}
      </p>
      <RouterLink
        class="link"
        :to="{ path: '/edit', query: { character: character.id } }"
      >
        Change {{ character.name }}'s sheet and reminders
      </RouterLink>
      <PoolBlock
        :rows="rows"
        :target="target"
        :who="character.name"
      />
      <GmGoal :character="character" />
      <ConditionChips
        :conditions="character.conditions ?? []"
        :target="target"
        :who="character.name"
        @add="emit('condition')"
      />
      <SheetDetails
        no-goal
        :level="4"
        :character="character"
        :label="`${character.name}'s sheet`"
      />
    </div>
  </li>
</template>

<style>
.gm-character {
  min-width: 0;
  border-bottom: 1px solid var(--rule);
}
.gm-character h3 {
  margin: 0;
}
/* The boxes are never split: where the steps do not fit beside them, the steps go below. */
.gm-character .pool {
  display: flex;
  flex-wrap: wrap;
  column-gap: var(--space-1);
}
.gm-character .pool > .pool-info,
.gm-character .pool > .pool-note {
  flex: 1 1 100%;
}
.gm-character .pool > .track {
  flex: 1 0 auto;
}
/* The boxes first, as on a sheet, though the steps come before them for the keyboard. */
.gm-character .pool-step {
  order: 1;
}
.gm-character .pool-step {
  margin-left: auto;
}
.gm-character .pool .step-btn {
  min-width: 4rem;
  padding: 0 var(--space-1);
}
.gm-open {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 var(--space-2);
  width: 100%;
  min-height: 3rem;
  padding: var(--space-2) 0;
  text-align: left;
  background: none;
  border: 0;
  scroll-margin-top: 8rem;
}
.gm-open .icon {
  flex: none;
}
.gm-open[aria-expanded="true"] .icon {
  transform: rotate(90deg);
}
/* Stays beside the arrow; what no longer fits next to it goes below. */
.gm-name {
  flex: 1 1 6rem;
  min-width: 0;
  overflow-wrap: anywhere;
}
.gm-brief {
  margin-left: auto;
  font-weight: 400;
}
.gm-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding-bottom: var(--space-3);
}
</style>
