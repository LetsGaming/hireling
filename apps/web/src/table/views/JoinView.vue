<script setup lang="ts">
import { onMounted, ref } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import AppScreen from "../../components/AppScreen.vue";
import ProblemNote from "../../admin/ProblemNote.vue";
import { tableApi, words } from "../api";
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

onMounted(async () => {
  seat.value = await heldSeat();
});

async function join() {
  problem.value = !code.value.trim() ? "Enter the room code." : !name.value.trim() ? "Enter your name." : "";
  if (problem.value) return;
  busy.value = true;
  try {
    await tableApi.join(code.value.trim());
    // The same table again: the server keeps the seat, so this phone keeps what it has not sent yet.
    if (!seat.value || (await heldSeat()) !== seat.value) resetSession();
    device.playerName = name.value.trim();
    await router.push("/claim");
  } catch (error) {
    problem.value = words(error);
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
      <p>This phone already holds a seat. Joining another table gives it up.</p>
      <RouterLink
        class="btn line"
        to="/play"
      >
        Open your sheet
      </RouterLink>
    </div>
    <form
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
        >
      </label>
      <label class="field">
        Your name
        <input
          v-model="name"
          name="player"
          maxlength="60"
          autocomplete="nickname"
        >
      </label>
      <ProblemNote v-if="problem">
        <p>{{ problem }}</p>
      </ProblemNote>
      <button
        type="submit"
        class="btn primary"
        :disabled="busy"
      >
        Join
      </button>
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
