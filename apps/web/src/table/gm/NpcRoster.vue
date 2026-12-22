<script setup lang="ts">
import type { Command, NpcView, Target } from "@hireling/shared";
import { computed, onMounted, onUnmounted, ref, useTemplateRef, watch } from "vue";
import AppIcon from "../../components/AppIcon.vue";
import { MAX_BOXES } from "../../components/boxes";
import AmountPicker from "../AmountPicker.vue";
import NpcEditor from "./NpcEditor.vue";
import NpcTrack from "./NpcTrack.vue";
import ConditionChips from "../ConditionChips.vue";
import { jumpTo } from "../focus";
import { useMedia } from "../media";
import { deltaFor, poolShade } from "../pools";
import { useSession } from "../session";
import { conditionName } from "../sheet";
import { COLUMNS, DOCKED } from "./screen";

const emit = defineEmits<{ condition: [targets: Target[]]; ticked: [count: number] }>();
const store = useSession();

const npcs = computed(() => store.view?.npcs ?? []);
/** Held by the screen, whose list head selects all of them. */
const selected = defineModel<string[]>("selected", { default: () => [] });
/** The row whose name, pool and removal are open. */
const editing = ref("");
const hit = ref(1);
const picker = useTemplateRef<InstanceType<typeof AmountPicker>>("picker");

/** One line for each enemy; its name opens the rest. */
const narrow = useMedia("(max-width: 40em)");
const columns = useMedia(COLUMNS);
const docked = useMedia(DOCKED);
const expanded = ref("");
const isOpen = (npc: NpcView) => expanded.value === npc.id;
/** Boxes on a closed line only where they fit beside the name. */
const MOST_ON_A_LINE = 8;
const boxed = (npc: NpcView, max: number) =>
  max <= MAX_BOXES && (isOpen(npc) || (!narrow.value && max <= MOST_ON_A_LINE));
const conditionNames = (npc: NpcView) =>
  (npc.conditions ?? []).map((held) => conditionName(store.definition, held)).join(", ");
const expand = (id: string) => (expanded.value = expanded.value === id ? "" : id);

const chosen = computed(() => npcs.value.filter((npc) => selected.value.includes(npc.id)));
watch(() => chosen.value.length, (count) => emit("ticked", count), { immediate: true });

/** Damage is counted on the harm pool an entity has in this system. */
const harm = computed(() => store.definition?.pools.find((p) => p.scope === "entity" && p.role === "harm"));
const harmOf = (npc: NpcView) => (harm.value ? npc.pools?.[harm.value.id] : undefined);
/** The pool a closed line counts: the harm pool, else the first. */
const linePool = (npc: NpcView) => (harmOf(npc) ? harm.value?.id : Object.keys(npc.pools ?? {})[0]);
/** The counted pool first, so that opening a row adds below the line. */
const poolsShown = (npc: NpcView) =>
  Object.entries(npc.pools ?? {})
    .filter(([id]) => isOpen(npc) || id === linePool(npc))
    .sort(([a]) => (a === linePool(npc) ? -1 : 1));
const poolOf = (id: string) => store.definition?.pools.find((p) => p.id === id);
const poolLabel = (id: string) => poolOf(id)?.label ?? id;
/** A harm pool counts damage, so more is worse and the buttons say so, as on a character. */
const isHarm = (id: string) => poolOf(id)?.role === "harm";
const codeOf = (id: string) => [
  `role-${poolOf(id)?.role ?? "harm"}`,
  { "shade-2": poolShade(store.definition?.pools ?? [], id) === 2 },
];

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

/** While something is selected, 1 to 5 set the amount and Enter hurts them, from anywhere in the roster. */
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

/** Sticks the bar above the foot and tells the page how much room focus needs below. */
function fit(): void {
  const foot = footOf();
  if (!foot) return;
  const style = getComputedStyle(foot);
  // A short screen tucks part of a sticky foot below the edge, or lets it scroll with the page.
  const height = style.position === "sticky" ? foot.offsetHeight + (parseFloat(style.bottom) || 0) : 0;
  root.value?.style.setProperty("--foot", `${height}px`);
  // In the dock the bar is part of the foot already.
  if (bar.value) rootStyle.setProperty("--hit-room", `${height + (docked.value ? 0 : bar.value.offsetHeight)}px`);
}

let resized: ResizeObserver | undefined;
watch(
  bar,
  (now, before) => {
    if (before) resized?.unobserve(before);
    if (!now) return;
    resized?.observe(now);
    fit();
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
      No enemies in this scene. The ones you add stay with it when you change the scene.
    </p>
    <ul>
      <li
        v-for="npc in npcs"
        :key="npc.id"
        class="npc role-harm"
        :class="{
          down: npc.down,
          open: isOpen(npc),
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
          <span class="sr">{{ `Select ${npc.label}` }}</span>
        </label>
        <button
          type="button"
          class="npc-expand"
          :aria-expanded="isOpen(npc)"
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
            /><span class="sr">, </span><span :class="narrow ? 'sr' : 'npc-state'">{{ narrow ? "down" : "Down" }}</span></span>
            <span
              v-if="npc.conditions?.length"
              class="npc-mark npc-held"
            ><AppIcon
              name="condition"
              :size="16"
            /><template v-if="narrow">{{ npc.conditions.length }}<span class="sr">{{ npc.conditions.length === 1 ? " condition" : " conditions" }}</span></template><span
              v-else
              class="npc-held-names"
            >{{ conditionNames(npc) }}</span></span>
          </span>
        </button>
        <!-- In the line, so that the suggestion arriving moves no row. -->
        <button
          v-if="npc.suggestDown && !npc.down"
          type="button"
          class="chip npc-suggest"
          :aria-label="`Mark down: ${npc.label}`"
          :disabled="!store.online"
          @click="down(npc, true)"
        >
          Down?
        </button>
        <div
          v-for="[id, pool] in poolsShown(npc)"
          :key="id"
          class="npc-pool"
          :class="codeOf(id)"
        >
          <span class="npc-boxes">
            <NpcTrack
              v-if="(!isOpen(npc) || id !== linePool(npc)) && boxed(npc, pool.max)"
              :value="pool.value"
              :max="pool.max"
              :name="`Correct ${poolLabel(id)} on ${npc.label}`"
              :disabled="!store.online"
              @correct="correct(npc, id, $event)"
            />
            <span class="count">{{ pool.value }}/{{ pool.max }}</span>
            <!-- One over the other, so that naming the pool keeps the row one line. -->
            <span
              v-if="isOpen(npc) && id !== linePool(npc)"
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
        <!-- Of the line's own pool: its boxes and its name, below the line so that the line stays. -->
        <div
          v-for="[id, pool] in isOpen(npc) ? poolsShown(npc).slice(0, 1) : []"
          :key="`below ${id}`"
          class="npc-below"
          :class="codeOf(id)"
        >
          <NpcTrack
            v-if="boxed(npc, pool.max)"
            :value="pool.value"
            :max="pool.max"
            :name="`Correct ${poolLabel(id)} on ${npc.label}`"
            :disabled="!store.online"
            @correct="correct(npc, id, $event)"
          />
          <span class="count-words">
            <span class="value-word">{{ poolOf(id)?.valueWord }}</span>
            <span class="npc-pool-name">{{ poolLabel(id) }}</span>
          </span>
        </div>
        <p
          v-if="!Object.keys(npc.pools ?? {}).length && damageOn(npc.label)"
          class="sub npc-damage"
        >
          Damage: {{ damageOn(npc.label) }}
        </p>
        <div
          v-if="isOpen(npc)"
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
        <div
          v-if="isOpen(npc) && (npc.down || npc.conditions?.length)"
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
          <ConditionChips
            v-if="npc.conditions?.length"
            no-add
            :conditions="npc.conditions"
            :target="{ kind: 'npc', id: npc.id }"
            :who="npc.label"
          />
        </div>
        <NpcEditor
          v-if="editing === npc.id && isOpen(npc)"
          :npc="npc"
          @done="editing = ''"
        />
      </li>
    </ul>

    <a
      v-if="npcs.length > 8 && !columns"
      class="link"
      href="#enemies"
      @click.prevent="jumpTo('enemies')"
    >Back to the top of the enemies</a>

    <!-- Always there, so that ticking a row brings nothing over the list. -->
    <Teleport
      to="#gm-foot-hit"
      defer
      :disabled="!docked"
    >
      <div
        v-if="npcs.length"
        ref="bar"
        class="hit-bar"
        :class="{ docked, idle: !chosen.length }"
        @keydown="docked && keys($event)"
      >
        <!-- One line in both states, so that ticking a row moves nothing. -->
        <p class="hit-line">
          <template v-if="chosen.length">
            <b>{{ chosen.length }} selected.</b>{{ " " }}
            <span class="sub keys">Keys: 1 to 5 set the amount, Enter hurts, Ctrl+Z undoes.</span>
          </template>
          <template v-else>
            Tick enemies to hurt several at once.
          </template>
        </p>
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
          :disabled="!store.online || !harm || !hit || !chosen.length"
          @click="damage"
        >
          {{ chosen.length ? `Hurt ${hit} on ${chosen.length}` : "Hurt" }}
        </button>
        <button
          type="button"
          class="btn line"
          :disabled="!store.online || !hit || !chosen.length"
          @click="heal"
        >
          {{ chosen.length ? `Heal ${hit} on ${chosen.length}` : "Heal" }}
        </button>
        <button
          type="button"
          class="btn line"
          :disabled="!store.online || !chosen.length"
          @click="emit('condition', chosen.map((npc) => ({ kind: 'npc', id: npc.id })))"
        >
          <AppIcon
            name="plus"
            :size="18"
          />{{ chosen.length ? `Condition on ${chosen.length}` : "Condition" }}
        </button>
      </div>
    </Teleport>
  </div>
</template>

<style>
.npcs {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  container-type: inline-size;
}
.npc {
  --pool-box: 1.25rem;
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 var(--space-2);
  border-bottom: 1px solid var(--rule);
}
.npc .pick {
  display: flex;
  flex: none;
  justify-content: center;
  min-width: 3rem;
  min-height: 3rem;
}
.npc-expand {
  display: flex;
  flex: 1 1 3rem;
  align-items: center;
  gap: var(--space-1);
  /* Its longest word is the narrowest it gets, so the row wraps before a word is split. */
  max-width: 100%;
  min-height: 3rem;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  overflow-wrap: break-word;
}
.npc-expand > .npc-chevron {
  flex: none;
}
.npc-expand[aria-expanded="true"] > .npc-chevron {
  transform: rotate(90deg);
}
/* The word for its state goes below the name where both do not fit, and is never split. */
.npc-title {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  align-items: center;
  column-gap: var(--space-2);
  min-width: 0;
}
.npc-name {
  max-width: 100%;
}
.npc-mark {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: var(--soot);
  font-weight: 700;
}
.npc-state {
  white-space: nowrap;
}
/* What is set takes what the name leaves. */
.npc-held {
  color: var(--condition);
  min-width: 2rem;
  overflow: hidden;
}
.npc-held-names {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 400;
}
/* A short word, so that it takes little of the name's room. */
.npc .chip.npc-suggest {
  flex: none;
  justify-content: center;
  padding: 0;
}
.npc-below .count-words {
  max-width: 8rem;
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
.npc.changed::before {
  content: "";
  position: absolute;
  top: 3px;
  bottom: 3px;
  left: 0;
  border-left: 3px solid var(--ink);
}
.value-word {
  color: var(--soot);
  font-size: 1rem;
}
@media (min-width: 40.01em) {
  .npc {
    --pool-box: 1.125rem;
  }
  .npc .step-btn {
    min-width: 3.75rem;
    padding-inline: var(--space-1);
  }
  .npc .chip {
    padding-inline: var(--space-2);
  }
  /* What a row opens goes below its line. */
  .npc-pool ~ .npc-pool,
  .npc-acts,
  .npc-edit {
    flex: 1 1 100%;
  }
  .npc-title {
    flex-wrap: nowrap;
  }
  .npc-held {
    flex: 1 1 0;
  }
  /* No width of its own, so that the words never push the pool off the line. */
  .npc-held-names {
    flex: 1;
    width: 0;
  }
}
/* A full enemy's boxes make room for what stands beside its name: the suggestion, or "Down". */
@container (max-width: 34rem) {
  .npc:not(.open):is(.down, :has(.npc-suggest)) .npc-pool .track {
    display: none;
  }
}
/* A narrow column keeps the count and drops the boxes of a closed line. */
@container (max-width: 28rem) {
  .npc:not(.open) .npc-pool .track {
    display: none;
  }
}
/*
 * An opened enemy: its line stays as it was, with the steps where they are. What opens stands below,
 * from the edge of the name.
 */
.npc.open {
  --indent: calc(3rem + var(--space-2));
  padding-bottom: var(--space-1);
}
.npc.open .npc-below,
.npc.open .npc-pool ~ .npc-pool,
.npc.open .npc-acts,
.npc.open .npc-more {
  display: flex;
  flex: 1 1 100%;
  flex-wrap: wrap;
  align-items: center;
  padding-left: var(--indent);
}
.npc-below {
  column-gap: var(--space-2);
}
.npc.open .npc-acts,
.npc.open .npc-more {
  margin-top: var(--space-1);
}
.npc.open .npc-pool ~ .npc-pool .npc-boxes {
  flex-wrap: wrap;
}
.npc .count {
  min-width: 3ch;
  text-align: right;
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
  color: var(--role, inherit);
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
@media (max-width: 40em) {
  .npc {
    column-gap: var(--space-1);
  }
  .npc.open {
    --indent: calc(3rem + var(--space-1));
  }
  .npc .step-btn {
    gap: 2px;
    min-width: 3.5rem;
    padding: 0 2px;
  }
  .npc-expand {
    gap: 2px;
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
  .npc.open {
    --indent: 0px;
  }
  .npc-boxes {
    flex-wrap: wrap;
    justify-content: flex-end;
  }
}
.npc .track {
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
.hit-line .keys {
  font-size: 0.875rem;
}
.hit-bar > .btn {
  flex: 1 1 auto;
  min-height: 3rem;
  padding-inline: var(--space-3);
}
/* In the dock: two rows of targets. It takes its room even while nothing is ticked, so the dock never grows. */
.hit-bar.docked {
  position: relative;
  padding: 0;
  border: 0;
  background: none;
}
.hit-bar.docked.idle {
  visibility: hidden;
}
.hit-bar.docked > p {
  display: none;
}
.hit-bar.docked > .btn {
  flex: 1 1 5.5rem;
  min-width: 0;
  padding: 0 var(--space-1);
  line-height: 1.15;
}
.hit-bar.docked > .btn .icon {
  display: none;
}
.hit-bar.docked .field-problem {
  position: absolute;
  bottom: 100%;
  left: 0;
  right: 0;
  padding: var(--space-1);
  background: var(--paper-raised);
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
