<script setup lang="ts">
import { computed } from "vue";
import AppIcon from "../components/AppIcon.vue";
import { itemNote } from "./sheet";
import { type Gear, statColumns } from "./sheetParts";

/** A line of the sheet that opens in a panel over it, so that nothing moves. */
export interface Ability {
  id: string;
  label: string;
  /** One line of what it does. */
  short: string;
}

const { weapons = [], abilities = [], gear = [] } = defineProps<{ weapons?: Gear[]; abilities?: Ability[]; gear?: Gear[] }>();
const emit = defineEmits<{ ability: [id: string]; item: [key: string] }>();
const columns = computed(() => statColumns(weapons));
const diced = computed(() => weapons.some((w) => w.dice !== undefined));
</script>

<template>
  <section
    v-if="weapons.length"
    class="sheet-weapons panel"
    aria-labelledby="sheet-weapons"
  >
    <h2 id="sheet-weapons">
      Weapons
    </h2>
    <ul>
      <li
        v-for="weapon in weapons"
        :key="weapon.key"
      >
        <button
          type="button"
          class="weapon"
          @click="emit('item', weapon.key)"
        >
          <b class="weapon-name">{{ weapon.label }}</b>
          <span
            v-if="diced"
            class="weapon-stat weapon-dice"
          ><small>Dice</small> <b>{{ weapon.dice ?? "-" }}</b></span>
          <span
            v-for="column in columns"
            :key="column"
            class="weapon-stat"
          ><small>{{ column }}</small> <b>{{ weapon.stats[column] || "-" }}</b></span>
          <span
            v-if="weapon.traits.length"
            class="weapon-traits"
          >{{ weapon.traits.join(", ") }}</span>
        </button>
      </li>
    </ul>
  </section>
  <section
    v-if="abilities.length"
    class="sheet-abilities panel"
    aria-labelledby="sheet-abilities"
  >
    <h2 id="sheet-abilities">
      Abilities
    </h2>
    <ul>
      <li
        v-for="ability in abilities"
        :key="ability.id"
      >
        <button
          type="button"
          class="kit-line"
          @click="emit('ability', ability.id)"
        >
          <span>
            <b>{{ ability.label }}</b>
            <span
              v-if="ability.short"
              class="kit-short"
            >{{ ability.short }}</span>
          </span>
          <AppIcon
            name="go"
            :size="16"
          />
        </button>
      </li>
    </ul>
  </section>
  <section
    v-if="gear.length"
    class="sheet-gear panel"
    aria-labelledby="sheet-gear"
  >
    <h2 id="sheet-gear">
      Gear
    </h2>
    <ul>
      <li
        v-for="item in gear"
        :key="item.key"
      >
        <button
          type="button"
          class="kit-line"
          @click="emit('item', item.key)"
        >
          <span>
            <b>{{ item.label }}</b>
            <span
              v-if="item.note"
              class="kit-short"
            >{{ itemNote(item.note) }}</span>
          </span>
          <AppIcon
            name="go"
            :size="16"
          />
        </button>
      </li>
    </ul>
  </section>
</template>

<style>
.sheet-weapons li,
.sheet-abilities li,
.sheet-gear li {
  border-bottom: 1px solid var(--rule);
}
.sheet-weapons li:last-child,
.sheet-abilities li:last-child,
.sheet-gear li:last-child {
  border-bottom: 0;
}
.weapon,
.kit-line {
  width: 100%;
  min-height: var(--touch-min);
  padding: var(--space-1) 0;
  color: var(--ink);
  text-align: left;
  background: none;
  border: 0;
}
.weapon {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 var(--space-4);
}
.weapon-name {
  flex: 1 1 100%;
}
.weapon-stat small {
  color: var(--soot);
  font-size: 1rem;
}
.weapon-stat b {
  font: 700 1.125rem/1.5 var(--font-serif);
  font-variant-numeric: lining-nums tabular-nums;
}
.weapon-traits {
  color: var(--soot);
}
.kit-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}
.kit-line > span {
  min-width: 0;
}
.kit-line b {
  display: block;
  overflow-wrap: anywhere;
}
/* One line here; all of it in the panel. */
.kit-short {
  display: block;
  color: var(--soot);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
