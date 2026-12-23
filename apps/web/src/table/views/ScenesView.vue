<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from "vue";
import { RouterLink, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import { focusNextScreen } from "../focus";
import { homeOf, mayRun } from "../running";
import TableScreen from "../TableScreen.vue";
import ZonesPanel from "../ZonesPanel.vue";
import { useSession } from "../session";

const store = useSession();
const router = useRouter();
const gm = computed(() => store.view?.me.kind === "gm");
const may = computed(() => Boolean(store.view && mayRun(store.view)));
const back = computed(() => (gm.value ? homeOf(store.view) : "/party"));
const scenes = computed(() => store.view?.scenes ?? []);
const here = computed(() => store.view?.npcs.length ?? 0);

function open(scene: { id: string; name: string }) {
  const done = `Scene: ${scene.name}`;
  if (!store.send({ type: "scene.open", scene: scene.id }, { done, short: done })) return;
  focusNextScreen(router);
  void router.push(back.value);
}

const changing = ref("");
const removing = ref("");
const name = ref("");
const notes = ref("");
const list = useTemplateRef<HTMLElement>("list");

function change(scene: { id: string; name: string; notes?: string }) {
  changing.value = changing.value === scene.id ? "" : scene.id;
  removing.value = "";
  name.value = scene.name;
  notes.value = scene.notes ?? "";
}

function rename(scene: { id: string; name: string; notes?: string }) {
  const next = name.value.trim();
  const text = notes.value.trim();
  const same = next === scene.name;
  const notesSame = text === (scene.notes ?? "");
  if (!next || (same && notesSame)) return;
  const done = same ? `Notes of ${next} changed` : `Scene renamed to ${next}`;
  const command = { type: "scene.rename" as const, scene: scene.id, name: next, ...(notesSame ? {} : { notes: text }) };
  if (store.send(command, { done, short: done })) changing.value = "";
}

/** The buttons swap places, so the focus is put on the harmless one. */
async function ask(id: string) {
  removing.value = id;
  await nextTick();
  list.value?.querySelector<HTMLElement>("[data-keep]")?.focus();
}

function remove(scene: { id: string; name: string }) {
  const done = `${scene.name} removed`;
  if (!store.send({ type: "scene.remove", scene: scene.id }, { done, short: done })) return;
  removing.value = "";
  changing.value = "";
}
</script>

<template>
  <TableScreen
    panel
    title="Scenes"
    subtitle="One is running at a time"
    :anchor-bottom="false"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        :to="back"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">Back</span>
      </RouterLink>
    </template>

    <p
      v-if="!may"
      class="table-notice"
    >
      Only the GM manages scenes.
    </p>
    <template v-else>
      <p class="table-notice">
        A scene is a place or moment: a fight, a conversation, a room.{{ store.view?.hasGm ? " It keeps its own enemies." : "" }}
      </p>
      <p
        v-if="!store.online"
        class="sub"
      >
        Changing scenes needs a connection.
      </p>
      <p
        v-if="!scenes.length"
        class="sub"
      >
        No scene yet.
      </p>
      <ul
        ref="list"
        class="scene-list"
      >
        <li
          v-for="scene in scenes"
          :key="scene.id"
        >
          <div class="scene-row">
            <span class="scene-name">
              <b>{{ scene.name }}</b>
              <span
                v-if="scene.current"
                class="tag tone-ink"
              ><AppIcon
                name="ok"
                :size="16"
              />Running{{ gm && here ? `, ${here} in it` : "" }}</span>
            </span>
            <button
              v-if="!scene.current"
              type="button"
              class="btn line"
              :disabled="!store.online"
              :aria-label="`Use this scene: ${scene.name}`"
              @click="open(scene)"
            >
              Use this scene
            </button>
            <button
              type="button"
              class="link"
              :aria-expanded="changing === scene.id"
              @click="change(scene)"
            >
              Edit<span class="sr">{{ ` ${scene.name}` }}</span>
            </button>
          </div>
          <div
            v-if="changing === scene.id"
            class="scene-change"
          >
            <form
              class="scene-rename"
              @submit.prevent="rename(scene)"
            >
              <label class="field">
                Scene name
                <input
                  v-model="name"
                  name="scene-name"
                  maxlength="120"
                >
              </label>
              <label
                v-if="!scene.sealed"
                class="field"
              >
                Notes
                <textarea
                  v-model="notes"
                  name="scene-notes"
                  rows="3"
                  maxlength="2000"
                />
              </label>
              <button
                type="submit"
                class="btn line"
                :disabled="!store.online || !name.trim()"
              >
                Save
              </button>
            </form>
            <div
              v-if="removing === scene.id"
              class="confirm"
              role="group"
              :aria-label="`Remove ${scene.name}?`"
            >
              <p>Remove {{ scene.name }}? The enemies in it are removed too.</p>
              <button
                type="button"
                class="btn destructive"
                :disabled="!store.online"
                @click="remove(scene)"
              >
                Remove
              </button>
              <button
                type="button"
                class="btn line"
                data-keep
                @click="removing = ''"
              >
                Keep it
              </button>
            </div>
            <button
              v-else
              type="button"
              class="btn destructive"
              :disabled="!store.online"
              @click="ask(scene.id)"
            >
              Remove scene
            </button>
          </div>
        </li>
      </ul>
      <ZonesPanel v-if="!gm" />
    </template>

    <template
      v-if="may"
      #action
    >
      <RouterLink
        class="btn primary"
        to="/scenes/new"
      >
        New scene
      </RouterLink>
    </template>
  </TableScreen>
</template>

<style>
.scene-list > li {
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
  overflow-wrap: anywhere;
}
.scene-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  min-height: 3rem;
}
.scene-name {
  display: flex;
  flex: 1 1 10rem;
  flex-direction: column;
  min-width: 0;
}
.scene-change {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-3);
  padding-top: var(--space-2);
}
.scene-rename {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2);
  width: 100%;
}
.scene-rename .field {
  flex: 1 1 100%;
}
</style>
