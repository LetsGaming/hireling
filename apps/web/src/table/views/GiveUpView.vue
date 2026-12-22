<script setup lang="ts">
import { computed, ref } from "vue";
import { RouterLink, useRouter } from "vue-router";
import TableScreen from "../TableScreen.vue";
import { tableApi, words } from "../api";
import { resetSession, useSession } from "../session";

const store = useSession();
const router = useRouter();
const problem = ref("");
const busy = ref(false);

const mine = computed(() => store.view?.characters.find((c) => c.mine));
const unsent = computed(() => store.waiting + store.failed.length);
const gmAgain = computed(() =>
  store.lobby?.hasPassword === false
    ? "Nobody can take it again until the server admin sets a GM password."
    : "Anyone with the GM password can take it again.",
);

async function leave() {
  busy.value = true;
  problem.value = "";
  try {
    await tableApi.leave();
    resetSession();
    await router.push("/");
  } catch (error) {
    problem.value = words(error);
    busy.value = false;
  }
}
</script>

<template>
  <TableScreen
    panel
    :title="mine ? `Let go of ${mine.name}?` : 'Leave the GM seat?'"
    :subtitle="mine ? 'The sheet stays in the campaign.' : gmAgain"
  >
    <p v-if="unsent">
      {{ unsent }} {{ unsent === 1 ? "change on this phone is" : "changes on this phone are" }} not sent yet. Leaving
      discards {{ unsent === 1 ? "it" : "them" }}.
    </p>
    <p
      v-if="!store.online"
      class="sub"
    >
      Leaving needs a connection.
    </p>
    <p role="alert">
      {{ problem }}
    </p>

    <template #action>
      <div class="leave">
        <button
          type="button"
          class="btn destructive"
          :disabled="busy || !store.online"
          @click="leave"
        >
          {{ mine ? `Let go of ${mine.name}` : "Leave the GM seat" }}{{ unsent ? " and discard" : "" }}
        </button>
        <RouterLink
          class="btn primary"
          to="/leave"
        >
          Stay
        </RouterLink>
      </div>
    </template>
  </TableScreen>
</template>

<style>
.leave {
  display: grid;
  gap: var(--space-2);
}
</style>
