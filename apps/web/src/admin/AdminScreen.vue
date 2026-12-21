<script setup lang="ts">
import { onUnmounted, ref, useId, useTemplateRef, watch } from "vue";
import { type RouteLocationRaw, RouterLink, useRoute, useRouter } from "vue-router";
import ProblemNote from "./ProblemNote.vue";
import AppIcon from "../components/AppIcon.vue";
import AppScreen from "../components/AppScreen.vue";
import { useCloseOnBack } from "../components/close-on-back";
import { adminApi } from "./api";
import { mayGiveUp, stayed } from "./sending";

const {
  title,
  subtitle = undefined,
  wide = false,
  signOut = false,
  loaded = true,
  longTitle = false,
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
  /** The title is a name that arrives with the data: it has its own row from the start, long or short. */
  longTitle?: boolean;
  /** False while the screen waits for its data. */
  loaded?: boolean;
}>();
/** Above this the name needs the header's full width. */
const LONG_NAME = 24;
const router = useRouter();
const failed = ref(false);
/** The header's links, folded on a phone. */
const menu = ref(false);
const menuId = useId();
const route = useRoute();
watch(
  () => route.fullPath,
  () => (menu.value = false),
);
const tools = useTemplateRef<HTMLElement>("tools");
const outside = (event: Event) => {
  if (!tools.value?.contains(event.target as Node)) menu.value = false;
};
useCloseOnBack(
  () => menu.value,
  () => (menu.value = false),
);
watch(menu, (shown) => {
  if (shown) document.addEventListener("pointerdown", outside);
  else document.removeEventListener("pointerdown", outside);
});
onUnmounted(() => document.removeEventListener("pointerdown", outside));
const menuButton = useTemplateRef<HTMLButtonElement>("menuButton");
function fold() {
  if (!menu.value) return;
  menu.value = false;
  menuButton.value?.focus();
}
function left(event: FocusEvent) {
  const next = event.relatedTarget;
  if (next instanceof Node && !tools.value?.contains(next)) menu.value = false;
}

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
    :loaded="loaded"
    :long-title="longTitle || title.length > LONG_NAME"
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
      <span
        ref="tools"
        class="admin-tools"
        @keydown.esc="fold"
        @focusout="left"
      >
        <button
          v-if="signOut"
          ref="menuButton"
          type="button"
          class="head-btn admin-menu-button"
          :aria-expanded="menu"
          :aria-controls="menuId"
          @click="menu = !menu"
        >
          <AppIcon
            name="menu"
            :size="22"
          /><span>Menu</span>
        </button>
        <span
          :id="menuId"
          class="admin-links"
          :class="{ open: menu, folds: signOut }"
        >
          <RouterLink
            class="link"
            to="/"
          >
            Start page
          </RouterLink>
          <RouterLink
            v-if="signOut"
            class="link"
            :to="{ name: 'password' }"
          >
            Change password
          </RouterLink>
          <RouterLink
            v-if="signOut"
            class="link"
            :to="{ name: 'admin-help' }"
          >
            Help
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
      </span>
    </template>
    <template #wait>
      <p
        class="admin"
        role="status"
      >
        Loading.
      </p>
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
  position: relative;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  margin-left: auto;
}
.admin-links {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.admin-tools .admin-menu-button {
  display: none;
}
/* The narrow column of a laptop has no room for the links beside the title, so there they are in the menu as on a
   phone. A wide screen has the room. In em, so that enlarged text also gets the menu. */
@media (max-width: 30em) {
  .admin-tools .admin-menu-button {
    display: flex;
  }
  .admin-links.folds {
    display: none;
  }
  .admin-links.folds.open {
    display: flex;
  }
}
@media (min-width: 30.0625em) and (max-width: 63.99em) {
  .screen:not(.wide) .admin-tools .admin-menu-button {
    display: flex;
  }
  .screen:not(.wide) .admin-links.folds {
    display: none;
  }
  .screen:not(.wide) .admin-links.folds.open {
    display: flex;
  }
}
/* A laptop's narrow column has the links on their own line, so that neither they nor the title wrap. */
@media (min-width: 64em) {
  .screen:not(.wide) .admin-tools {
    flex-basis: 100%;
    order: 2;
    justify-content: flex-start;
  }
  .screen:not(.wide) .admin-links {
    justify-content: flex-start;
    column-gap: var(--space-4);
  }
}
/* The open menu lies over the page, as the table's does. */
@media (max-width: 63.99em) {
  .admin-links.folds.open {
    position: absolute;
    right: 0;
    top: calc(100% + 4px);
    z-index: 20;
    flex-direction: column;
    align-items: stretch;
    width: max-content;
    min-width: min(12rem, calc(100vw - 2rem));
    max-width: calc(100vw - 2rem);
    max-height: calc(100dvh - 6rem);
    overflow-y: auto;
    background: var(--paper-raised);
    border: 2px solid var(--rule-strong);
    border-radius: var(--radius-control);
    box-shadow: var(--shadow-lift);
  }
  .admin-links.folds.open .link {
    justify-content: flex-start;
    padding-inline: var(--space-3);
  }
  .admin-links.folds.open > * + * {
    border-top: 1px solid var(--rule);
  }
}
/* Where the select already has room for the whole name, it is not said twice. */
@media (min-width: 30.0625em) {
  .admin .chosen-full {
    display: none;
  }
}
.admin .link.harm {
  color: var(--harm);
}
/* A campaign's, a rulebook's or a file's name is read here and nowhere else: none is cut. */
.screen:has(.admin) .screen-titles .head-title,
.screen:has(.admin) .screen-titles .screen-subtitle {
  display: block;
  -webkit-line-clamp: none;
  line-clamp: none;
}
.admin {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  padding: var(--space-4) 0 var(--space-6);
  overflow-wrap: anywhere;
}
</style>
