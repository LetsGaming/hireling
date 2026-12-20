<script setup lang="ts">
import { ref, useId } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import AdminScreen from "../AdminScreen.vue";
import ProblemNote from "../ProblemNote.vue";
import { adminApi, ApiError } from "../api";
import { useExplain } from "../explain";
import { focusOn } from "../focus";

const hintId = useId();
const wrongId = useId();

const MIN_PASSWORD = 10;
const explain = useExplain();
const current = ref("");
const password = ref("");
const repeat = ref("");
/** What is wrong, and the field it is wrong in; without one it is about the whole form. */
const wrong = ref<{ field?: "current" | "password" | "repeat"; text: string } | null>(null);
const busy = ref(false);
const changed = ref(false);

const said = (field: "current" | "password" | "repeat") => (wrong.value?.field === field ? wrong.value.text : undefined);

async function refuse(field: "current" | "password" | "repeat", text: string) {
  wrong.value = { field, text };
  await focusOn(`input[name=${field}]`);
}

async function submit() {
  wrong.value = null;
  changed.value = false;
  if (!current.value) return refuse("current", "Enter the current password.");
  if (password.value.length < MIN_PASSWORD) return refuse("password", `Use at least ${MIN_PASSWORD} characters.`);
  if (password.value === current.value) return refuse("password", "The new password is the same as the current one.");
  if (password.value !== repeat.value) return refuse("repeat", "The two passwords do not match.");
  busy.value = true;
  try {
    await adminApi.changePassword(current.value, password.value);
    current.value = password.value = repeat.value = "";
    changed.value = true;
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) return void refuse("current", error.message);
    const locked = error instanceof ApiError && error.status === 429;
    wrong.value = { text: locked ? "Too many attempts. Wait a minute, then try again." : explain(error) };
  } finally {
    busy.value = false;
  }
  await focusOn(changed.value ? ".notice" : ".problem");
}
</script>

<template>
  <AdminScreen
    title="Change the password"
    sign-out
  >
    <p
      class="notice"
      role="status"
      tabindex="-1"
    >
      <template v-if="changed">
        <AppIcon name="ok" /> The password is changed. Every other browser is signed out. Invite codes and GM handover codes not used yet
        no longer work.
      </template>
    </p>
    <form
      class="form"
      novalidate
      @submit.prevent="submit"
    >
      <label class="field">
        Current password
        <input
          v-model="current"
          type="password"
          name="current"
          maxlength="200"
          autocomplete="current-password"
          :aria-invalid="said('current') ? true : undefined"
          :aria-describedby="said('current') ? `${wrongId}-current` : undefined"
        >
      </label>
      <p
        v-if="said('current')"
        :id="`${wrongId}-current`"
        class="field-problem"
        role="alert"
      >
        {{ said("current") }}
      </p>
      <label class="field">
        New password
        <input
          v-model="password"
          type="password"
          name="password"
          maxlength="200"
          autocomplete="new-password"
          :aria-invalid="said('password') ? true : undefined"
          :aria-describedby="said('password') ? `${wrongId}-password ${hintId}` : hintId"
        >
        <span
          :id="hintId"
          class="hint"
          aria-hidden="true"
        >At least {{ MIN_PASSWORD }} characters.</span>
      </label>
      <p
        v-if="said('password')"
        :id="`${wrongId}-password`"
        class="field-problem"
        role="alert"
      >
        {{ said("password") }}
      </p>
      <label class="field">
        New password again
        <input
          v-model="repeat"
          type="password"
          name="repeat"
          maxlength="200"
          autocomplete="new-password"
          :aria-invalid="said('repeat') ? true : undefined"
          :aria-describedby="said('repeat') ? `${wrongId}-repeat` : undefined"
        >
      </label>
      <p
        v-if="said('repeat')"
        :id="`${wrongId}-repeat`"
        class="field-problem"
        role="alert"
      >
        {{ said("repeat") }}
      </p>
      <ProblemNote v-if="wrong && !wrong.field">
        <p>{{ wrong.text }}</p>
      </ProblemNote>
      <p class="sub">
        Changing it signs out every other browser. Players and campaigns are not affected.
      </p>
      <button
        type="submit"
        class="btn primary"
        :disabled="busy"
      >
        Change the password
      </button>
    </form>
    <RouterLink
      class="link"
      to="/admin"
    >
      Back to the checklist
    </RouterLink>
  </AdminScreen>
</template>
