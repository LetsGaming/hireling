<script setup lang="ts">
import type { MAX_ZONES, ZoneView } from "@hireling/shared";
import { computed, ref, useId, useTemplateRef, watch } from "vue";
import AppIcon from "../components/AppIcon.vue";
import { useSession } from "./session";
import ZoneChoice from "./ZoneChoice.vue";

/** The current scene's zones, for those who keep scenes. */
const store = useSession();
// The type keeps this equal to the server's bound without bundling the shared package.
const MOST: typeof MAX_ZONES = 12;

const scene = computed(() => store.view?.scenes.find((s) => s.current)?.id);
const zones = computed(() => store.view?.zones ?? []);
const characters = computed(() => store.view?.characters ?? []);
const editing = ref("");
const panel = useId();
const name = ref("");
const heading = useTemplateRef<HTMLElement>("heading");

const neighbours = (zone: ZoneView) =>
  zones.value
    .filter((other) => zone.next?.includes(other.id))
    .map((other) => other.name)
    .join(", ");

const taken = ref(false);
watch(name, () => (taken.value = false));
function add() {
  const value = name.value.trim();
  if (!value || !scene.value) return;
  taken.value = zones.value.some((zone) => zone.name.toLowerCase() === value.toLowerCase());
  if (taken.value) return;
  const done = `Zone added: ${value}`;
  if (store.send({ type: "zone.add", scene: scene.value, name: value }, { done, short: done })) name.value = "";
}

function link(zone: ZoneView, other: ZoneView, next: boolean) {
  if (!scene.value) return;
  const done = `${zone.name} and ${other.name} are ${next ? "" : "not "}next to each other`;
  store.send({ type: "zone.link", scene: scene.value, zone: zone.id, other: other.id, next }, { done, short: done });
}

const reworded = ref("");
const asking = ref("");

function edit(zone: ZoneView) {
  editing.value = editing.value === zone.id ? "" : zone.id;
  reworded.value = zone.name;
  asking.value = "";
}

// Another phone may rename the zone or empty it while it is open here.
watch(
  () => zones.value.find((zone) => zone.id === editing.value)?.name,
  (name) => (reworded.value = name ?? ""),
);
watch(
  () => zones.value.find((zone) => zone.id === asking.value)?.characters.length,
  (count) => {
    if (!count) asking.value = "";
  },
);

function rename(zone: ZoneView) {
  const value = reworded.value.trim();
  if (!value || value === zone.name || !scene.value) return;
  const done = `Zone renamed: ${value}`;
  store.send({ type: "zone.rename", scene: scene.value, zone: zone.id, name: value }, { done, short: done });
}

/** A zone nobody stands in goes at once, and the strip's Undo brings it back whole. */
function remove(zone: ZoneView) {
  if (!scene.value) return;
  if (zone.characters.length && asking.value !== zone.id) {
    asking.value = zone.id;
    return;
  }
  const done = `Zone removed: ${zone.name}`;
  if (!store.send({ type: "zone.remove", scene: scene.value, zone: zone.id }, { done, short: done })) return;
  editing.value = "";
  heading.value?.focus();
}
</script>

<template>
  <div
    v-if="scene"
    class="zones"
  >
    <h3
      id="zones"
      ref="heading"
      tabindex="-1"
    >
      Zones
    </h3>
    <p class="sub">
      {{ store.view?.hasGm ? "Players" : "Everyone at the table" }} can see the zone names of this scene and who is where.
    </p>
    <p
      v-if="!zones.length"
      class="sub"
    >
      None in this scene, so reminders ask about range. Add one to say who is near whom.
    </p>
    <ul v-else>
      <li
        v-for="zone in zones"
        :key="zone.id"
        class="zone"
      >
        <div class="zone-row">
          <span class="zone-name">
            <b>{{ zone.name }}</b>
            <span class="sub">{{ neighbours(zone) ? `Next to ${neighbours(zone)}` : "Next to no other zone" }}</span>
          </span>
          <button
            type="button"
            class="chip"
            :aria-expanded="editing === zone.id"
            :aria-controls="editing === zone.id ? panel : undefined"
            @click="edit(zone)"
          >
            Edit<span class="sr">{{ ` zone ${zone.name}` }}</span>
          </button>
        </div>
        <div
          v-if="editing === zone.id"
          :id="panel"
          class="zone-edit"
        >
          <form
            class="zone-add"
            @submit.prevent="rename(zone)"
          >
            <label class="field">
              Name
              <input
                v-model="reworded"
                name="zone-rename"
                maxlength="120"
              >
            </label>
            <button
              type="submit"
              class="btn line"
              :disabled="!store.online || !reworded.trim()"
            >
              Rename
            </button>
          </form>
          <fieldset
            v-if="zones.length > 1"
            :disabled="!store.online"
          >
            <legend>Next to {{ zone.name }}</legend>
            <label
              v-for="other in zones.filter((z) => z.id !== zone.id)"
              :key="other.id"
              class="check"
            >
              <input
                type="checkbox"
                class="tick"
                :checked="zone.next?.includes(other.id)"
                @change="link(zone, other, ($event.target as HTMLInputElement).checked)"
              >{{ other.name }}
            </label>
          </fieldset>
          <p
            v-if="asking === zone.id"
            role="alert"
          >
            {{ zone.characters.length }} {{ zone.characters.length === 1 ? "character stands" : "characters stand" }} in
            {{ zone.name }}. Removing it leaves them nowhere.
          </p>
          <button
            type="button"
            class="btn destructive"
            :disabled="!store.online"
            @click="remove(zone)"
          >
            <AppIcon
              name="no"
              :size="18"
            />{{ asking === zone.id ? "Remove it anyway" : "Remove zone" }}
          </button>
        </div>
      </li>
    </ul>
    <p
      v-if="zones.length >= MOST"
      class="sub"
    >
      {{ MOST }} zones is the most for one scene.
    </p>
    <form
      v-else
      class="zone-add"
      @submit.prevent="add"
    >
      <label class="field">
        New zone
        <input
          v-model="name"
          name="zone-name"
          maxlength="120"
        >
      </label>
      <button
        type="submit"
        class="btn line"
        :disabled="!store.online || !name.trim()"
      >
        <AppIcon
          name="plus"
          :size="18"
        />Add zone
      </button>
    </form>
    <p
      v-if="taken"
      class="field-problem"
      role="alert"
    >
      This scene has a zone of that name already.
    </p>
    <p
      v-if="!store.online"
      class="sub"
    >
      Changing zones needs a connection.
    </p>
    <template v-if="zones.length">
      <ZoneChoice
        v-for="character in characters"
        :key="character.id"
        :character="character.id"
        :legend="`Where is ${character.name}?`"
      />
    </template>
  </div>
</template>

<style>
.zones {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  overflow-wrap: anywhere;
}
.zone {
  padding: var(--space-1) 0;
  border-bottom: 1px solid var(--rule);
}
.zone-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.zone-name {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}
.zone-row .chip {
  flex: none;
  min-width: 3rem;
  min-height: 3rem;
  padding: 0 var(--space-3);
}
.zone-row .chip[aria-expanded="true"] {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--paper);
}
.zone-edit {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  padding-block: var(--space-2);
}
.zone-edit fieldset {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-4);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.zone-add {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2);
}
.zone-add .field {
  flex: 1 1 10rem;
}
</style>
