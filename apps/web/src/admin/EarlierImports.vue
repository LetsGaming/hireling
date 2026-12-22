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
/** The import whose switch is being sent, and the one whose switch could not be. */
const sending = ref("");
const refused = ref<{ id: string; words: string } | null>(null);

async function show(item: ImportSummary, on: boolean) {
  sending.value = item.id;
  refused.value = null;
  try {
    await adminApi.showPictures(item.id, on);
    item.publicPictures = on;
  } catch (error) {
    refused.value = { id: item.id, words: explain(error) };
  }
  sending.value = "";
}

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
        <div
          v-if="item.saved && item.pictures"
          class="public-pictures"
        >
          <label class="check">
            <input
              type="checkbox"
              :checked="item.publicPictures"
              :disabled="sending === item.id"
              :aria-describedby="`pictures-${item.id}`"
              @change="show(item, ($event.target as HTMLInputElement).checked)"
            >
            Show its {{ item.pictures }} pictures without a campaign
          </label>
          <p
            :id="`pictures-${item.id}`"
            class="sub"
          >
            {{ item.publicPictures
              ? "Anyone who reaches this server sees them."
              : "They show only inside a campaign that uses this book." }}
            Turn this on only if the book's licence allows it. That is yours to answer for.
          </p>
          <p
            v-if="refused?.id === item.id"
            role="alert"
          >
            Not changed. {{ refused.words }}
          </p>
        </div>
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
.public-pictures {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-2) 0;
}
</style>
