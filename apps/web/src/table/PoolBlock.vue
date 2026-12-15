<script setup lang="ts">
import type { Target } from "@hireling/shared";
import { computed } from "vue";
import PoolList from "../components/PoolList.vue";
import type { PoolListItem } from "../components/types";
import { useRouter } from "vue-router";
import { changePool, deltaFor } from "./pools";
import { useSession } from "./session";

const { rows, target, who = undefined } = defineProps<{
  who?: string | undefined;
  rows: PoolListItem[];
  /** Whose pools these are; shared pools belong to nobody. */
  target: Target;
}>();

const store = useSession();
const router = useRouter();

/** A pool's name is a plain link; following it here keeps the app running. */
function follow(event: MouseEvent) {
  const link = (event.target as Element).closest("a.pool-title");
  if (!link || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  void router.push(link.getAttribute("href") ?? "/rules");
}
const shown = computed(() =>
  rows.map((row) => ({ ...row, who, ...(row.locked ? { valueWord: `${row.valueWord}, needs a connection` } : {}) })),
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
    @click="follow"
  />
</template>
