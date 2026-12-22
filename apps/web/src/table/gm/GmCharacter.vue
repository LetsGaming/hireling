<script setup lang="ts">
import type { CharacterView, Target } from "@hireling/shared";
import { computed, useId } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import RoleIcon from "../../components/RoleIcon.vue";
import type { PoolListItem } from "../../components/types";
import ConditionChips from "../ConditionChips.vue";
import PoolBlock from "../PoolBlock.vue";
import SheetDetails from "../SheetDetails.vue";
import { ownPicture } from "../sheet";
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

/** What is glanced at: where harm stands. The other pools wait in the card. */
const harm = computed(() => rows.filter((row) => row.role === "harm"));
const picture = computed(() => ownPicture(character.portrait));
/** Stands in where a sheet has no portrait. */
const initials = computed(() =>
  character.name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join(""),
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
        <span class="gm-who">
          <span class="gm-name">{{ character.name }}</span>
          <span
            class="tag gm-player"
            :class="player ? 'tone-ink' : 'tone-plain'"
          ><AppIcon
            :name="player ? 'people' : 'paper'"
            :size="16"
          />{{ player ? `Played by ${player}` : "No player yet" }}</span>
          <span
            v-if="away"
            class="tag tone-plain gm-away"
          ><AppIcon
            name="offline"
            :size="16"
          />Not connected</span>
        </span>
        <span class="gm-brief">
          <span
            v-for="row in harm"
            :key="row.id"
            :class="['tag', `role-${row.role}`, { 'shade-2': row.shade === 2 }]"
          ><RoleIcon
            :role="row.role"
            :mark="row.mark"
            :size="16"
          />{{ row.label }} {{ row.value }}{{ row.max === undefined ? "" : `/${row.max}` }}</span>
          <span
            v-if="conditions"
            class="tag condition"
          >{{ conditions }} {{ conditions === 1 ? "condition" : "conditions" }}</span>
        </span>
        <span
          class="gm-face"
          aria-hidden="true"
        ><img
          v-if="picture"
          :src="picture"
          alt=""
        ><template v-else>{{ initials }}</template></span>
        <AppIcon
          class="gm-chevron"
          name="go"
          :size="16"
        />
      </button>
    </h3>
    <div
      v-show="open"
      :id="body"
      class="gm-body"
    >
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
/* A card of the party: who it is, who plays it, and where harm stands. */
.gm-open {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-1) var(--space-3);
  width: 100%;
  min-height: 3rem;
  padding: var(--space-2) 0;
  text-align: left;
  background: none;
  border: 0;
  scroll-margin-top: 8rem;
}
/* After the name in the page, so that the card is named by its character; drawn before it. */
.gm-face {
  grid-area: 1 / 1 / 3;
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  overflow: hidden;
  color: var(--soot);
  background: var(--paper-sunken);
  border-radius: var(--radius-control);
  font: 700 1.0625rem/1 var(--font-serif);
}
.gm-face img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.gm-who {
  grid-column: 2;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0 var(--space-3);
  min-width: 0;
}
.gm-name {
  min-width: 0;
  overflow-wrap: anywhere;
}
.gm-player,
.gm-away {
  font-weight: 400;
}
.gm-brief {
  grid-column: 2;
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-3);
  font-weight: 400;
}
.gm-brief .tag {
  color: var(--role, var(--condition));
}
.gm-chevron {
  grid-area: 1 / 3 / 3;
}
.gm-open[aria-expanded="true"] .gm-chevron {
  transform: rotate(90deg);
}
.gm-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding-bottom: var(--space-3);
}
</style>
