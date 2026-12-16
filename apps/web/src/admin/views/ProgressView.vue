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
import { clock } from "../format";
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
const checkedAt = ref("");
/** When the file arrived, from the list of imports. */
const uploadedAt = ref("");
const minutes = ref(0);
let timer: ReturnType<typeof setTimeout> | undefined;
let gone = false;

/** A stalled job is days old, which no one reads off a count of minutes. */
const age = computed(() => {
  const passed = minutes.value;
  if (passed < 1) return "less than a minute";
  if (passed < 60) return plural(passed, "minute");
  if (passed < 24 * 60) return plural(Math.floor(passed / 60), "hour");
  return plural(Math.floor(passed / (24 * 60)), "day");
});
const running = computed(() => job.value?.status === "queued" || job.value?.status === "running");
const total = computed(() => Object.values(job.value?.counts ?? {}).reduce((sum, n) => sum + n, 0));
const announcement = computed(() => {
  if (job.value?.status === "done") return "The book is read.";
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
    checkedAt.value = clock(new Date());
    if (uploadedAt.value) minutes.value = Math.max(0, Math.floor((Date.now() - Date.parse(uploadedAt.value)) / 60_000));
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

onMounted(async () => {
  // Without it the page only lacks the age, so a failure is left to the check that follows.
  const imports = await adminApi.imports().catch(() => []);
  uploadedAt.value = imports.find((item) => item.id === id)?.createdAt ?? "";
  await check();
});
onUnmounted(() => {
  gone = true;
  clearTimeout(timer);
});
</script>

<template>
  <AdminScreen
    title="Reading the book"
    :subtitle="job?.fileName ?? undefined"
    :back="{ to: { name: 'import' }, label: 'Back to upload' }"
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
      Loading.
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
    <p v-if="job?.status === 'queued'">
      Another book is being read first.
    </p>
    <p v-if="running">
      You can leave this page. The import keeps going.
    </p>
    <p
      v-if="running && checkedAt"
      class="sub"
    >
      <template v-if="uploadedAt">
        Uploaded {{ age }} ago.
      </template>
      Last checked {{ checkedAt }}.
    </p>
    <template v-if="job?.status === 'failed'">
      <ProblemNote>
        <p>The import failed. {{ job.error }}</p>
      </ProblemNote>
      <RouterLink
        class="btn primary"
        :to="{ name: 'import' }"
      >
        Upload another file
      </RouterLink>
    </template>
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
      <p>The book is read: {{ plural(total, "entry", "entries") }}, {{ job.counts?.accepted ?? 0 }} accepted.</p>
      <p>Next you check what was read. Nothing is used before you finish.</p>
      <RouterLink
        class="btn primary"
        :to="{ name: 'review', params: { id } }"
      >
        Review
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
