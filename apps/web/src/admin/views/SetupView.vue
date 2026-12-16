<script setup lang="ts">
import { onMounted, ref, useId } from "vue";
import { RouterLink, useRouter } from "vue-router";
import AdminScreen from "../AdminScreen.vue";
import ProblemNote from "../ProblemNote.vue";
import { adminApi, ApiError } from "../api";
import { lost } from "../kept";
import { focusOn } from "../focus";

const hintId1 = useId();
const hintId2 = useId();

const MIN_PASSWORD = 10;
const router = useRouter();
const code = ref("");
const password = ref("");
const repeat = ref("");
const problem = ref("");
const refused = ref(false);
const busy = ref(false);
const hasAdmin = ref(false);
onMounted(async () => {
  hasAdmin.value = await adminApi.state().then(
    (state) => state.hasAdmin,
    () => false,
  );
});

function invalid(): string {
  if (!code.value.trim()) return "Enter the setup code.";
  if (password.value.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  return password.value === repeat.value ? "" : "The two passwords do not match.";
}

async function submit() {
  refused.value = false;
  problem.value = invalid();
  if (problem.value) return focusOn(".problem");
  busy.value = true;
  try {
    await adminApi.setup(code.value.trim(), password.value);
    problem.value = await lost();
    if (problem.value) return;
    await router.push({ name: "admin" });
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 0;
    refused.value = status === 403;
    problem.value = status === 429 ? "Too many attempts. Wait a minute, then try again." : (error as Error).message;
    await focusOn(".problem");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AdminScreen
    title="Set up this server"
    :back="null"
    subtitle="Create the one admin password."
  >
    <form
      class="form"
      novalidate
      @submit.prevent="submit"
    >
      <label class="field">
        Setup code
        <input
          v-model="code"
          name="code"
          maxlength="40"
          autocomplete="one-time-code"
          autocapitalize="characters"
          spellcheck="false"
          :aria-describedby="hintId1"
        >
        <span
          :id="hintId1"
          class="hint"
          aria-hidden="true"
        >The server wrote it to its log when it started, after "One-time setup code". To read the
          log, run <code>docker compose logs api</code> on the server.</span>
      </label>
      <label class="field">
        Admin password
        <input
          v-model="password"
          type="password"
          name="password"
          maxlength="200"
          autocomplete="new-password"
          :aria-describedby="hintId2"
        >
        <span
          :id="hintId2"
          class="hint"
          aria-hidden="true"
        >At least {{ MIN_PASSWORD }} characters.</span>
      </label>
      <label class="field">
        Admin password again
        <input
          v-model="repeat"
          type="password"
          name="repeat"
          maxlength="200"
          autocomplete="new-password"
        >
      </label>
      <ProblemNote v-if="problem">
        <p>{{ problem }}</p>
        <RouterLink
          v-if="refused && hasAdmin"
          class="link"
          :to="{ name: 'sign-in' }"
        >
          Sign in instead
        </RouterLink>
      </ProblemNote>
      <button
        type="submit"
        class="btn primary"
        :disabled="busy"
      >
        Create the admin
      </button>
    </form>
  </AdminScreen>
</template>
