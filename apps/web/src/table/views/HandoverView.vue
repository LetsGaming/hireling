<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import ProblemNote from "../../admin/ProblemNote.vue";
import AppIcon from "../../components/AppIcon.vue";
import CopyButton from "../../components/CopyButton.vue";
import TableScreen from "../TableScreen.vue";
import { tableApi, words } from "../api";
import { useSession } from "../session";

const store = useSession();
const code = ref("");
const problem = ref("");
const busy = ref(false);
const gm = computed(() => store.view?.me.kind === "gm");

async function make() {
  if (busy.value) return;
  busy.value = true;
  problem.value = "";
  try {
    code.value = (await tableApi.handover()).code;
  } catch (error) {
    problem.value = words(error);
  } finally {
    busy.value = false;
  }
}
watch(
  () => gm.value && store.online,
  (can) => {
    if (can && !code.value) void make();
  },
  { immediate: true },
);
</script>

<template>
  <TableScreen
    title="Hand over"
    subtitle="GM seat"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        to="/leave"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">Back</span>
      </RouterLink>
    </template>

    <p
      v-if="!store.online"
      class="sub"
    >
      Handing over needs a connection.
    </p>
    <ProblemNote v-if="problem">
      <p>{{ problem }}</p>
      <button
        type="button"
        class="btn line"
        :disabled="!store.online"
        @click="make"
      >
        Try again
      </button>
    </ProblemNote>
    <template v-if="code">
      <p class="handover-code">
        {{ code }}
      </p>
      <CopyButton
        :text="code"
        label="Copy the code"
      />
      <h2>What the new GM does</h2>
      <ol class="handover-steps">
        <li>Opens Join a table and types the room code <b>{{ store.lobby?.campaign.roomCode }}</b>.</li>
        <li>Picks "Take the GM seat with a code".</li>
        <li>Types the code above.</li>
      </ol>
      <p class="sub">
        It works once, for 30 minutes. Your phone loses the GM view when it is used.
      </p>
    </template>

    <template #action>
      <RouterLink
        class="btn primary"
        to="/gm"
      >
        Done
      </RouterLink>
    </template>
  </TableScreen>
</template>

<style>
.handover-code {
  padding-block: var(--space-3);
  font: 700 2rem/1.2 var(--font-serif);
  letter-spacing: 0.08em;
  text-align: center;
  overflow-wrap: anywhere;
}
.handover-steps {
  padding-left: 1.5rem;
  overflow-wrap: anywhere;
}
</style>
