<script setup lang="ts">
import type { Command } from "@hireling/shared";
import { computed, nextTick, ref, type Ref, useId, useTemplateRef, watch } from "vue";
import ChoiceList from "../../components/ChoiceList.vue";
import { type Asset, tableApi } from "../api";
import { maximaOf } from "../assets";
import { useDraft } from "../build/drafts";
import { useSession } from "../session";

const emit = defineEmits<{ added: [] }>();
/** The form as last left, so that Back or a tab tap loses nothing that was typed. */
const draft = useDraft("enemy add");
const store = useSession();
const label = ref("");
const count = ref<number | string>(1);
const max = ref<number | string>("");
const poolId = ref("");
const listed = ref(false);
const leader = ref("");
const leaderMax = ref<number | string>("");
type Wrong = "name" | "count" | "max" | "leader" | `max-${string}`;
/** What is wrong, by the field it is wrong in. */
const problems = ref<Partial<Record<Wrong, string>>>({});
const base = useId();
const wrong = (at: Wrong) => ({
  "aria-invalid": problems.value[at] ? true : undefined,
  "aria-describedby":
    [problems.value[at] ? `${base}-${at}` : "", at === "max" ? `${base}-max-hint` : ""].filter(Boolean).join(" ") ||
    undefined,
});
const form = useTemplateRef<HTMLFormElement>("form");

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

const fields = { label, count, max, poolId, listed, leader, leaderMax, more };
if (draft.value) {
  const kept = JSON.parse(draft.value) as Record<string, unknown>;
  for (const [key, field] of Object.entries(fields)) (field as Ref<unknown>).value = kept[key];
}
watch(
  () => Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.value])),
  (held) => (draft.value = JSON.stringify(held)),
  { deep: true, flush: "sync" },
);

const SHOWN = 5;
const offers = ref<Asset[]>([]);
/** The name as last picked, which needs no further offers. */
const picked = ref(label.value.trim());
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
  const range = "A maximum is 1 to 999, or empty.";
  problems.value = {
    ...(name ? {} : { name: "Give it a name." }),
    ...(Number.isInteger(many) && many >= 1 && many <= 50 ? {} : { count: "Add 1 to 50 at a time." }),
    ...(top !== undefined && !valid(top) ? { max: range } : {}),
    ...(chief && leaderMax.value !== "" && !valid(Number(leaderMax.value)) ? { leader: range } : {}),
    ...Object.fromEntries(extra.filter((other) => !valid(other.max)).map((other) => [`max-${other.id}`, range])),
  };
  if (Object.keys(problems.value).length) {
    void nextTick(() => form.value?.querySelector<HTMLElement>("[aria-invalid]")?.focus());
    return;
  }
  if (!store.online) return;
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
  draft.value = "";
  emit("added");
}
</script>

<template>
  <form
    id="npc-add"
    ref="form"
    class="npc-add"
    novalidate
    @submit.prevent="add"
  >
    <div
      class="wide-field"
    >
      <label class="field">
        Name
        <input
          v-model="label"
          name="npc-name"
          v-bind="wrong('name')"
          maxlength="100"
          autocomplete="off"
        >
      </label>
      <p
        v-if="problems.name"
        :id="`${base}-name`"
        class="field-problem"
        role="alert"
      >
        {{ problems.name }}
      </p>
    </div>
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
    <div
      class="part"
    >
      <label class="field">
        How many
        <input
          v-model="count"
          name="npc-count"
          v-bind="wrong('count')"
          type="number"
          inputmode="numeric"
          min="1"
          max="50"
        >
      </label>
      <p
        v-if="problems.count"
        :id="`${base}-count`"
        class="field-problem"
        role="alert"
      >
        {{ problems.count }}
      </p>
    </div>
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
    <div
      v-if="pool"
      class="part"
    >
      <label
        class="field"
      >
        {{ pool.label }}, maximum
        <span
          :id="`${base}-max-hint`"
          class="hint"
          aria-hidden="true"
        >Leave empty for no boxes.</span>
        <input
          v-model="max"
          name="npc-max"
          v-bind="wrong('max')"
          type="number"
          inputmode="numeric"
          min="1"
          max="999"
        >
      </label>
      <p
        v-if="problems.max"
        :id="`${base}-max`"
        class="field-problem"
        role="alert"
      >
        {{ problems.max }}
      </p>
    </div>
    <div
      v-for="other in more"
      :key="other.id"
      class="part"
    >
      <label
        class="field"
      >
        {{ poolName(other.id) }}, maximum
        <input
          v-model="other.max"
          :name="`npc-max-${other.id}`"
          v-bind="wrong(`max-${other.id}`)"
          type="number"
          inputmode="numeric"
          min="1"
          max="999"
        >
      </label>
      <p
        v-if="problems[`max-${other.id}`]"
        :id="`${base}-max-${other.id}`"
        class="field-problem"
        role="alert"
      >
        {{ problems[`max-${other.id}`] }}
      </p>
    </div>
    <label class="field wide-field">
      Leader (optional)
      <span
        :id="`${base}-leader-hint`"
        class="hint"
        aria-hidden="true"
      >Their name, if they have one.</span>
      <input
        v-model="leader"
        name="npc-leader"
        :aria-describedby="`${base}-leader-hint`"
        maxlength="100"
        autocomplete="off"
      >
    </label>
    <div
      v-if="pool && leader.trim()"
      class="part"
    >
      <label
        class="field"
      >
        Leader, {{ pool.label }} maximum
        <input
          v-model="leaderMax"
          name="npc-leader-max"
          v-bind="wrong('leader')"
          type="number"
          inputmode="numeric"
          min="1"
          max="999"
          :placeholder="String(max)"
        >
      </label>
      <p
        v-if="problems.leader"
        :id="`${base}-leader`"
        class="field-problem"
        role="alert"
      >
        {{ problems.leader }}
      </p>
    </div>
  </form>
</template>

<style>
.npc-add {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2);
}
.npc-add .part {
  flex: 1 1 8rem;
  min-width: 0;
}
.npc-add .wide-field {
  flex: 1 1 100%;
}
.npc-filled:empty {
  position: absolute;
}
</style>
