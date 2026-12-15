<script setup lang="ts">
import type { Command } from "@hireling/shared";
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";
import ChoiceList from "../../components/ChoiceList.vue";
import { type Asset, tableApi } from "../api";
import { maximaOf } from "../assets";
import { useSession } from "../session";

const emit = defineEmits<{ added: [] }>();
const store = useSession();
const label = ref("");
const count = ref<number | string>(1);
const max = ref<number | string>("");
const poolId = ref("");
const listed = ref(false);
const leader = ref("");
const leaderMax = ref<number | string>("");
const problem = ref("");

const pools = computed(() => store.definition?.pools.filter((p) => p.scope === "entity") ?? []);
const pool = computed(
  () => pools.value.find((p) => p.id === poolId.value) ?? pools.value.find((p) => p.role === "harm") ?? pools.value[0],
);

/** The further maxima a saved enemy brought along. */
const more = ref<{ id: string; max: number | string }[]>([]);
const poolName = (id: string) => pools.value.find((p) => p.id === id)?.label ?? id;

function choosePool(id: string) {
  const found = more.value.find((other) => other.id === id);
  if (found) {
    const rest = more.value.filter((other) => other !== found);
    more.value = max.value === "" || !pool.value ? rest : [{ id: pool.value.id, max: max.value }, ...rest];
    max.value = found.max;
  }
  poolId.value = id;
}

const SHOWN = 5;
const offers = ref<Asset[]>([]);
/** The name as last picked, which needs no further offers. */
const picked = ref("");
const filled = ref("");
const status = useTemplateRef<HTMLElement>("status");
let asked = 0;

watch(
  () => [label.value.trim(), store.online] as const,
  async ([name, online]) => {
    const turn = ++asked;
    if (name !== picked.value) filled.value = "";
    if (!name || !online || name === picked.value) return void (offers.value = []);
    // Without offers the form still works by hand.
    const found = await tableApi.assets(name).catch(() => []);
    if (turn === asked) offers.value = found.filter((asset) => asset.kind === "enemy");
  },
);

const choices = computed(() =>
  offers.value.slice(0, SHOWN).map((asset, index) => ({
    id: String(index),
    label: asset.name,
    hint: [asset.fromBook ? "From the book" : "Saved", maximaOf(asset, store.definition)].filter(Boolean).join(". "),
  })),
);

async function pick(index: string) {
  const asset = offers.value[Number(index)];
  if (!asset) return;
  const held = pools.value.flatMap((p) => {
    const top = asset.pools?.[p.id];
    return top === undefined ? [] : [{ id: p.id, role: p.role, max: top }];
  });
  const first = held.find((p) => p.role === "harm") ?? held[0];
  picked.value = asset.name.trim();
  label.value = asset.name;
  poolId.value = first?.id ?? "";
  max.value = first?.max ?? "";
  more.value = held.filter((p) => p !== first).map((p) => ({ id: p.id, max: p.max }));
  offers.value = [];
  filled.value = `Filled in from ${asset.name}. Change anything before adding.`;
  // The button that was pressed is gone.
  await nextTick();
  status.value?.focus();
}

const valid = (top: number) => Number.isInteger(top) && top >= 1 && top <= 999;

function add() {
  const name = label.value.trim();
  const many = Number(count.value);
  const top = max.value === "" ? undefined : Number(max.value);
  const extra = more.value.filter((other) => other.max !== "").map((other) => ({ id: other.id, max: Number(other.max) }));
  const chief = leader.value.trim();
  // An empty maximum is the same as the others'.
  const chiefTop = leaderMax.value === "" ? top : Number(leaderMax.value);
  problem.value = !name
    ? "Give it a name."
    : !Number.isInteger(many) || many < 1 || many > 50
      ? "Add 1 to 50 at a time."
      : (top !== undefined && !valid(top)) || (chief && chiefTop !== undefined && !valid(chiefTop)) || !extra.every((other) => valid(other.max))
        ? "A maximum is 1 to 999, or empty."
        : "";
  if (problem.value || !store.online) return;
  const added = many === 1 ? `${name} added` : `${many} added: ${name}`;
  const group = (label: string, size: number, most: number | undefined): Command => ({
    type: "npc.add",
    label,
    count: size,
    listed: listed.value,
    ...(pool.value && most !== undefined ? { pool: { id: pool.value.id, max: most } } : {}),
    ...(extra.length ? { extra } : {}),
  });
  store.sendAll([group(name, many, top), ...(chief ? [group(chief, 1, chiefTop)] : [])], {
    done: chief ? `${added} and ${chief}` : added,
    short: name,
  });
  emit("added");
}
</script>

<template>
  <form
    id="npc-add"
    class="npc-add"
    novalidate
    @submit.prevent="add"
  >
    <label class="field wide-field">
      Name
      <input
        v-model="label"
        name="npc-name"
        maxlength="100"
        autocomplete="off"
      >
    </label>
    <p
      class="sr"
      role="status"
    >
      {{ choices.length ? `${choices.length} ${choices.length === 1 ? "enemy" : "enemies"} offered below the name.` : "" }}
    </p>
    <div
      v-if="choices.length"
      class="wide-field"
      role="group"
      aria-label="Enemies with this name"
    >
      <ChoiceList
        :choices="choices"
        @choose="pick"
      />
      <p
        v-if="offers.length > choices.length"
        class="sub"
      >
        More match. Type more of the name.
      </p>
    </div>
    <p
      ref="status"
      class="wide-field sub npc-filled"
      role="status"
      tabindex="-1"
    >
      {{ filled }}
    </p>
    <label class="check wide-field">
      <input
        v-model="listed"
        type="checkbox"
        class="tick"
      >Players see the name
    </label>
    <label class="field">
      How many
      <input
        v-model="count"
        name="npc-count"
        type="number"
        inputmode="numeric"
        min="1"
        max="50"
      >
    </label>
    <label
      v-if="pools.length > 1"
      class="field"
    >
      Pool
      <select
        :value="pool?.id"
        @change="choosePool(($event.target as HTMLSelectElement).value)"
      >
        <option
          v-for="item in pools"
          :key="item.id"
          :value="item.id"
        >{{ item.label }}</option>
      </select>
    </label>
    <label
      v-if="pool"
      class="field"
    >
      {{ pool.label }}, maximum
      <span class="hint">Leave empty for no boxes.</span>
      <input
        v-model="max"
        name="npc-max"
        type="number"
        inputmode="numeric"
        min="1"
        max="999"
      >
    </label>
    <label
      v-for="other in more"
      :key="other.id"
      class="field"
    >
      {{ poolName(other.id) }}, maximum
      <input
        v-model="other.max"
        :name="`npc-max-${other.id}`"
        type="number"
        inputmode="numeric"
        min="1"
        max="999"
      >
    </label>
    <label class="field wide-field">
      Leader (optional)
      <span class="hint">Their name, if they have one.</span>
      <input
        v-model="leader"
        name="npc-leader"
        maxlength="100"
        autocomplete="off"
      >
    </label>
    <label
      v-if="pool && leader.trim()"
      class="field"
    >
      Leader, {{ pool.label }} maximum
      <input
        v-model="leaderMax"
        name="npc-leader-max"
        type="number"
        inputmode="numeric"
        min="1"
        max="999"
        :placeholder="String(max)"
      >
    </label>
    <p
      class="wide-field"
      role="alert"
    >
      {{ problem }}
    </p>
  </form>
</template>

<style>
.npc-add {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2);
}
.npc-add .field {
  flex: 1 1 8rem;
}
.npc-add .wide-field {
  flex: 1 1 100%;
}
.npc-filled:empty {
  position: absolute;
}
</style>
