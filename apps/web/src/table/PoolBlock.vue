<script setup lang="ts">
import type { Target } from "@hireling/shared";
import { computed } from "vue";
import PoolList from "../components/PoolList.vue";
import type { PoolListItem } from "../components/types";
import { changePool, deltaFor } from "./pools";
import { useSession } from "./session";

const { rows, target } = defineProps<{
  rows: PoolListItem[];
  /** Whose pools these are; shared pools belong to nobody. */
  target: Target;
}>();

const store = useSession();
const shown = computed(() =>
  rows.map((row) => (row.locked ? { ...row, valueWord: `${row.valueWord}, needs a connection` } : row)),
);
const row = (id: string) => rows.find((r) => r.id === id);

function step(id: string, delta: number) {
  const found = row(id);
  if (found) changePool(store, target, found, delta);
}

function set(id: string, box: number | undefined) {
  const found = row(id);
  if (found) changePool(store, target, found, deltaFor(found.value, box));
}
</script>

<template>
  <PoolList
    :pools="shown"
    @step="step"
    @set="set"
  />
</template>
