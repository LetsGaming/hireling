<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { RouterLink, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import type { IconName } from "../../components/icons";
import AdminScreen from "../AdminScreen.vue";
import ProblemNote from "../ProblemNote.vue";
import RemoveImport from "../RemoveImport.vue";
import { adminApi, ApiError, type Job, type Step } from "../api";
import { plural } from "../entries";
import { useExplain } from "../explain";

const POLL_MS = 1500;
const RETRY_MS = 5000;
const STATES: Record<Step["state"], { word: string; icon: IconName; tone: string }> = {
  queued: { word: "Waiting", icon: "clock", tone: "plain" },
  running: { word: "Running", icon: "dot", tone: "ink" },
  done: { word: "Done", icon: "ok", tone: "ok" },
  failed: { word: "Failed", icon: "no", tone: "ink" },
};

const { id } = defineProps<{ id: string }>();
const explain = useExplain();
const router = useRouter();
const job = ref<Job | null>(null);
const problem = ref("");
const missing = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
let gone = false;

const running = computed(() => job.value?.status === "queued" || job.value?.status === "running");
const total = computed(() => Object.values(job.value?.counts ?? {}).reduce((sum, n) => sum + n, 0));
const announcement = computed(() => {
  if (job.value?.status === "done") return "The draft is ready.";
  const step = job.value?.steps.find((item) => item.state === "running");
  return step ? `Running: ${step.label}` : "";
});

function again(wait: number) {
  clearTimeout(timer);
  if (!gone) timer = setTimeout(check, wait);
}

async function check() {
  clearTimeout(timer);
  try {
    job.value = await adminApi.job(id);
    problem.value = "";
    if (running.value) again(POLL_MS);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) missing.value = true;
    else {
      problem.value = explain(error);
      if (problem.value) again(RETRY_MS);
    }
  }
}

function removed() {
  clearTimeout(timer);
  gone = true;
  void router.push({ name: "import" });
}

onMounted(check);
onUnmounted(() => {
  gone = true;
  clearTimeout(timer);
});
</script>

<template>
  <AdminScreen
    title="Reading the book"
    sign-out
  >
    <p
      class="sr"
      role="status"
    >
      {{ announcement }}
    </p>
    <ProblemNote v-if="missing">
      <p>There is no such import.</p>
    </ProblemNote>
    <p v-else-if="!job && !problem">
      Asking for the progress.
    </p>
    <ol
      v-if="job?.steps.length"
      class="steps"
    >
      <li
        v-for="step in job.steps"
        :key="step.id"
      >
        <span>{{ step.label }}</span>
        <span
          class="tag"
          :class="`tone-${STATES[step.state].tone}`"
        ><AppIcon
          :name="STATES[step.state].icon"
          :size="18"
        />{{ STATES[step.state].word }}</span>
      </li>
    </ol>
    <p v-if="running">
      You can leave this page and come back. Leaving does not stop the import.
    </p>
    <ProblemNote v-if="job?.status === 'failed'">
      <p>The import failed. {{ job.error }}</p>
    </ProblemNote>
    <ProblemNote v-if="problem">
      <p>{{ problem }}</p>
      <button
        type="button"
        class="btn line"
        @click="check"
      >
        Check again
      </button>
    </ProblemNote>
    <div
      v-if="job?.status === 'done'"
      class="form"
    >
      <p>The draft is ready: {{ plural(total, "entry", "entries") }}, {{ job.counts?.accepted ?? 0 }} accepted.</p>
      <RouterLink
        class="btn primary"
        :to="{ name: 'review', params: { id } }"
      >
        Review the draft
      </RouterLink>
    </div>
    <RemoveImport
      v-if="job"
      :id="id"
      :running="running"
      :finished="job.status === 'done'"
      :file-name="job.fileName"
      @removed="removed"
    />
    <div class="actions">
      <RouterLink
        class="link"
        :to="{ name: 'import' }"
      >
        <AppIcon
          name="back"
          :size="18"
        />Back to upload
      </RouterLink>
    </div>
  </AdminScreen>
</template>

<style>
.steps {
  list-style: none;
  margin: 0;
  padding: 0;
}
.steps li {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2) var(--space-4);
  min-height: 3rem;
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
</style>
