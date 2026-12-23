<script setup lang="ts">
import { computed, useId } from "vue";
import { RouterLink, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import { useDraft } from "../build/drafts";
import { focusNextScreen } from "../focus";
import { mayRun } from "../running";
import TableScreen from "../TableScreen.vue";
import { useSession } from "../session";

const hintId = useId();

const store = useSession();
const router = useRouter();
const may = computed(() => Boolean(store.view && mayRun(store.view)));
const back = computed(() => (store.view?.me.kind === "gm" ? "/gm" : "/party"));
/** Kept while the screen is left, so that what was typed is still there on return. */
const name = useDraft("scene name");
const notes = useDraft("scene notes");

function add() {
  const value = name.value.trim();
  if (!value) return;
  const done = `Scene: ${value}`;
  const text = notes.value.trim();
  if (!store.send({ type: "scene.add", name: value, ...(text ? { notes: text } : {}) }, { done, short: done })) return;
  name.value = notes.value = "";
  focusNextScreen(router);
  void router.push(back.value);
}
</script>

<template>
  <TableScreen
    panel
    title="New scene"
    subtitle="Only the name is needed"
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
    <form
      v-else
      id="scene-new"
      class="form table-notice"
      @submit.prevent="add"
    >
      <label class="field">
        Scene name
        <input
          v-model="name"
          name="scene-name"
          maxlength="120"
        >
      </label>
      <label class="field">
        {{ store.view?.hasGm === false ? "Scene notes" : "Your notes" }}
        <span
          :id="hintId"
          class="hint"
          aria-hidden="true"
        >{{ store.view?.hasGm ? "Only the GM sees these." : "Everyone at the table sees these." }}</span>
        <textarea
          v-model="notes"
          name="scene-notes"
          rows="4"
          maxlength="2000"
          :aria-describedby="hintId"
        />
      </label>
      <p
        v-if="!name.trim()"
        class="sub"
      >
        Name the scene to use it.
      </p>
      <p class="sub">
        It becomes the running scene. The one before is kept as it is.
      </p>
      <p
        v-if="!store.online"
        class="sub"
      >
        Creating a scene needs a connection.
      </p>
    </form>

    <template
      v-if="may"
      #action
    >
      <button
        type="submit"
        form="scene-new"
        class="btn primary"
        :disabled="!store.online || !name.trim()"
      >
        Use this scene
      </button>
    </template>
  </TableScreen>
</template>
