<script setup lang="ts">
import { computed, ref } from "vue";
import { useSession } from "./session";

/** Rooms or encounters. Only who was added in the current one is at the table. */
const store = useSession();
const name = ref("");
const scenes = computed(() => store.view?.scenes ?? []);
/** What was added before the first scene belongs to none, and no scene can be opened to find it. */
const unplaced = computed(() => (scenes.value.length ? 0 : (store.view?.npcs.length ?? 0)));

function add() {
  const value = name.value.trim();
  if (!value) return;
  const done = `Scene: ${value}`;
  if (store.send({ type: "scene.add", name: value }, { done, short: done })) name.value = "";
}

function open(scene: { id: string; name: string }) {
  const done = `Scene: ${scene.name}`;
  store.send({ type: "scene.open", scene: scene.id }, { done, short: done });
}
</script>

<template>
  <div class="scenes">
    <ul v-if="scenes.length">
      <li
        v-for="scene in scenes"
        :key="scene.id"
      >
        <button
          type="button"
          class="chip"
          :aria-pressed="scene.current"
          :disabled="!store.online"
          @click="scene.current || open(scene)"
        >
          {{ scene.name }}
        </button>
      </li>
    </ul>
    <form @submit.prevent="add">
      <label class="field">
        New scene
        <input
          v-model="name"
          maxlength="120"
        >
      </label>
      <button
        type="submit"
        class="btn line"
        :disabled="!store.online || !name.trim()"
      >
        Start it
      </button>
    </form>
    <p
      v-if="unplaced"
      class="sub"
    >
      {{ unplaced }} {{ unplaced === 1 ? "entry" : "entries" }} here now {{ unplaced === 1 ? "belongs" : "belong" }} to
      no scene. The first scene starts empty, and {{ unplaced === 1 ? "it does" : "they do" }} not come back.
    </p>
  </div>
</template>

<style>
.scenes {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  overflow-wrap: anywhere;
}
.scenes ul {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.scenes .chip[aria-pressed="true"] {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--paper);
  font-weight: 700;
}
.scenes form {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2);
}
.scenes .field {
  flex: 1 1 10rem;
}
@media (forced-colors: active) {
  .scenes .chip[aria-pressed="true"] {
    forced-color-adjust: none;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
}
</style>
