<script setup lang="ts">
import { ref } from "vue";
import { type RouteLocationRaw, RouterLink, useRouter } from "vue-router";
import ProblemNote from "./ProblemNote.vue";
import AppIcon from "../components/AppIcon.vue";
import AppScreen from "../components/AppScreen.vue";
import { adminApi } from "./api";
import { mayGiveUp, stayed } from "./sending";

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
const failed = ref(false);

async function leave() {
  if (!mayGiveUp()) return;
  if (beforeSignOut && !(await beforeSignOut())) return stayed();
  failed.value = false;
  try {
    await adminApi.signOut();
  } catch {
    failed.value = true;
    return stayed();
  }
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
      <ProblemNote v-if="failed">
        <p>Signing out did not work, so you are still signed in. Try again.</p>
      </ProblemNote>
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
.admin .link.harm {
  color: var(--harm);
}
.admin {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  padding: var(--space-4) 0 var(--space-6);
  overflow-wrap: anywhere;
}
</style>
