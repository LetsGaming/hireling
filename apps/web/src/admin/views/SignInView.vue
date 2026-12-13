<script setup lang="ts">
import { ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import AdminScreen from "../AdminScreen.vue";
import ProblemNote from "../ProblemNote.vue";
import { adminApi, ApiError } from "../api";
import { safeNext } from "../next";

const route = useRoute();
const router = useRouter();
const password = ref("");
const problem = ref("");
const locked = ref(false);
const busy = ref(false);

function words(error: unknown): string {
  if (!(error instanceof ApiError)) return "Sign-in failed.";
  if (error.status === 401) return "Wrong password. Each failure makes the next wait longer.";
  if (error.status !== 429) return error.message;
  const wait = error.retryAfter ? `${error.retryAfter} seconds` : "a while";
  return `Too many attempts. Sign-in is locked. Wait ${wait}, then try again.`;
}

async function submit() {
  locked.value = false;
  problem.value = password.value ? "" : "Enter the password.";
  if (problem.value) return;
  busy.value = true;
  try {
    await adminApi.signIn(password.value);
    await router.push(safeNext(route.query["next"]) ?? { name: "import" });
  } catch (error) {
    locked.value = error instanceof ApiError && error.status === 429;
    problem.value = words(error);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AdminScreen title="Admin sign-in">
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
      <button
        type="submit"
        class="btn primary"
        :disabled="busy"
      >
        Sign in
      </button>
    </form>
  </AdminScreen>
</template>
