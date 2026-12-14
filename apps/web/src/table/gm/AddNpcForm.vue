<script setup lang="ts">
import { computed, ref } from "vue";
import { useSession } from "../session";

const emit = defineEmits<{ added: [] }>();
const store = useSession();
const label = ref("");
const count = ref<number | string>(1);
const max = ref<number | string>("");
const poolId = ref("");
const listed = ref(false);
const problem = ref("");

const pools = computed(() => store.definition?.pools.filter((p) => p.scope === "entity") ?? []);
const pool = computed(
  () => pools.value.find((p) => p.id === poolId.value) ?? pools.value.find((p) => p.role === "harm") ?? pools.value[0],
);

function add() {
  const name = label.value.trim();
  const many = Number(count.value);
  const top = max.value === "" ? undefined : Number(max.value);
  problem.value = !name
    ? "Give it a name."
    : !Number.isInteger(many) || many < 1 || many > 50
      ? "Add 1 to 50 at a time."
      : top !== undefined && (!Number.isInteger(top) || top < 1 || top > 999)
        ? "A maximum is 1 to 999, or empty."
        : "";
  if (problem.value) return;
  const done = many === 1 ? `${name} added` : `${many} added: ${name}`;
  const sent = store.send(
    {
      type: "npc.add",
      label: name,
      count: many,
      listed: listed.value,
      ...(pool.value && top !== undefined ? { pool: { id: pool.value.id, max: top } } : {}),
    },
    { done, short: name },
  );
  if (!sent) return;
  emit("added");
}
</script>

<template>
  <form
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
      >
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
        @change="poolId = ($event.target as HTMLSelectElement).value"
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
      <input
        v-model="max"
        name="npc-max"
        type="number"
        inputmode="numeric"
        min="1"
        max="999"
      >
    </label>
    <label class="check wide-field">
      <input
        v-model="listed"
        type="checkbox"
        class="tick"
      >Players see the name
    </label>
    <p
      class="wide-field"
      role="alert"
    >
      {{ problem }}
    </p>
    <button
      type="submit"
      class="btn line wide-field"
      :disabled="!store.online"
    >
      Add to the scene
    </button>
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
</style>
