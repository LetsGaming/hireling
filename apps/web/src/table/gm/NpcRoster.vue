<script setup lang="ts">
import type { Command, NpcView, Target } from "@hireling/shared";
import { computed, onMounted, onUnmounted, ref, useTemplateRef } from "vue";
import AppIcon from "../../components/AppIcon.vue";
import { MAX_BOXES } from "../../components/boxes";
import AmountPicker from "../AmountPicker.vue";
import NpcEditor from "./NpcEditor.vue";
import { deltaFor } from "../pools";
import { useSession } from "../session";
import { conditionName } from "../sheet";

const emit = defineEmits<{ condition: [targets: Target[]] }>();
const store = useSession();

const npcs = computed(() => store.view?.npcs ?? []);
const selected = ref<string[]>([]);
/** The row whose name, pool and removal are open. */
const editing = ref("");
const hit = ref(1);
const picker = useTemplateRef<InstanceType<typeof AmountPicker>>("picker");

const chosen = computed(() => npcs.value.filter((npc) => selected.value.includes(npc.id)));

/** Damage is counted on the harm pool an entity has in this system. */
const harm = computed(() => store.definition?.pools.find((p) => p.scope === "entity" && p.role === "harm"));
const poolOf = (npc: NpcView) => Object.entries(npc.pools ?? {})[0];
const poolLabel = (id: string) => store.definition?.pools.find((p) => p.id === id)?.label ?? id;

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

/** While something is selected, 1 to 5 set the amount and Enter logs it, from anywhere in the roster. */
function keys(event: KeyboardEvent) {
  const target = event.target as HTMLInputElement;
  if (!chosen.value.length || event.ctrlKey || event.metaKey || event.altKey) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) && target.type !== "checkbox") return;
  const number = Number(event.key);
  if (number >= 1 && number <= 5) picker.value?.pick(number);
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
  <div
    class="npcs"
    @keydown="keys"
  >
    <p
      v-if="!npcs.length"
      class="sub"
    >
      No enemies here yet.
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
        <button
          type="button"
          class="chip edit"
          :aria-expanded="editing === npc.id"
          @click="editing = editing === npc.id ? '' : npc.id"
        >
          Edit<span class="sr">{{ ` ${npc.label}` }}</span>
        </button>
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
              class="remove"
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
          <!-- For pointing only: the steps beside it do the same from a keyboard. -->
          <button
            v-if="pool.max <= MAX_BOXES"
            type="button"
            class="track"
            tabindex="-1"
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
        <NpcEditor
          v-if="editing === npc.id"
          :npc="npc"
          @done="editing = ''"
        />
      </li>
    </ul>

    <div
      v-if="chosen.length"
      class="hit"
    >
      <p><b>{{ chosen.length }} selected.</b> One attack, logged on each.</p>
      <AmountPicker
        ref="picker"
        v-model="hit"
        label="Damage to each"
      />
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
      <p class="sub keys">
        While something is selected: 1 to 5 set the amount, Enter logs it. Ctrl+Z undoes.
      </p>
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
  --pool-box: 1.25rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 var(--space-2);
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
.npc .chip {
  min-height: 3rem;
  min-width: 3rem;
  padding: 0 var(--space-3);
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
  flex: 0 1 auto;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: var(--space-2);
  max-width: 100%;
  margin-left: auto;
}
.npc-pool .track {
  flex: 0 1 auto;
  min-height: 3rem;
  min-width: 3rem;
}
.npc .step-btn {
  min-height: 3rem;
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
  gap: var(--space-2);
  padding: var(--space-2) 0;
  border-top: 1px solid var(--rule);
  background: var(--paper-raised);
}
.hit > p,
.hit > .amounts {
  flex: 1 1 100%;
}
.hit > .btn {
  flex: 1 1 auto;
  min-height: 3rem;
  padding-inline: var(--space-3);
}
/* A short screen or enlarged text would be all bar, so there it stays in the page. */
@media (min-height: 34em) {
  .npcs .hit {
    position: sticky;
    bottom: 0;
    z-index: 2;
  }
  .screen:has(.screen-foot .dock) .npcs .hit {
    /* The dock: one status line, its padding and its rule. */
    bottom: calc(3rem + 21px);
  }
  html:has(.hit) {
    scroll-padding-bottom: 20rem;
  }
}
/* Keys: of no use to a thumb, and a narrow bar has no room for the hint. */
@media (hover: none), (max-width: 40em) {
  .hit .keys {
    display: none;
  }
}
@media (forced-colors: active) {
  .npc .box.on {
    forced-color-adjust: none;
    background: CanvasText;
  }
}
</style>
