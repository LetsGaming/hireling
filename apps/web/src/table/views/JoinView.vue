<script setup lang="ts">
import { nextTick, onMounted, ref, useId, useTemplateRef, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import AppScreen from "../../components/AppScreen.vue";
import ScreenDock from "../../components/ScreenDock.vue";
import ProblemNote from "../../admin/ProblemNote.vue";
import { reasonOf, tableApi, words } from "../api";
import { device } from "../device";
import { resetSession } from "../session";

const route = useRoute();
const router = useRouter();
const code = ref(typeof route.query["code"] === "string" ? route.query["code"].toUpperCase() : "");
const name = ref(device.playerName);
const problem = ref("");
const busy = ref(false);
/** The seat this phone holds. Joining another table gives it up. */
const seat = ref<string | null>(null);
const heldSeat = () =>
  tableApi.lobby().then(
    (lobby) => lobby.mine,
    () => null,
  );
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

onMounted(async () => {
  seat.value = await heldSeat();
});

async function join() {
  problem.value = "";
  if (!code.value.trim()) return refuse("code", "Enter the room code.");
  if (!name.value.trim()) return refuse("player", "Enter your name.");
  busy.value = true;
  try {
    await tableApi.join(code.value.trim());
    // The same table again: the server keeps the seat, so this phone keeps what it has not sent yet.
    if (!seat.value || (await heldSeat()) !== seat.value) resetSession();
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
    subtitle="Ask whoever started the campaign for the room code."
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

    <div
      v-if="seat"
      class="seated"
    >
      <p>This phone already holds a seat or a character at another table. Joining another table gives it up.</p>
      <RouterLink
        class="btn line"
        to="/play"
      >
        Open your sheet
      </RouterLink>
    </div>
    <form
      id="join-form"
      ref="form"
      class="form join"
      novalidate
      @submit.prevent="join"
    >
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
      <label class="field">
        Your name
        <input
          v-model="name"
          name="player"
          maxlength="60"
          autocomplete="nickname"
          :aria-invalid="problemOf('player') ? true : undefined"
          :aria-describedby="problemOf('player') ? `${wrongId}-name` : undefined"
        >
      </label>
      <p
        v-if="problemOf('player')"
        :id="`${wrongId}-name`"
        class="field-problem"
        role="alert"
      >
        {{ problemOf("player") }}
      </p>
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
.join,
.seated {
  padding-block: var(--space-4);
}
.seated {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
</style>
