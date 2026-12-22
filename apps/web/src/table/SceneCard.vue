<script setup lang="ts">
import { computed, ref, useId } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../components/AppIcon.vue";
import { useSession } from "./session";

/** What the scene is now and the way to change it. With `lead`, starting the first scene is the one filled button. */
const { lead = false } = defineProps<{ lead?: boolean }>();
const store = useSession();
const scenes = computed(() => store.view?.scenes ?? []);
const current = computed(() => scenes.value.find((s) => s.current));
/** The scene whose notes are open: closed at first, long ones would push the enemies off the screen. */
const open = ref("");
const panel = useId();
/** The ways to change the scene and its reading wait behind one button, which keeps the enemies in sight. */
const menu = ref(false);
const actions = useId();
/** What was added before the first scene belongs to none yet. */
const unplaced = computed(() => (scenes.value.length ? 0 : (store.view?.npcs.length ?? 0)));
</script>

<template>
  <div class="scene-card">
    <!-- Beside the name, so that a scene with notes is no taller. -->
    <div class="scene-title">
      <h2 id="scene">
        {{ current ? `Scene: ${current.name}` : "No active scene" }}
      </h2>
      <button
        v-if="current"
        type="button"
        class="btn line scene-menu"
        :aria-expanded="menu"
        :aria-controls="menu ? actions : undefined"
        @click="menu = !menu"
      >
        Scene<AppIcon
          name="go"
          :size="14"
        />
      </button>
    </div>
    <p
      v-if="current?.notes && open === current.id"
      :id="panel"
      class="scene-notes"
    >
      {{ current.notes }}
    </p>
    <p
      v-if="!current"
      class="sub"
    >
      A scene is the place or moment you play now.
      {{ store.view?.hasGm ? "It keeps its own enemies. " : "" }}Change the scene and this one is kept as it is.
    </p>
    <p
      v-if="unplaced"
      class="sub"
    >
      {{ unplaced }} {{ unplaced === 1 ? "entry" : "entries" }} here now {{ unplaced === 1 ? "belongs" : "belong" }} to
      no scene. The first scene you start takes {{ unplaced === 1 ? "it" : "them" }} in.
    </p>
    <div
      v-if="!current || menu"
      :id="actions"
      class="scene-actions"
    >
      <button
        v-if="current?.notes"
        type="button"
        class="link"
        :aria-pressed="open === current.id"
        :aria-expanded="open === current.id"
        :aria-controls="open === current.id ? panel : undefined"
        @click="open = open === current.id ? '' : current.id"
      >
        <!-- An adventure's scene starts with the book's text as its notes. -->
        {{ store.view?.hasGm === false || current.source ? "Scene notes" : "Your notes" }}
      </button>
      <RouterLink
        v-if="scenes.length"
        class="link"
        to="/scenes"
      >
        Change scene
      </RouterLink>
      <RouterLink
        :class="current ? 'link' : ['btn', lead ? 'primary' : 'line']"
        to="/scenes/new"
      >
        New scene
      </RouterLink>
      <slot />
    </div>
  </div>
</template>

<style>
.scene-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  overflow-wrap: break-word;
}
.scene-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
/* With enlarged text the name has no room beside the button, which then goes below it. */
.scene-title h2 {
  flex: 1 1 8rem;
  min-width: 0;
}
.scene-menu {
  flex: none;
  min-height: 3rem;
  padding-inline: var(--space-3);
}
.scene-menu[aria-expanded="true"] .icon {
  transform: rotate(90deg);
}
.scene-actions .link[aria-expanded="true"] {
  font-weight: 700;
}
.scene-notes {
  padding: var(--space-2) var(--space-3);
  border-left: 3px solid var(--gm, var(--rule-strong));
  white-space: pre-line;
}
.scene-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-3);
}
</style>
