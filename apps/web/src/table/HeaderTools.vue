<script setup lang="ts">
import { useCloseOnBack } from "../components/close-on-back";
import { computed, nextTick, onUnmounted, ref, useId, useTemplateRef, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import AppIcon from "../components/AppIcon.vue";
import { focusNextScreen } from "./focus";
import { search } from "./rules";
import { mayRun, sessionAction } from "./running";
import { useSession } from "./session";

/** Search and Menu, in the header of every screen of a seated phone. */
const router = useRouter();
const store = useSession();
const session = computed(() =>
  store.view && mayRun(store.view) ? sessionAction[store.view.session.status] : undefined,
);
const route = useRoute();
const open = ref(false);
const list = useId();
const root = useTemplateRef<HTMLElement>("root");
const trigger = useTemplateRef<HTMLButtonElement>("trigger");

function find() {
  const field = route.path === "/rules" ? document.getElementById("rule-search") : null;
  if (field instanceof HTMLInputElement) {
    field.focus();
    return field.select();
  }
  search.wanted = true;
  void router.push("/rules");
}

/** As high as the screen at which the navigation is tucked away. */
const short = () => typeof matchMedia === "function" && matchMedia("(max-height: 600px)").matches;
const places = computed(() => !open.value || !short() ? [] : [
  store.view?.me.kind === "gm" ? { to: "/gm", label: "Table" } : { to: "/play", label: "Sheet" },
  { to: "/rules", label: "Rules" },
  { to: "/party", label: "Party" },
  { to: "/journal", label: "Journal" },
]);

function close(refocus = false) {
  open.value = false;
  if (refocus) void nextTick(() => trigger.value?.focus());
}

const outside = (event: Event) => {
  if (!root.value?.contains(event.target as Node)) close();
};
useCloseOnBack(
  () => open.value,
  () => close(true),
);
watch(open, (shown) => {
  if (shown) document.addEventListener("pointerdown", outside);
  else document.removeEventListener("pointerdown", outside);
});
onUnmounted(() => document.removeEventListener("pointerdown", outside));
watch(
  () => route.fullPath,
  () => close(),
);

function choose() {
  focusNextScreen(router);
  close();
}

function left(event: FocusEvent) {
  const next = event.relatedTarget;
  if (next instanceof Node && !root.value?.contains(next)) close();
}
</script>

<template>
  <span class="head-tools">
    <button
      type="button"
      class="head-btn"
      @click="find"
    >
      <AppIcon
        name="search"
        :size="22"
      /><span>Search</span>
    </button>
    <span
      ref="root"
      class="head-menu"
      @keydown.esc="close(true)"
      @focusout="left"
    >
      <button
        ref="trigger"
        type="button"
        class="head-btn"
        :aria-expanded="open"
        :aria-controls="open ? list : undefined"
        @click="open = !open"
      >
        <AppIcon
          name="menu"
          :size="22"
        /><span>Menu</span>
      </button>
      <ul
        v-if="open"
        :id="list"
        class="menu-list"
      >
        <li class="menu-note">
          {{ store.view?.me.kind === "gm" ? "You are the GM" : "You are a player" }}
        </li>
        <!-- A short screen tucks the navigation below the edge: its places are here as well. -->
        <li
          v-for="place in places"
          :key="place.to"
        >
          <RouterLink
            :to="place.to"
            @click="choose"
          >
            {{ place.label }}
          </RouterLink>
        </li>
        <li v-if="session">
          <RouterLink
            to="/session"
            @click="choose"
          >
            <AppIcon
              name="clock"
              :size="20"
            />{{ session }}
          </RouterLink>
          <p
            v-if="store.view?.session.status === 'open'"
            class="menu-note"
          >
            Pauses or ends the session for everyone.
          </p>
        </li>
        <li>
          <RouterLink
            to="/settings"
            @click="choose"
          >
            <AppIcon
              name="settings"
              :size="20"
            />Settings
          </RouterLink>
        </li>
        <li>
          <RouterLink
            to="/help"
            @click="choose"
          >
            <AppIcon
              name="query"
              :size="20"
            />Help
          </RouterLink>
        </li>
        <li>
          <RouterLink
            to="/leave"
            @click="choose"
          >
            <AppIcon
              name="exit"
              :size="20"
            />Leave
          </RouterLink>
        </li>
        <li>
          <RouterLink
            to="/"
            @click="choose"
          >
            <AppIcon
              name="home"
              :size="20"
            />Start page
          </RouterLink>
        </li>
      </ul>
    </span>
  </span>
</template>

<style>
.head-tools {
  display: inline-flex;
  flex: none;
  gap: var(--space-2);
  margin-left: auto;
}
.head-menu {
  position: relative;
  display: inline-flex;
}
.head-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  min-width: clamp(var(--touch-min), 3.25rem, 52px);
  min-height: var(--touch-min);
  padding: 2px;
  background: var(--paper-raised);
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-control);
  line-height: 1.1;
}
/* Enlarged text must not make the header take the screen. */
.head-btn .icon {
  max-width: 24px;
  max-height: 24px;
}
.head-btn span {
  font-size: 1rem;
}
/* With enlarged text the labels would take the header: the icons stay, the names go to screen readers. */
@media (width < 20em) {
  .head-btn span {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
}
.menu-list {
  position: absolute;
  right: 0;
  top: calc(100% + 4px);
  z-index: 20;
  width: max-content;
  min-width: min(12rem, calc(100vw - 2rem));
  max-width: calc(100vw - 2rem);
  /* With every section listed, the menu is longer than a short screen. */
  max-height: calc(100dvh - 6rem);
  overflow-y: auto;
  background: var(--paper-raised);
  border: 2px solid var(--rule-strong);
  border-radius: var(--radius-control);
  box-shadow: var(--shadow-lift);
}
.menu-list li + li {
  border-top: 1px solid var(--rule);
}
.menu-list a {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: 3rem;
  padding: var(--space-2) var(--space-3);
  color: var(--ink);
  text-decoration: none;
}
.menu-note {
  padding: var(--space-2) var(--space-3);
  color: var(--soot);
}
.menu-list a:focus-visible {
  outline-offset: -5px;
}
</style>
