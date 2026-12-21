<script setup lang="ts">
import { onMounted, ref } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../components/AppIcon.vue";
import type { IconName } from "../components/icons";
import { adminApi, type ImportSummary, type Profile } from "./api";
import { useExplain } from "./explain";
import { focusOn } from "./focus";
import ProblemNote from "./ProblemNote.vue";
import RemoveImport from "./RemoveImport.vue";

const STATES: Record<ImportSummary["status"], { word: string; icon: IconName }> = {
  queued: { word: "Not finished", icon: "clock" },
  running: { word: "Not finished", icon: "clock" },
  done: { word: "Ready to review", icon: "ok" },
  failed: { word: "Failed", icon: "no" },
};

const { profiles } = defineProps<{ profiles: Profile[] }>();
/** The list, or the word that it could not be read, is there. */
const emit = defineEmits<{ read: [] }>();
const explain = useExplain();
const imports = ref<ImportSummary[]>([]);
const problem = ref("");

const SAVED = { word: "Saved", icon: "ok" } as const;
const state = (item: ImportSummary) => (item.status === "done" && item.saved ? SAVED : STATES[item.status]);

const name = ({ profile, profileName }: ImportSummary) =>
  profiles.find((item) => item.id === profile)?.name ?? profileName ?? "a deleted profile";
const when = (date: string) => new Date(date).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

async function load() {
  problem.value = "";
  try {
    imports.value = await adminApi.imports();
  } catch (error) {
    problem.value = explain(error);
  }
  emit("read");
}

const root = ref<HTMLElement>();

async function drop(id: string) {
  imports.value = imports.value.filter((item) => item.id !== id);
  // The focused button left with its row.
  await focusOn("h2", root.value);
  if (!imports.value.length) await focusOn("input[type=file]");
}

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
    ref="root"
    class="earlier-imports"
    aria-labelledby="earlier"
  >
    <h2
      id="earlier"
      tabindex="-1"
    >
      Earlier imports
    </h2>
    <ul class="imports">
      <li
        v-for="item in imports"
        :key="item.id"
      >
        <b>{{ item.fileName ?? "unnamed book" }}</b>
        <span class="sub">{{ name(item) }}, {{ when(item.createdAt) }}</span>
        <span class="tag"><AppIcon
          :name="state(item).icon"
          :size="18"
        />{{ state(item).word }}</span>
        <RouterLink
          class="btn line"
          :to="{ name: item.status === 'done' ? 'review' : 'progress', params: { id: item.id } }"
        >
          <template v-if="item.status === 'done'">
            {{ item.saved ? "Review again" : "Review" }}
          </template>
          <template v-else>
            {{ item.status === "failed" ? "See what failed" : "See the progress" }}
          </template>
          <span class="sr">{{ item.fileName ?? "unnamed book" }}</span>
        </RouterLink>
        <RemoveImport
          :id="item.id"
          :running="item.status === 'queued' || item.status === 'running'"
          :finished="item.status === 'done'"
          :file-name="item.fileName"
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
</style>
