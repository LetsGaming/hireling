<script setup lang="ts">
import FileField from "../../components/FileField.vue";
import { STALLED, useAskWhileSending, useStalled } from "../sending";
import { onMounted, onUnmounted, ref, useId } from "vue";
import { useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import AdminScreen from "../AdminScreen.vue";
import BookProfiles from "../BookProfiles.vue";
import ProblemNote from "../ProblemNote.vue";
import { adminApi, ApiError, fileRefused, MAX_BOOK_BYTES, type Profile } from "../api";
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
/** The earlier imports and the form arrive together, or one would push the other. */
const importsRead = ref(false);
const file = ref<File | null>(null);
const problem = ref("");
/** What is wrong with a choice, said at the field it was made in. */
const wrong = ref<{ field: "profile" | "file"; text: string } | null>(null);
const wrongId = useId();
const said = (field: "profile" | "file") => (wrong.value?.field === field ? wrong.value.text : undefined);
const sending = ref<AbortController | null>(null);
const percent = ref(0);
const stalled = useStalled(
  () => sending.value !== null,
  () => percent.value,
);

async function refuse(field: "profile" | "file", text: string) {
  wrong.value = { field, text };
  await focusOn(`[name=${field}]`);
}

/** Keeps the choice that is there, unless `wanted` names another. */
async function loadProfiles(wanted = profile.value) {
  problem.value = "";
  try {
    profiles.value = await adminApi.profiles();
    // Never chosen for them: a book read with the wrong profile comes out wrong.
    profile.value = profiles.value.some((p) => p.id === wanted) ? wanted : "";
  } catch (error) {
    problem.value = explain(error);
  }
}

function choose(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null;
  problem.value = "";
  wrong.value = null;
}

async function submit() {
  if (sending.value) return;
  const book = file.value;
  problem.value = "";
  wrong.value = null;
  if (!profile.value) return refuse("profile", "Choose your book.");
  if (!book) return refuse("file", "Choose a PDF file first.");
  if (book.size > MAX_BOOK_BYTES) return refuse("file", TOO_LARGE);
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
      const text = error instanceof ApiError && error.status === 413 ? TOO_LARGE : explain(error);
      if (fileRefused(error)) wrong.value = { field: "file", text };
      else problem.value = text;
    }
  } finally {
    if (sending.value === controller) sending.value = null;
  }
  if (wrong.value) await focusOn("[name=file]");
  else if (problem.value) await focusOn(".problem");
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
    :loaded="importsRead && Boolean(profiles || problem)"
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
    <p v-else-if="profiles && !profiles.length">
      The importer has no book profile. Add one below.
    </p>
    <form
      v-else-if="profiles"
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
          :aria-invalid="said('profile') ? true : undefined"
          :aria-describedby="said('profile') ? `${wrongId}-profile ${hintId1}` : hintId1"
          @change="wrong = null"
        >
          <option value="">
            Choose your book
          </option>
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
      <p
        v-if="said('profile')"
        :id="`${wrongId}-profile`"
        class="field-problem"
        role="alert"
      >
        {{ said("profile") }}
      </p>
      <label class="field">
        Book file
        <FileField
          name="file"
          accept="application/pdf,.pdf"
          :disabled="!!sending"
          :chosen="file ? `${file.name}, ${size(file.size)}` : ''"
          :aria-invalid="said('file') ? true : undefined"
          :aria-describedby="said('file') ? `${wrongId}-file ${hintId2}` : hintId2"
          @change="choose"
        />
        <span
          :id="hintId2"
          class="hint"
          aria-hidden="true"
        >A PDF of at most 150 MB. The book stays on this server. Adventure and character sheet files are deleted once they have been read. Adventures are added inside a campaign.</span>
      </label>
      <p
        v-if="said('file')"
        :id="`${wrongId}-file`"
        class="field-problem"
        role="alert"
      >
        {{ said("file") }}
      </p>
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
        <p
          v-if="stalled"
          class="field-problem"
          role="alert"
        >
          {{ STALLED }}
        </p>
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
      @read="importsRead = true"
    />
    <BookProfiles
      v-if="profiles && !sending"
      :profiles="profiles"
      @added="loadProfiles"
      @removed="loadProfiles()"
    />
  </AdminScreen>
</template>

