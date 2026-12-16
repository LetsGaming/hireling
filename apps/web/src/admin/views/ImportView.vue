<script setup lang="ts">
import FileField from "../../components/FileField.vue";
import { useAskWhileSending } from "../sending";
import { onMounted, onUnmounted, ref, useId } from "vue";
import { useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import AdminScreen from "../AdminScreen.vue";
import BookProfiles from "../BookProfiles.vue";
import ProblemNote from "../ProblemNote.vue";
import { adminApi, ApiError, MAX_BOOK_BYTES, type Profile } from "../api";
import { useExplain } from "../explain";
import { focusOn } from "../focus";
import { size } from "../format";
import EarlierImports from "../EarlierImports.vue";

const hintId1 = useId();
const hintId2 = useId();

const TOO_LARGE = "The file is too large. The limit is 150 MB.";

const router = useRouter();
const explain = useExplain();
const profiles = ref<Profile[] | null>(null);
const profile = ref("");
const file = ref<File | null>(null);
const problem = ref("");
const sending = ref<AbortController | null>(null);
const percent = ref(0);

/** Keeps the choice that is there, unless `wanted` names another. */
async function loadProfiles(wanted = profile.value) {
  problem.value = "";
  try {
    profiles.value = await adminApi.profiles();
    profile.value = profiles.value.some((p) => p.id === wanted) ? wanted : (profiles.value[0]?.id ?? "");
  } catch (error) {
    problem.value = explain(error);
  }
}

function choose(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null;
  problem.value = "";
}

async function submit() {
  if (sending.value) return;
  const book = file.value;
  problem.value = !book ? "Choose a PDF file first." : book.size > MAX_BOOK_BYTES ? TOO_LARGE : "";
  if (!book || problem.value) return focusOn(".problem");
  const controller = new AbortController();
  sending.value = controller;
  percent.value = 0;
  void focusOn("[data-cancel]");
  try {
    const { id } = await adminApi.upload(profile.value, book, controller.signal, (share) => {
      percent.value = Math.floor(share * 100);
    });
    // Sent and stored: leaving for its progress is not giving anything up.
    sending.value = null;
    await router.push({ name: "progress", params: { id } });
  } catch (error) {
    if (!controller.signal.aborted) {
      problem.value = error instanceof ApiError && error.status === 413 ? TOO_LARGE : explain(error);
    }
  } finally {
    if (sending.value === controller) sending.value = null;
  }
  if (problem.value) await focusOn(".problem");
}

function cancel() {
  sending.value?.abort();
  sending.value = null;
}

async function stop() {
  cancel();
  await focusOn("[type=submit]");
}

useAskWhileSending(() => sending.value !== null);
onMounted(() => loadProfiles());
onUnmounted(cancel);
</script>

<template>
  <AdminScreen
    title="Add a rulebook"
    sign-out
  >
    <ProblemNote v-if="!profiles && problem">
      <p>{{ problem }}</p>
      <button
        type="button"
        class="btn line"
        @click="loadProfiles()"
      >
        Try again
      </button>
    </ProblemNote>
    <p
      v-else-if="!profiles"
      role="status"
    >
      Loading.
    </p>
    <p v-else-if="!profiles.length">
      The importer has no book profile. Add one below.
    </p>
    <form
      v-else
      class="form"
      novalidate
      @submit.prevent="submit"
    >
      <label class="field">
        Book profile
        <select
          v-model="profile"
          name="profile"
          :disabled="!!sending"
          :aria-describedby="hintId1"
        >
          <option
            v-for="item in profiles"
            :key="item.id"
            :value="item.id"
          >{{ item.name }}</option>
        </select>
        <span
          :id="hintId1"
          class="hint"
          aria-hidden="true"
        >The profile tells the importer how the book is laid out.</span>
      </label>
      <label class="field">
        Book file
        <FileField
          name="file"
          accept="application/pdf,.pdf"
          :disabled="!!sending"
          :chosen="file ? `${file.name}, ${size(file.size)}` : ''"
          :aria-describedby="hintId2"
          @change="choose"
        />
        <span
          :id="hintId2"
          class="hint"
          aria-hidden="true"
        >A PDF of at most 150 MB. The book stays on this server. Adventure and character sheet files are deleted once they have been read. Adventures are added inside a campaign.</span>
      </label>
      <ProblemNote v-if="problem">
        <p>{{ problem }}</p>
      </ProblemNote>
      <div
        v-if="sending"
        class="form"
      >
        <p role="status">
          <AppIcon name="clock" /> {{ percent < 100 ? "Sending the book." : "Sent. The server is checking the file." }}
          Keep this page open.
        </p>
        <progress
          :value="percent"
          max="100"
          aria-label="Upload"
        />
        <div class="actions">
          <button
            type="button"
            class="btn line"
            data-cancel
            @click="stop"
          >
            Cancel upload
          </button>
          <span v-if="file">{{ percent }}% of {{ size(file.size) }}</span>
        </div>
      </div>
      <button
        v-else
        type="submit"
        class="btn primary"
      >
        Upload and read
      </button>
    </form>
    <EarlierImports
      v-if="!sending"
      :profiles="profiles ?? []"
    />
    <BookProfiles
      v-if="profiles && !sending"
      :profiles="profiles"
      @added="loadProfiles"
      @removed="loadProfiles()"
    />
  </AdminScreen>
</template>

<style>progress {
  width: 100%;
  accent-color: var(--lantern);
}
</style>
