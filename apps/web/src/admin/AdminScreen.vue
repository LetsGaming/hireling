<script setup lang="ts">
import { useRouter } from "vue-router";
import AppScreen from "../components/AppScreen.vue";
import { adminApi } from "./api";

const { title, subtitle = undefined, wide = false, signOut = false, beforeSignOut = undefined } = defineProps<{
  title: string;
  /** Answers false to keep the reader on the page. */
  beforeSignOut?: () => boolean | Promise<boolean>;
  subtitle?: string;
  wide?: boolean;
  signOut?: boolean;
}>();
const router = useRouter();

async function leave() {
  if (beforeSignOut && !(await beforeSignOut())) return;
  // A failed request leaves the session in place, and the gate then keeps the reader signed in.
  await adminApi.signOut().catch(() => undefined);
  await router.push({ name: "sign-in" });
}
</script>

<template>
  <AppScreen
    :title="title"
    :subtitle="subtitle"
    :anchor-bottom="false"
    :wide="wide"
  >
    <template
      v-if="signOut"
      #status
    >
      <button
        type="button"
        class="link"
        @click="leave"
      >
        Sign out
      </button>
    </template>
    <div class="admin">
      <slot />
    </div>
  </AppScreen>
</template>

<style>
/* The lantern glow belongs to a phone screen; around a narrow column it shows as a box. */
@media (min-width: 30.0625em) {
  .screen:has(.admin) {
    background: none;
  }
}
.admin {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  padding: var(--space-4) 0 var(--space-6);
  overflow-wrap: anywhere;
}
.form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
  font-weight: 500;
}
.hint {
  color: var(--soot);
  font-weight: 400;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
}
</style>
