<script setup lang="ts">
import { type RouteLocationRaw, RouterLink, useRouter } from "vue-router";
import AppIcon from "../components/AppIcon.vue";
import AppScreen from "../components/AppScreen.vue";
import { adminApi } from "./api";
import { mayGiveUp } from "./sending";

const {
  title,
  subtitle = undefined,
  wide = false,
  signOut = false,
  beforeSignOut = undefined,
  back = { to: "/admin", label: "Back to the checklist" },
} = defineProps<{
  title: string;
  /** Null where the link to the start page is the way back. */
  back?: { to: RouteLocationRaw; label: string } | null;
  /** Answers false to keep the reader on the page. */
  beforeSignOut?: () => boolean | Promise<boolean>;
  subtitle?: string | undefined;
  wide?: boolean;
  signOut?: boolean;
}>();
const router = useRouter();

async function leave() {
  if (!mayGiveUp() || (beforeSignOut && !(await beforeSignOut()))) return;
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
      v-if="back"
      #back
    >
      <RouterLink
        class="iconlink"
        :to="back.to"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">{{ back.label }}</span>
      </RouterLink>
    </template>
    <template #status>
      <span class="admin-tools">
        <RouterLink
          class="link"
          to="/"
        >
          Start page
        </RouterLink>
        <button
          v-if="signOut"
          type="button"
          class="link"
          @click="leave"
        >
          Sign out
        </button>
      </span>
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
.admin-tools {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  margin-left: auto;
}
/* In em, so that enlarged text also gives the title the whole row. */
@media (max-width: 30em) {
  .admin-tools {
    flex-basis: 100%;
  }
}
.admin {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  padding: var(--space-4) 0 var(--space-6);
  overflow-wrap: anywhere;
}
</style>
