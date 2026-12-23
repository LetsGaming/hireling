<script setup lang="ts">
import { computed, ref, useId } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../components/AppIcon.vue";
import { jumpTo } from "./focus";
import { LAPTOP, useMedia } from "./media";
import { useSession } from "./session";

/** What the scene is now and the way to change it. With `lead`, starting the first scene is the one filled button. */
const { lead = false } = defineProps<{ lead?: boolean }>();
/** A laptop has the room for where the scene comes from, the start of its notes and its places. */
const laptop = useMedia(LAPTOP);
const store = useSession();
const scenes = computed(() => store.view?.scenes ?? []);
const current = computed(() => scenes.value.find((s) => s.current));
/** The scene whose notes are open: closed at first, long ones would push the enemies off the screen. */
const open = ref("");
const panel = useId();
/** The ways to change the scene and its reading wait behind one button, which keeps the enemies in sight. */
const menu = ref(false);
const actions = useId();
/** Where the scene comes from, said above its name where there is room. */
const kind = computed(() => (current.value?.source ? "Scene from the adventure" : "Scene"));
/** The places of the scene with who stands in each, at a glance. Moving someone is done in the places panel. */
const places = computed(() =>
  (store.view?.zones ?? []).map((zone) => ({
    id: zone.id,
    name: zone.name,
    who: zone.characters.map((id) => store.view?.characters.find((c) => c.id === id)?.name ?? "").filter(Boolean),
  })),
);
/** What was added before the first scene belongs to none yet. */
const unplaced = computed(() => (scenes.value.length ? 0 : (store.view?.npcs.length ?? 0)));
</script>

<template>
  <div class="scene-card">
    <!-- Beside the name, so that a scene with notes is no taller. -->
    <div class="scene-title">
      <div class="scene-names">
        <p
          v-if="current && laptop"
          class="sub scene-kind"
        >
          {{ kind }}
        </p>
        <h2 id="scene">
          <template v-if="current">
            <span :class="{ sr: laptop }">Scene: </span>{{ current.name }}
          </template>
          <template v-else>
            No active scene
          </template>
        </h2>
      </div>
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
    <!-- A laptop has the room for the start of the notes: all of them open from the scene's menu. -->
    <p
      v-if="laptop && current?.notes && open !== current.id"
      class="scene-preview"
    >
      {{ current.notes }}
    </p>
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
    <div
      v-if="laptop && current && places.length"
      class="scene-places"
    >
      <span class="sub">Places</span>
      <ul>
        <li
          v-for="place in places"
          :key="place.id"
        >
          <b>{{ place.name }}</b>
          <span :class="{ sub: !place.who.length }">{{ place.who.length ? place.who.join(", ") : "nobody" }}</span>
        </li>
      </ul>
      <a
        class="link"
        href="#zones"
        @click.prevent="jumpTo('zones')"
      >Move characters</a>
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
.scene-names {
  flex: 1 1 8rem;
  min-width: 0;
}
@media (min-width: 68em) and (min-height: 40em) {
  .scene-names h2 {
    font-size: 1.625rem;
    line-height: 1.875rem;
  }
  .scene-preview {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 1;
    line-clamp: 1;
    overflow: hidden;
    max-width: 70ch;
  }
  .scene-places {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding-top: var(--space-2);
    border-top: 1px solid var(--rule);
  }
  .scene-places ul {
    display: contents;
  }
  .scene-places li {
    display: inline-flex;
    align-items: baseline;
    gap: var(--space-2);
    max-width: 22rem;
    padding: 2px var(--space-3);
    overflow: hidden;
    border: 1px solid var(--rule);
    border-radius: var(--radius-control);
  }
  .scene-places li > * {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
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
