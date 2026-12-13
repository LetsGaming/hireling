<script setup lang="ts">
import { onMounted, ref } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../components/AppIcon.vue";
import type { IconName } from "../components/icons";
import { adminApi, type ImportSummary, type Profile } from "./api";
import { useExplain } from "./explain";
import ProblemNote from "./ProblemNote.vue";
import RemoveImport from "./RemoveImport.vue";

const STATES: Record<ImportSummary["status"], { word: string; icon: IconName }> = {
  queued: { word: "Not finished", icon: "clock" },
  running: { word: "Not finished", icon: "clock" },
  done: { word: "Draft ready", icon: "ok" },
  failed: { word: "Failed", icon: "no" },
};

const { profiles } = defineProps<{ profiles: Profile[] }>();
const explain = useExplain();
const imports = ref<ImportSummary[]>([]);
const problem = ref("");

const name = (profile: string) => profiles.find((item) => item.id === profile)?.name ?? profile;
const when = (date: string) => new Date(date).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

async function load() {
  problem.value = "";
  try {
    imports.value = await adminApi.imports();
  } catch (error) {
    problem.value = explain(error);
  }
}

const drop = (id: string) => (imports.value = imports.value.filter((item) => item.id !== id));

onMounted(load);
</script>

<template>
  <ProblemNote v-if="problem">
    <p>The earlier imports could not be read. {{ problem }}</p>
    <button
      type="button"
      class="btn line"
      @click="load"
    >
      Read them again
    </button>
  </ProblemNote>
  <section
    v-if="imports.length"
    aria-labelledby="earlier"
  >
    <h2 id="earlier">
      Earlier imports
    </h2>
    <ul class="imports">
      <li
        v-for="item in imports"
        :key="item.id"
      >
        <RouterLink
          class="link"
          :to="{ name: 'progress', params: { id: item.id } }"
        >
          {{ name(item.profile) }}, {{ when(item.createdAt) }}
        </RouterLink>
        <span class="tag"><AppIcon
          :name="STATES[item.status].icon"
          :size="18"
        />{{ STATES[item.status].word }}</span>
        <RemoveImport
          :id="item.id"
          :running="item.status === 'queued' || item.status === 'running'"
          @removed="drop(item.id)"
        />
      </li>
    </ul>
  </section>
</template>

<style>
.imports > li {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-1);
  padding: var(--space-3) 0;
  border-bottom: 1px solid var(--rule);
}
.imports .link {
  justify-content: flex-start;
  padding: 0;
  text-align: left;
}
</style>
