<script setup lang="ts">
import type { Command, NpcView } from "@hireling/shared";
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";
import AppIcon from "../../components/AppIcon.vue";
import ChoiceList from "../../components/ChoiceList.vue";
import { type Asset, tableApi, words } from "../api";
import { maximaOf } from "../assets";
import { useSession } from "../session";

const { npc } = defineProps<{ npc: NpcView }>();
const emit = defineEmits<{ done: [] }>();
const store = useSession();

const pools = computed(() => store.definition?.pools.filter((p) => p.scope === "entity") ?? []);
const picked = ref("");
const pool = computed(
  () =>
    pools.value.find((p) => p.id === picked.value) ??
    pools.value.find((p) => p.role === "harm") ??
    pools.value[0],
);
const held = computed(() => npc.pools?.[pool.value?.id ?? ""]);

const name = ref(npc.label);
const max = ref<number | string>(held.value?.max ?? "");
/** What is wrong with a field, shown at it; `problem` is what the server or the search said. */
const wrong = ref<{ name?: string; max?: string }>({});
const problem = ref("");
const ids = { name: useId(), max: useId(), hint: useId() };

function pick(event: Event) {
  picked.value = (event.target as HTMLSelectElement).value;
  max.value = held.value?.max ?? "";
}

const stem = (label: string) => label.replace(/ \d+$/, "");

/** Whether this enemy has nothing to track damage in, as one the rulebook has no statblock for. */
const bare = computed(() => !Object.keys(npc.pools ?? {}).length);
/** The others of its group in the same state. */
const alike = computed(() =>
  (store.view?.npcs ?? []).filter(
    (other) => other.id !== npc.id && stem(other.label) === stem(npc.label) && !Object.keys(other.pools ?? {}).length,
  ),
);
const together = ref(true);

function pooling(maxima: { id: string; max: number }[]) {
  const targets = bare.value && together.value ? [npc, ...alike.value] : [npc];
  return targets.flatMap((target) => maxima.map(({ id, max }) => ({ type: "npc.pool" as const, npc: target.id, pool: id, max })));
}

function give(maxima: { id: string; max: number }[], done: string) {
  if (!store.online) return;
  store.sendAll(pooling(maxima), { done, short: npc.label });
  emit("done");
}

/** The name and the maximum together, so that one undo takes both back. */
function apply() {
  const label = name.value.trim();
  const top = Number(max.value);
  // A pool the enemy does not have yet may stay without a maximum.
  const given = Boolean(pool.value) && (max.value !== "" || Boolean(held.value));
  wrong.value = {
    ...(label ? {} : { name: "Give it a name." }),
    ...(given && !(Number.isInteger(top) && top >= 1 && top <= 999) ? { max: "A maximum is 1 to 999." } : {}),
  };
  if (wrong.value.name || wrong.value.max || !store.online) return;
  const renamed = label !== npc.label;
  const changed = given && top !== held.value?.max;
  const commands: Command[] = [
    ...(renamed ? [{ type: "npc.rename" as const, npc: npc.id, label }] : []),
    ...(changed && pool.value ? pooling([{ id: pool.value.id, max: top }]) : []),
  ];
  if (commands.length) {
    const done =
      renamed && changed
        ? `${label} saved`
        : renamed
          ? `${npc.label} renamed to ${label}`
          : `${npc.label}: ${pool.value?.label}, maximum ${top}`;
    store.sendAll(commands, { done, short: npc.label });
  }
  emit("done");
}

const SHOWN = 5;
/** Searched by the GM: which statblock an unnamed one uses is theirs to say, never guessed. */
const search = ref("");
const offers = ref<Asset[]>([]);
const none = ref(false);
let asked = 0;
const maximaIn = (asset: Asset) =>
  pools.value.flatMap(({ id }) => {
    const max = asset.pools?.[id];
    return max === undefined ? [] : [{ id, max }];
  });

watch(
  () => [search.value.trim(), store.online] as const,
  async ([name, online]) => {
    const turn = ++asked;
    none.value = false;
    if (!name || !online) return void (offers.value = []);
    try {
      const found = await tableApi.assets(name);
      if (turn !== asked) return;
      offers.value = found.filter((asset) => asset.kind === "enemy" && maximaIn(asset).length).slice(0, SHOWN);
      none.value = !offers.value.length;
    } catch (error) {
      if (turn === asked) problem.value = words(error);
    }
  },
);

const choices = computed(() =>
  offers.value.map((asset, index) => ({
    id: String(index),
    label: asset.name,
    hint: [asset.fromBook ? "From the book" : "Saved", maximaOf(asset, store.definition)].filter(Boolean).join(". "),
  })),
);

function useStatblock(index: string) {
  const asset = offers.value[Number(index)];
  if (asset) give(maximaIn(asset), `${npc.label}: as ${asset.name}`);
}

const saving = ref(false);
const saved = ref("");
async function save() {
  let label = name.value.trim() || npc.label;
  // One of a numbered group is saved under the group's name, so that adding it again numbers it afresh.
  const grouped = store.view?.npcs.some((other) => other.id !== npc.id && stem(other.label) === stem(npc.label));
  if (label === npc.label && grouped) label = stem(label);
  saving.value = true;
  problem.value = "";
  try {
    await tableApi.saveAsset({ npc: npc.id, name: label });
    saved.value = `${label} saved to use again.`;
  } catch (error) {
    problem.value = words(error);
  } finally {
    saving.value = false;
  }
}

const removing = ref(false);
const keep = useTemplateRef<HTMLButtonElement>("keep");
/** The buttons swap places, so the focus is put on the harmless one. */
async function ask() {
  removing.value = true;
  await nextTick();
  keep.value?.focus();
}

function remove() {
  const done = `${npc.label} removed`;
  if (store.send({ type: "npc.remove", npc: npc.id }, { done, short: done })) emit("done");
}
</script>

<template>
  <section
    class="npc-edit"
    :aria-label="`Edit ${npc.label}`"
  >
    <div class="npc-edit-head">
      <h4>{{ npc.label }}</h4>
      <button
        type="button"
        class="btn line"
        @click="emit('done')"
      >
        Close<span class="sr">{{ ` ${npc.label}` }}</span>
      </button>
    </div>
    <button
      type="button"
      class="btn line npc-save"
      :disabled="!store.online || saving || Boolean(saved)"
      @click="save"
    >
      {{ saved ? "Saved to use again" : "Save to use again" }}
    </button>
    <p
      role="status"
      class="npc-saved"
    >
      <template v-if="saved">
        <AppIcon
          name="ok"
          :size="16"
        />{{ saved }}
      </template>
    </p>
    <form
      class="npc-edit-form"
      novalidate
      @submit.prevent="apply"
    >
      <div>
        <label class="field">
          Name
          <input
            v-model="name"
            name="npc-rename"
            maxlength="120"
            :aria-invalid="wrong.name ? true : undefined"
            :aria-describedby="wrong.name ? ids.name : undefined"
          >
        </label>
        <p
          v-if="wrong.name"
          :id="ids.name"
          class="field-problem"
          role="alert"
        >
          {{ wrong.name }}
        </p>
      </div>
      <label
        v-if="bare && alike.length"
        class="check"
      >
        <input
          v-model="together"
          type="checkbox"
          class="tick"
          name="npc-group"
        >Also for {{ alike.length === 1 ? alike[0]?.label : `${alike.length} others of the group` }}
      </label>
      <template v-if="bare">
        <div>
          <label class="field">
            Statblock or saved enemy
            <span
              :id="ids.hint"
              class="hint"
              aria-hidden="true"
            >Type part of a name, or give a maximum below.</span>
            <input
              v-model="search"
              name="npc-statblock"
              maxlength="100"
              autocomplete="off"
              :aria-describedby="ids.hint"
            >
          </label>
        </div>
        <p
          v-if="none"
          class="sub"
          role="status"
        >
          No statblock matches.
        </p>
        <ChoiceList
          v-if="choices.length"
          class="npc-statblock"
          :choices="choices"
          @choose="useStatblock"
        />
      </template>
      <div
        v-if="pool"
        class="npc-edit-line"
      >
        <label
          v-if="pools.length > 1"
          class="field"
        >
          Pool
          <select
            :value="pool.id"
            @change="pick"
          >
            <option
              v-for="item in pools"
              :key="item.id"
              :value="item.id"
            >{{ item.label }}</option>
          </select>
        </label>
        <label class="field">
          {{ pool.label }}, maximum
          <input
            v-model="max"
            name="npc-pool-max"
            type="number"
            inputmode="numeric"
            min="1"
            max="999"
            :aria-invalid="wrong.max ? true : undefined"
            :aria-describedby="wrong.max ? ids.max : undefined"
          >
        </label>
        <p
          v-if="wrong.max"
          :id="ids.max"
          class="field-problem"
          role="alert"
        >
          {{ wrong.max }}
        </p>
      </div>
      <button
        type="submit"
        class="btn line"
        :disabled="!store.online"
      >
        Save
      </button>
    </form>
    <p role="alert">
      {{ problem }}
    </p>
    <div
      v-if="removing"
      class="npc-confirm"
      role="group"
      :aria-label="`Remove ${npc.label}?`"
    >
      <p>Remove {{ npc.label }} from the scene?</p>
      <button
        type="button"
        class="btn destructive"
        :disabled="!store.online"
        @click="remove"
      >
        Remove
      </button>
      <button
        ref="keep"
        type="button"
        class="btn line"
        @click="removing = false"
      >
        Keep it
      </button>
    </div>
    <button
      v-else
      type="button"
      class="btn destructive"
      :disabled="!store.online"
      @click="ask"
    >
      Remove
    </button>
  </section>
</template>

<style>
.npc-edit {
  display: flex;
  flex: 1 1 100%;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  min-width: 0;
  padding: var(--space-3);
  margin: var(--space-2) 0;
  background: var(--paper-raised);
  border: 2px solid var(--rule-strong);
  border-radius: var(--radius-sheet);
}
.npc-edit-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  width: 100%;
}
.npc-edit [role="alert"]:empty,
.npc-saved:empty {
  position: absolute;
}
.npc-edit-form {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  width: 100%;
}
.npc-edit-form > div {
  width: 100%;
}
.npc-edit-line,
.npc-confirm {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2);
  width: 100%;
}
.npc-edit-line .field {
  flex: 1 1 8rem;
}
.npc-edit-line .field-problem {
  flex: 1 1 100%;
}
.npc-statblock {
  width: 100%;
}
.npc-confirm p {
  flex: 1 1 100%;
}
</style>
