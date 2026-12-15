<script setup lang="ts">
import { onUnmounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import AdminScreen from "../AdminScreen.vue";
import ProblemNote from "../ProblemNote.vue";
import { adminApi, ApiError } from "../api";
import { plural } from "../entries";
import { focusOn } from "../focus";
import { lost } from "../kept";
import { clock } from "../format";
import { safeNext } from "../next";

const route = useRoute();
const router = useRouter();
const password = ref("");
const problem = ref("");
const locked = ref(false);
const busy = ref(false);
/** Set while the server has said how long it refuses further attempts. */
const waiting = ref(false);
const ready = ref("");
let timer: ReturnType<typeof setTimeout> | undefined;

function duration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return [minutes && plural(minutes, "minute"), rest && plural(rest, "second")].filter(Boolean).join(" ");
}

async function reopen() {
  waiting.value = false;
  locked.value = false;
  problem.value = "";
  ready.value = "You can try again now.";
  await focusOn("input[name=password]");
}

function hold(seconds: number) {
  waiting.value = true;
  timer = setTimeout(reopen, seconds * 1000);
}

onUnmounted(() => clearTimeout(timer));

function words(error: unknown): string {
  if (!(error instanceof ApiError)) return "Sign-in failed.";
  if (error.status === 401) return "Wrong password. Each failure makes the next wait longer.";
  if (error.status !== 429) return error.message;
  if (!error.retryAfter) return "Too many attempts. Sign-in is locked. Wait a while, then try again.";
  const until = clock(new Date(Date.now() + error.retryAfter * 1000));
  return `Too many attempts. Sign-in is locked for ${duration(error.retryAfter)}, until ${until}. Then try again.`;
}

async function submit() {
  if (waiting.value) return;
  ready.value = "";
  locked.value = false;
  problem.value = password.value ? "" : "Enter the password.";
  if (problem.value) return;
  busy.value = true;
  try {
    await adminApi.signIn(password.value);
    problem.value = await lost();
    if (problem.value) return await focusOn(".problem");
    await router.push(safeNext(route.query["next"]) ?? { name: "admin" });
  } catch (error) {
    locked.value = error instanceof ApiError && error.status === 429;
    problem.value = words(error);
    if (error instanceof ApiError && error.status === 429 && error.retryAfter) hold(error.retryAfter);
    await focusOn(".problem");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AdminScreen
    title="Admin sign-in"
    :back="null"
  >
    <form
      class="form"
      novalidate
      @submit.prevent="submit"
    >
      <label class="field">
        Admin password
        <input
          v-model="password"
          type="password"
          name="password"
          maxlength="200"
          autocomplete="current-password"
        >
      </label>
      <ProblemNote v-if="problem">
        <p>
          <AppIcon
            v-if="locked"
            name="lock"
          /> {{ problem }}
        </p>
      </ProblemNote>
      <p role="status">
        {{ ready }}
      </p>
      <button
        type="submit"
        class="btn primary"
        :disabled="busy || waiting"
      >
        Sign in
      </button>
    </form>
    <p class="sub">
      Forgot the password? On the server, run <code>docker compose exec api node dist/reset-admin.js</code>. It
      removes the admin and prints a new setup code. Campaigns stay.
    </p>
  </AdminScreen>
</template>
