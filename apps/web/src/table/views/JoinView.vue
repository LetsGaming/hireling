<script setup lang="ts">
import { nextTick, ref, useId, useTemplateRef, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import AppScreen from "../../components/AppScreen.vue";
import ScreenDock from "../../components/ScreenDock.vue";
import ProblemNote from "../../admin/ProblemNote.vue";
import { reasonOf, words } from "../api";
import { joinCampaign } from "../campaigns";
import { device } from "../device";
import PlayerName from "../PlayerName.vue";

const route = useRoute();
const router = useRouter();
const code = ref(typeof route.query["code"] === "string" ? route.query["code"].toUpperCase() : "");
const name = ref(device.playerName);
const problem = ref("");
const busy = ref(false);
/** What is wrong with one field, said beside it. */
const wrong = ref<{ field: "code" | "player"; text: string } | null>(null);
const wrongId = useId();
const form = useTemplateRef<HTMLElement>("form");
const problemOf = (field: "code" | "player") => (wrong.value?.field === field ? wrong.value.text : undefined);
watch([code, name], () => (wrong.value = null));

async function refuse(field: "code" | "player", text: string) {
  wrong.value = { field, text };
  await nextTick();
  form.value?.querySelector<HTMLElement>(`[name="${field}"]`)?.focus({ preventScroll: true });
}

async function join() {
  if (busy.value) return;
  problem.value = "";
  if (!code.value.trim()) return refuse("code", "Enter the room code.");
  if (!name.value.trim()) return refuse("player", "Enter your name.");
  busy.value = true;
  try {
    await joinCampaign(code.value.trim());
    device.playerName = name.value.trim();
    await router.push("/claim");
  } catch (error) {
    if (reasonOf(error) === "not-found") void refuse("code", "No table has this code. Check the letters with whoever gave it to you.");
    else problem.value = words(error);
    busy.value = false;
  }
}
</script>

<template>
  <AppScreen
    title="Join a table"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        to="/"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">Back to the start page</span>
      </RouterLink>
    </template>

    <form
      id="join-form"
      ref="form"
      class="form join"
      novalidate
      @submit.prevent="join"
    >
      <p>Ask whoever started the campaign for the room code.</p>
      <label class="field">
        Room code
        <input
          v-model="code"
          name="code"
          maxlength="20"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          :aria-invalid="problemOf('code') ? true : undefined"
          :aria-describedby="problemOf('code') ? wrongId : undefined"
        >
      </label>
      <p
        v-if="problemOf('code')"
        :id="wrongId"
        class="field-problem"
        role="alert"
      >
        {{ problemOf("code") }}
      </p>
      <PlayerName
        v-model="name"
        :problem="problemOf('player')"
      />
      <ProblemNote v-if="problem">
        <p>{{ problem }}</p>
      </ProblemNote>
      <p class="sub">
        Have an invite code instead? It starts a new campaign.
      </p>
      <RouterLink
        class="link"
        to="/campaigns/new"
      >
        Start a campaign
      </RouterLink>
    </form>

    <template #dock>
      <ScreenDock>
        <button
          type="submit"
          form="join-form"
          class="btn primary"
          :disabled="busy"
        >
          Join
        </button>
      </ScreenDock>
    </template>
  </AppScreen>
</template>

<style>
.join {
  padding-block: var(--space-4);
}
</style>
