<script setup lang="ts">
import type { Command, NpcView, Target } from "@hireling/shared";
import { computed, onMounted, onUnmounted, ref, useTemplateRef, watch } from "vue";
import AppIcon from "../../components/AppIcon.vue";
import { MAX_BOXES } from "../../components/boxes";
import AmountPicker from "../AmountPicker.vue";
import NpcEditor from "./NpcEditor.vue";
import ConditionChips from "../ConditionChips.vue";
import { jumpTo } from "../focus";
import { useMedia } from "../media";
import { deltaFor } from "../pools";
import { useSession } from "../session";

const emit = defineEmits<{ condition: [targets: Target[]]; ticked: [count: number] }>();
const store = useSession();

const npcs = computed(() => store.view?.npcs ?? []);
/** Held by the screen, whose list head selects all of them. */
const selected = defineModel<string[]>("selected", { default: () => [] });
/** The row whose name, pool and removal are open. */
const editing = ref("");
const hit = ref(1);
const picker = useTemplateRef<InstanceType<typeof AmountPicker>>("picker");

/** A phone shows one line for each enemy; its name opens the rest. */
const narrow = useMedia("(max-width: 40em)");
const expanded = ref("");
const whole = (npc: NpcView) => !narrow.value || expanded.value === npc.id;
const expand = (id: string) => (expanded.value = expanded.value === id ? "" : id);

const chosen = computed(() => npcs.value.filter((npc) => selected.value.includes(npc.id)));
watch(() => chosen.value.length, (count) => emit("ticked", count), { immediate: true });

/** Damage is counted on the harm pool an entity has in this system. */
const harm = computed(() => store.definition?.pools.find((p) => p.scope === "entity" && p.role === "harm"));
const harmOf = (npc: NpcView) => (harm.value ? npc.pools?.[harm.value.id] : undefined);
/** The pool a closed line counts: the harm pool, else the first. */
const linePool = (npc: NpcView) => (harmOf(npc) ? harm.value?.id : Object.keys(npc.pools ?? {})[0]);
const poolsShown = (npc: NpcView) =>
  Object.entries(npc.pools ?? {}).filter(([id]) => whole(npc) || id === linePool(npc));
const poolOf = (id: string) => store.definition?.pools.find((p) => p.id === id);
const poolLabel = (id: string) => poolOf(id)?.label ?? id;
/** A harm pool counts damage, so more is worse and the buttons say so, as on a character. */
const isHarm = (id: string) => poolOf(id)?.role === "harm";

/** An enemy without a pool has only the total of what was logged against it. */
const damageOn = (label: string) => store.view?.tally.find((entry) => entry.against === label)?.total ?? 0;

function damage() {
  const pool = harm.value;
  if (!pool || !chosen.value.length || !hit.value || !store.online) return;
  const count = chosen.value.length;
  const on = count === 1 ? (chosen.value[0]?.label ?? "") : String(count);
  store.sendAll(
    chosen.value.map((npc) => ({
      type: "damage.log",
      against: npc.label,
      npc: npc.id,
      pool: pool.id,
      amount: hit.value,
    })),
    { done: `${hit.value} damage on ${on}`, short: `${hit.value} damage on ${on}` },
  );
}

function heal() {
  const id = harm.value?.id;
  const commands = chosen.value.flatMap((npc): Command[] => {
    const delta = -Math.min(hit.value, harmOf(npc)?.value ?? 0);
    return id && delta ? [{ type: "pool.change", target: { kind: "npc", id: npc.id }, pool: id, delta }] : [];
  });
  if (commands.length) {
    store.sendAll(commands, { done: `Healed ${hit.value} on ${commands.length}`, short: "Healing" });
  }
}

function change(npc: NpcView, id: string, delta: number) {
  const value = npc.pools?.[id];
  if (!value || !delta) return;
  store.send(
    { type: "pool.change", target: { kind: "npc", id: npc.id }, pool: id, delta },
    { done: `${npc.label} now ${value.value + delta} of ${value.max}`, short: npc.label },
  );
}

function correct(npc: NpcView, id: string, event: MouseEvent) {
  const box = (event.target as Element).closest<HTMLElement>("[data-box]");
  const value = npc.pools?.[id]?.value ?? 0;
  change(npc, id, deltaFor(value, box ? Number(box.dataset["box"]) : undefined));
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

const root = useTemplateRef<HTMLElement>("root");
const bar = useTemplateRef<HTMLElement>("bar");
const rootStyle = document.documentElement.style;

const footOf = () => root.value?.closest(".screen")?.querySelector<HTMLElement>(":scope > .screen-foot");

/** Sticks the bar above the foot and tells the page how much room focus needs below. Returns the foot's share. */
function fit(): number {
  const foot = footOf();
  if (!foot) return 0;
  const style = getComputedStyle(foot);
  // A short screen tucks part of a sticky foot below the edge, or lets it scroll with the page.
  const height = style.position === "sticky" ? foot.offsetHeight + (parseFloat(style.bottom) || 0) : 0;
  root.value?.style.setProperty("--foot", `${height}px`);
  if (bar.value) rootStyle.setProperty("--hit-room", `${height + bar.value.offsetHeight}px`);
  return height;
}

let resized: ResizeObserver | undefined;
/** A sticky bar cannot rise above its list, so a list low on the screen is scrolled up to clear the foot. */
watch(
  bar,
  (now, before) => {
    if (before) resized?.unobserve(before);
    if (!now) return;
    resized?.observe(now);
    const height = fit();
    if (getComputedStyle(now).position !== "sticky") return;
    const over = now.getBoundingClientRect().bottom - (window.innerHeight - height);
    if (over > 0) window.scrollBy(0, over);
  },
  { flush: "post" },
);

onMounted(() => {
  window.addEventListener("resize", fit);
  const foot = footOf();
  if (foot) {
    resized = new ResizeObserver(() => fit());
    resized.observe(foot);
  }
});
onUnmounted(() => {
  window.removeEventListener("resize", fit);
  resized?.disconnect();
  rootStyle.removeProperty("--hit-room");
});
</script>

<template>
  <div
    ref="root"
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
        :class="{
          down: npc.down,
          open: narrow && expanded === npc.id,
          changed: Object.keys(npc.pools ?? {}).some((id) => store.last?.pools.includes(`${npc.id}:${id}`)),
        }"
      >
        <label class="pick">
          <input
            v-model="selected"
            type="checkbox"
            class="tick"
            :value="npc.id"
          >
          <span class="sr">{{ narrow ? `Select ${npc.label}` : "Select " }}</span>
          <span
            v-if="!narrow"
            class="npc-title"
          >
            <span class="npc-name">{{ npc.label }}</span>
            <span
              v-if="npc.down"
              class="tag npc-state"
            ><AppIcon
              name="down"
              :size="16"
            />Down</span>
          </span>
        </label>
        <button
          v-if="narrow"
          type="button"
          class="npc-expand"
          :aria-expanded="expanded === npc.id"
          @click="expand(npc.id)"
        >
          <AppIcon
            name="go"
            :size="14"
            class="npc-chevron"
          />
          <span class="npc-title">
            <span class="npc-name">{{ npc.label }}</span>
            <span
              v-if="!npc.listed"
              class="npc-mark"
            ><AppIcon
              name="gm"
              :size="16"
              class="tone-gm"
            /><span class="sr">, hidden from players</span></span>
            <span
              v-if="npc.down"
              class="npc-mark"
            ><AppIcon
              name="down"
              :size="16"
            /><span class="sr">, down</span></span>
            <span
              v-if="npc.conditions?.length"
              class="npc-mark"
            ><AppIcon
              name="warn"
              :size="16"
            />{{ npc.conditions.length }}<span class="sr">{{ npc.conditions.length === 1 ? " condition" : " conditions" }}</span></span>
          </span>
        </button>
        <div
          v-for="[id, pool] in poolsShown(npc)"
          :key="id"
          class="npc-pool"
        >
          <span class="npc-boxes">
            <!-- For pointing only: the steps beside it do the same from a keyboard. -->
            <button
              v-if="whole(npc) && pool.max <= MAX_BOXES"
              type="button"
              class="track"
              tabindex="-1"
              :disabled="!store.online"
              @click="correct(npc, id, $event)"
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
            <span class="count">{{ pool.value }}/{{ pool.max }}</span>
            <!-- One over the other, so that naming the pool keeps the row one line. -->
            <span
              v-if="whole(npc)"
              class="count-words"
            >
              <span class="value-word">{{ poolOf(id)?.valueWord }}</span>
              <span class="npc-pool-name">{{ poolLabel(id) }}</span>
            </span>
          </span>
          <span class="npc-steps">
            <button
              type="button"
              class="step-btn"
              :class="{ square: !isHarm(id) }"
              :disabled="!store.online || pool.value <= 0"
              :aria-label="isHarm(id) ? `Heal ${poolLabel(id)} by one for ${npc.label}` : undefined"
              @click="change(npc, id, -1)"
            >
              <AppIcon name="minus" /><template v-if="isHarm(id)">Heal</template><span
                v-else
                class="sr"
              >{{ `${npc.label}: one less` }}</span>
            </button>
            <button
              type="button"
              class="step-btn"
              :class="{ square: !isHarm(id) }"
              :disabled="!store.online || pool.value >= pool.max"
              :aria-label="isHarm(id) ? `Hurt: ${poolLabel(id)} by one for ${npc.label}` : undefined"
              @click="change(npc, id, 1)"
            >
              <AppIcon name="plus" /><template v-if="isHarm(id)">Hurt</template><span
                v-else
                class="sr"
              >{{ `${npc.label}: one more` }}</span>
            </button>
          </span>
        </div>
        <p
          v-if="!Object.keys(npc.pools ?? {}).length && damageOn(npc.label)"
          class="sub npc-damage"
        >
          Damage: {{ damageOn(npc.label) }}
        </p>
        <div
          v-if="whole(npc)"
          class="npc-acts"
        >
          <!-- The words say how it is now; the rest of the name says what a press does. -->
          <button
            type="button"
            class="chip listed"
            :class="{ on: npc.listed }"
            :aria-label="npc.listed ? `Players see it: ${npc.label}. Hide it` : `Hidden from players: ${npc.label}. Show it`"
            :disabled="!store.online"
            @click="list(npc)"
          >
            <AppIcon
              :name="npc.listed ? 'ok' : 'gm'"
              :size="16"
              :class="{ 'tone-gm': !npc.listed }"
            />{{ npc.listed ? "Players see it" : "Hidden" }}
          </button>
          <button
            type="button"
            class="chip edit"
            :aria-expanded="editing === npc.id"
            @click="editing = editing === npc.id ? '' : npc.id"
          >
            Edit<span class="sr">{{ ` ${npc.label}` }}</span>
          </button>
        </div>
        <!-- A third line only where something is set. -->
        <div
          v-if="whole(npc) ? npc.down || npc.suggestDown || npc.conditions?.length : npc.suggestDown && !npc.down"
          class="npc-more"
        >
          <button
            v-if="npc.down"
            type="button"
            class="chip"
            :disabled="!store.online"
            @click="down(npc, false)"
          >
            Stand up<span class="sr">{{ `: ${npc.label}` }}</span>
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
            />Mark down<span class="sr">{{ `: ${npc.label}` }}</span>
          </button>
          <ConditionChips
            v-if="whole(npc) && npc.conditions?.length"
            no-add
            :conditions="npc.conditions"
            :target="{ kind: 'npc', id: npc.id }"
            :who="npc.label"
          />
        </div>
        <NpcEditor
          v-if="editing === npc.id && whole(npc)"
          :npc="npc"
          @done="editing = ''"
        />
      </li>
    </ul>

    <a
      v-if="npcs.length > 8"
      class="link"
      href="#enemies"
      @click.prevent="jumpTo('enemies')"
    >Back to the top of the enemies</a>

    <div
      v-if="chosen.length"
      ref="bar"
      class="hit-bar"
    >
      <p><b>{{ chosen.length }} selected.</b> One attack, logged on each.</p>
      <AmountPicker
        ref="picker"
        v-model="hit"
        keys
        label="Damage to each"
      />
      <button
        type="button"
        class="btn primary"
        aria-keyshortcuts="Enter"
        :disabled="!store.online || !harm || !hit"
        @click="damage"
      >
        Log {{ hit }} damage on {{ chosen.length }}
      </button>
      <button
        type="button"
        class="btn line"
        :disabled="!store.online || !hit"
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
/* The word for its state goes below the name where both do not fit, and is never split. */
.npc-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: var(--space-2);
  min-width: 0;
}
.npc .chip {
  min-height: 3rem;
  min-width: 3rem;
  padding: 0 var(--space-3);
}
.npc .chip.listed.on:enabled,
.npc .chip.edit[aria-expanded="true"] {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--paper);
}
.npc-more {
  display: flex;
  flex: 1 1 100%;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.npc-acts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.npc-acts .edit {
  margin-left: auto;
}
.npc-state {
  color: var(--soot);
  font-weight: 700;
  white-space: nowrap;
}
.npc.changed {
  background: var(--paper-sunken);
}
.value-word {
  color: var(--soot);
  font-size: 1rem;
}
/* Shared columns: name, pool, actions, what is set. The name takes what the rest leaves. */
@media (min-width: 40.01em) {
  .npcs > ul {
    display: grid;
    grid-template-columns: minmax(9rem, 1fr) auto auto auto;
    column-gap: var(--space-2);
  }
  .npc {
    --pool-box: 1.125rem;
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
  }
  .npc .step-btn {
    min-width: 3.75rem;
    padding-inline: var(--space-1);
  }
  .npc > .pick {
    grid-column: 1;
    gap: var(--space-1);
  }
  .npc > .npc-pool,
  .npc > .npc-damage {
    grid-column: 2;
  }
  .npc > .npc-acts {
    grid-column: 3;
  }
  .npc > .npc-more {
    grid-column: 4;
  }
  .npc > .npc-edit {
    grid-column: 1 / -1;
  }
  .npc-pool {
    justify-self: end;
  }
  .npc .chip {
    padding-inline: var(--space-2);
  }
}
.npc.down .npc-name {
  color: var(--soot);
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
.npc-steps {
  display: flex;
  gap: var(--space-2);
}
.count-words {
  display: flex;
  flex-direction: column;
  min-width: 0;
  font-size: 0.8125rem;
  line-height: 1.2;
  overflow-wrap: anywhere;
}
.npc-pool-name {
  color: var(--role-harm, inherit);
}
.npc-damage {
  flex: 1 1 100%;
}
.npc-boxes {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  max-width: 100%;
}
/* A phone: one line each, and the rest below once the name is tapped. */
@media (max-width: 40em) {
  .npc .pick {
    flex: none;
    justify-content: center;
    min-width: 3rem;
  }
  .npc-expand {
    display: flex;
    flex: 1 1 6rem;
    align-items: center;
    gap: var(--space-1);
    min-width: min(6rem, 100%);
    min-height: 3rem;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    overflow-wrap: anywhere;
  }
  .npc-expand > .npc-chevron {
    flex: none;
  }
  .npc-expand[aria-expanded="true"] > .npc-chevron {
    transform: rotate(90deg);
  }
  .npc-mark {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    color: var(--soot);
    font-weight: 700;
  }
  .npc.open .npc-pool,
  .npc.open .npc-acts {
    flex: 1 1 100%;
  }
  .npc .npc-steps {
    gap: var(--space-1);
  }
  .npc .step-btn {
    min-width: 3.5rem;
    padding: 0 var(--space-1);
  }
  .npc-acts {
    gap: var(--space-1);
  }
  .npc .npc-acts .chip {
    gap: 4px;
    padding: 0 var(--space-2);
  }
}
/* Enlarged text: the name takes the line beside the tick, and a pool's words one below the boxes,
   so that no word is split. */
@media (max-width: 19em) {
  .npc-expand {
    flex-basis: calc(100% - 4rem);
  }
  .npc-boxes {
    flex-wrap: wrap;
    justify-content: flex-end;
  }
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
.hit-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) 0;
  border-top: 1px solid var(--rule);
  background: var(--paper-raised);
}
.hit-bar > p,
.hit-bar > .amounts {
  flex: 1 1 100%;
}
.hit-bar > .btn {
  flex: 1 1 auto;
  min-height: 3rem;
  padding-inline: var(--space-3);
}
/* A short screen or enlarged text would be all bar, so there it stays in the page. */
@media (min-height: 34em) {
  .npcs .hit-bar {
    position: sticky;
    bottom: var(--foot, 0px);
    z-index: 2;
  }
  html:has(.hit-bar) {
    scroll-padding-bottom: calc(var(--hit-room, 20rem) + var(--space-2));
  }
}
/* Keys: of no use to a thumb, and a narrow bar has no room for the hint. */
@media (hover: none), (max-width: 40em) {
  .hit-bar .keys {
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
