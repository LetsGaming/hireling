<script setup lang="ts">
import { computed, ref } from "vue";
import AmountPicker from "./AmountPicker.vue";
import SidePanel from "./SidePanel.vue";
import { useSession } from "./session";

const emit = defineEmits<{ close: [] }>();
const store = useSession();

const npcs = computed(() => store.view?.npcs ?? []);
/** The kinds of harm the system knows; which one was dealt is the player's to say. */
const harms = computed(() => store.definition?.pools.filter((p) => p.scope === "entity" && p.role === "harm") ?? []);

/** The listed id picked; empty stands for someone who is not listed, and nothing is picked at first. */
const npc = ref<string | null>(null);
const typed = ref("");
const harm = ref("");
const amount = ref(1);
const pool = computed(() => harms.value.find((p) => p.id === harm.value) ?? harms.value[0]);
const target = computed(() => npcs.value.find((n) => n.id === npc.value));
const someoneElse = computed(() => !npcs.value.length || npc.value === "");
const against = computed(() => (someoneElse.value ? typed.value.trim() : (target.value?.label ?? "")));

function log() {
  if (!against.value || !pool.value) return;
  const done = `${amount.value} damage on ${against.value}`;
  const sent = store.send(
    {
      type: "damage.log",
      against: against.value,
      ...(target.value ? { npc: target.value.id } : {}),
      pool: pool.value.id,
      amount: amount.value,
    },
    { done, short: done },
  );
  if (sent) emit("close");
}
</script>

<template>
  <SidePanel
    class="damage-panel"
    title="Log damage"
    @close="emit('close')"
  >
    <form
      class="damage"
      @submit.prevent="log"
    >
      <fieldset
        v-if="npcs.length"
        class="picks"
      >
        <legend>Against</legend>
        <label
          v-for="item in [...npcs, { id: '', label: 'Someone else' }]"
          :key="item.id"
          class="pick-one"
        >
          <input
            type="radio"
            name="against"
            :value="item.id"
            :checked="npc === item.id"
            @change="npc = item.id"
          >{{ item.label }}
        </label>
      </fieldset>
      <label
        v-if="someoneElse"
        class="field"
      >
        {{ npcs.length ? "Who" : "Against" }}
        <input
          v-model="typed"
          name="other"
          maxlength="120"
          list="hit-before"
        >
        <datalist id="hit-before">
          <option
            v-for="entry in store.view?.tally"
            :key="entry.against"
            :value="entry.against"
          />
        </datalist>
      </label>
      <fieldset
        v-if="harms.length > 1"
        class="picks"
      >
        <legend>Kind of damage</legend>
        <label
          v-for="item in harms"
          :key="item.id"
          class="pick-one"
        >
          <input
            type="radio"
            name="harm"
            :checked="pool?.id === item.id"
            @change="harm = item.id"
          >{{ item.label }}
        </label>
      </fieldset>
      <div class="damage-foot">
        <AmountPicker
          v-model="amount"
          label="Damage dealt"
        />
        <button
          type="submit"
          class="btn primary"
          :disabled="!store.online || !against || !pool || !amount"
        >
          Log {{ amount }} damage
        </button>
        <p
          v-if="!store.online || !against"
          class="sub"
        >
          {{ store.online ? "Pick or type who was hit." : "Logging damage needs a connection." }}
        </p>
      </div>
    </form>
  </SidePanel>
</template>

<style>
.damage {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.damage-foot {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
/* The send button stays in view while the fields above scroll, where the panel is high enough for both. */
@media (min-height: 30em) {
  .damage-foot {
    position: sticky;
    bottom: -10px;
    z-index: 1;
    margin: 0 calc(-1 * var(--space-4)) -10px;
    padding: var(--space-2) var(--space-4) 10px;
    background: var(--paper-raised);
    border-top: 1px solid var(--rule);
  }
  .over:has(.damage) {
    scroll-padding-bottom: 12rem;
  }
}
.picks {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
  overflow-wrap: anywhere;
}
.picks legend {
  padding: 0;
  margin-bottom: var(--space-1);
  color: var(--soot);
}
.pick-one {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 3rem;
  min-width: 3rem;
  padding: 0 var(--space-3);
  border: 2px solid var(--rule-strong);
  border-radius: var(--radius-control);
}
.pick-one input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}
.pick-one:has(input:checked) {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--paper);
  font-weight: 700;
}
.pick-one:has(input:focus-visible) {
  outline: 3px solid var(--lantern-ink);
  outline-offset: 2px;
}
@media (forced-colors: active) {
  .pick-one:has(input:checked) {
    forced-color-adjust: none;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
}
</style>
