<script setup lang="ts">
import type { Command, NpcView, Target } from "@hireling/shared";
import { computed, onMounted, onUnmounted, ref } from "vue";
import AppIcon from "../../components/AppIcon.vue";
import { deltaFor } from "../pools";
import { useSession } from "../session";
import { conditionName } from "../sheet";

const AMOUNTS = [1, 2, 3, 4, 5];
/** Above this a row of boxes no longer reads, and the number stands alone. */
const MAX_BOXES = 30;

const emit = defineEmits<{ condition: [targets: Target[]] }>();
const store = useSession();

const npcs = computed(() => store.view?.npcs ?? []);
const selected = ref<string[]>([]);
const amount = ref(1);
const other = ref<number | string>("");

const chosen = computed(() => npcs.value.filter((npc) => selected.value.includes(npc.id)));
const hit = computed(() => {
  const typed = Number(other.value);
  return Number.isInteger(typed) && typed >= 1 && typed <= 999 ? typed : amount.value;
});

/** Damage is counted on the harm pool an entity has in this system. */
const harm = computed(() => store.definition?.pools.find((p) => p.scope === "entity" && p.role === "harm"));
const poolOf = (npc: NpcView) => Object.entries(npc.pools ?? {})[0];
const poolLabel = (id: string) => store.definition?.pools.find((p) => p.id === id)?.label ?? id;

function pick(amountPicked: number) {
  amount.value = amountPicked;
  other.value = "";
}

function damage() {
  const pool = harm.value;
  if (!pool || !chosen.value.length) return;
  const count = chosen.value.length;
  const on = count === 1 ? (chosen.value[0]?.label ?? "") : String(count);
  store.sendAll(
    chosen.value.map((npc) => ({
      type: "damage.log",
      against: npc.label,
      npc: npc.id,
      pool: poolOf(npc)?.[0] ?? pool.id,
      amount: hit.value,
    })),
    { done: `${hit.value} damage on ${on}`, short: `${hit.value} damage on ${on}` },
  );
}

function heal() {
  const commands = chosen.value.flatMap((npc): Command[] => {
    const [id, value] = poolOf(npc) ?? [];
    const delta = -Math.min(hit.value, value?.value ?? 0);
    return id && delta ? [{ type: "pool.change", target: { kind: "npc", id: npc.id }, pool: id, delta }] : [];
  });
  if (commands.length) {
    store.sendAll(commands, { done: `Healed ${hit.value} on ${commands.length}`, short: "Healing" });
  }
}

function change(npc: NpcView, delta: number) {
  const [id, value] = poolOf(npc) ?? [];
  if (!id || !value || !delta) return;
  store.send(
    { type: "pool.change", target: { kind: "npc", id: npc.id }, pool: id, delta },
    { done: `${npc.label} now ${value.value + delta} of ${value.max}`, short: npc.label },
  );
}

function correct(npc: NpcView, event: MouseEvent) {
  const box = (event.target as Element).closest<HTMLElement>("[data-box]");
  const value = poolOf(npc)?.[1].value ?? 0;
  change(npc, deltaFor(value, box ? Number(box.dataset["box"]) : undefined));
}

function down(npc: NpcView, value: boolean) {
  const done = value ? `${npc.label} is down` : `${npc.label} is up again`;
  store.send({ type: "npc.down", npc: npc.id, down: value }, { done, short: done });
}

function list(npc: NpcView) {
  const listed = !npc.listed;
  const done = listed ? `Players see ${npc.label}` : `${npc.label} is hidden`;
  store.send({ type: "npc.list", npc: npc.id, listed }, { done, short: done });
}

function removeCondition(npc: NpcView, instance: string, name: string) {
  store.send(
    { type: "condition.remove", target: { kind: "npc", id: npc.id }, instance },
    { done: `${name} removed from ${npc.label}`, short: `Removing ${name}` },
  );
}

/** Keys work while the damage bar has focus: 1 to 5 set the amount, Enter logs it. */
function keys(event: KeyboardEvent) {
  const target = event.target as HTMLElement;
  if (target.tagName === "INPUT" || event.ctrlKey || event.metaKey || event.altKey) return;
  const number = Number(event.key);
  if (AMOUNTS.includes(number)) pick(number);
  // On a button, Enter presses that button.
  else if (event.key === "Enter" && target.tagName !== "BUTTON") damage();
}

function undoKey(event: KeyboardEvent) {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((event.target as HTMLElement).tagName);
  if (typing || event.key.toLowerCase() !== "z" || !(event.ctrlKey || event.metaKey) || event.shiftKey) return;
  event.preventDefault();
  store.undo();
}
onMounted(() => window.addEventListener("keydown", undoKey));
onUnmounted(() => window.removeEventListener("keydown", undoKey));
</script>

<template>
  <div class="npcs">
    <p
      v-if="!npcs.length"
      class="sub"
    >
      No one else is in the scene. Add them below.
    </p>
    <ul>
      <li
        v-for="npc in npcs"
        :key="npc.id"
        class="npc role-harm"
        :class="{ down: npc.down }"
      >
        <label class="pick">
          <input
            v-model="selected"
            type="checkbox"
            class="tick"
            :value="npc.id"
          >
          <span class="npc-name">{{ npc.label }}</span>
        </label>
        <div class="chips">
          <button
            type="button"
            class="chip"
            :aria-pressed="npc.listed"
            :disabled="!store.online"
            @click="list(npc)"
          >
            <AppIcon
              :name="npc.listed ? 'people' : 'gm'"
              :size="16"
              :class="{ 'tone-gm': !npc.listed }"
            />{{ npc.listed ? "Players see it" : "Hidden" }}<span class="sr">{{ `: ${npc.label}` }}</span>
          </button>
          <button
            v-for="held in npc.conditions"
            :key="held.instance"
            type="button"
            class="chip"
            :disabled="!store.online"
            @click="removeCondition(npc, held.instance, conditionName(store.definition, held))"
          >
            {{ conditionName(store.definition, held) }}<AppIcon
              name="no"
              :size="16"
            /><span class="sr">{{ `: remove from ${npc.label}` }}</span>
          </button>
          <button
            v-if="npc.down"
            type="button"
            class="chip"
            :disabled="!store.online"
            @click="down(npc, false)"
          >
            <AppIcon
              name="down"
              :size="16"
            />Down<AppIcon
              name="no"
              :size="16"
            /><span class="sr">{{ `: remove from ${npc.label}` }}</span>
          </button>
          <button
            v-else-if="npc.suggestDown"
            type="button"
            class="chip"
            :disabled="!store.online"
            @click="down(npc, true)"
          >
            <AppIcon
              name="down"
              :size="16"
            />Mark down?<span class="sr">{{ ` ${npc.label}` }}</span>
          </button>
        </div>
        <div
          v-for="[id, pool] in Object.entries(npc.pools ?? {})"
          :key="id"
          class="npc-pool"
        >
          <button
            v-if="pool.max <= MAX_BOXES"
            type="button"
            class="track"
            :disabled="!store.online"
            @click="correct(npc, $event)"
          >
            <span
              class="boxes"
              aria-hidden="true"
            >
              <span
                v-for="n in pool.max"
                :key="n"
                class="box"
                :class="{ on: n <= pool.value }"
                :data-box="n"
              />
            </span>
            <span class="sr">{{ `Correct ${poolLabel(id)} on ${npc.label}` }}</span>
          </button>
          <span class="count">{{ pool.value }}/{{ pool.max }}<span class="sr">{{ ` ${poolLabel(id)}` }}</span></span>
          <button
            type="button"
            class="step-btn square"
            :disabled="!store.online || pool.value <= 0"
            @click="change(npc, -1)"
          >
            <AppIcon name="minus" /><span class="sr">{{ `${npc.label}: one less` }}</span>
          </button>
          <button
            type="button"
            class="step-btn square"
            :disabled="!store.online || pool.value >= pool.max"
            @click="change(npc, 1)"
          >
            <AppIcon name="plus" /><span class="sr">{{ `${npc.label}: one more` }}</span>
          </button>
        </div>
      </li>
    </ul>

    <div
      v-if="chosen.length"
      class="hit"
      @keydown="keys"
    >
      <p><b>{{ chosen.length }} selected.</b> One attack, logged on each.</p>
      <div
        class="amounts"
        role="group"
        aria-label="Damage to each"
      >
        <button
          v-for="n in AMOUNTS"
          :key="n"
          type="button"
          class="btn line num-btn"
          :aria-pressed="hit === n"
          :aria-keyshortcuts="String(n)"
          @click="pick(n)"
        >
          {{ n }}
        </button>
        <label class="field other">
          Other
          <input
            v-model="other"
            type="number"
            inputmode="numeric"
            min="1"
            max="999"
          >
        </label>
      </div>
      <button
        type="button"
        class="btn primary"
        aria-keyshortcuts="Enter"
        :disabled="!store.online || !harm"
        @click="damage"
      >
        Log {{ hit }} damage on {{ chosen.length }}
      </button>
      <button
        type="button"
        class="btn line"
        :disabled="!store.online"
        @click="heal"
      >
        Heal {{ hit }} on {{ chosen.length }}
      </button>
      <button
        type="button"
        class="btn line"
        :disabled="!store.online"
        @click="emit('condition', chosen.map((npc) => ({ kind: 'npc', id: npc.id })))"
      >
        <AppIcon
          name="plus"
          :size="18"
        />Condition on {{ chosen.length }}
      </button>
    </div>
  </div>
</template>

<style>
.npcs {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.npc {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
.npc .pick {
  display: flex;
  flex: 1 1 8rem;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  min-height: 3rem;
  overflow-wrap: anywhere;
}
.npc.down .npc-name {
  color: var(--soot);
  text-decoration: line-through;
}
.npc.down .boxes {
  opacity: 0.55;
}
.npc-pool {
  display: flex;
  flex: 1 1 100%;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.npc-pool .track {
  flex: 1 1 8rem;
  min-width: 3rem;
}
.npc .count {
  font: 700 1.25rem/1 var(--font-serif);
  white-space: nowrap;
}
.hit {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) 0;
  border-top: 1px solid var(--rule);
  background: var(--paper-raised);
}
.hit > p,
.amounts {
  flex: 1 1 100%;
}
.amounts {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2);
}
.num-btn {
  min-width: 3.25rem;
}
.num-btn[aria-pressed="true"] {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--paper);
}
.field.other {
  width: 6rem;
}
@media (forced-colors: active) {
  .num-btn[aria-pressed="true"] {
    forced-color-adjust: none;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .npc .box.on {
    forced-color-adjust: none;
    background: CanvasText;
  }
}
</style>
