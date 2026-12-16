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
      <p class="sub">
        The code works once, for 30 minutes. A new code replaces the old one.
        <button
          type="button"
          class="link"
          :disabled="busy || !store.online"
          @click="make"
        >
          New code
        </button>
      </p>
      <div class="handover-copy">
        <CopyButton
          :text="code"
          label="Copy the code"
          primary
        />
      </div>
      <h2 class="handover-steps-head">
        Tell the new GM
      </h2>
      <p class="handover-steps">
        Open Join a table, enter <b>{{ store.lobby?.campaign.roomCode }}</b>, choose "Take the GM seat with a code", then
        enter the code above.
      </p>
      <p class="sub">
        Your phone loses the GM view when the code is used.
      </p>
    </template>

    <template #action>
      <RouterLink
        class="btn line"
        to="/gm"
      >
        Back
      </RouterLink>
    </template>
  </TableScreen>
</template>

<style>
.handover-code {
  padding-block: var(--space-3);
  font-family: var(--font-serif);
  font-weight: 700;
  line-height: 1.3;
  /* Enlarged text must not break the code, which is read out as one. */
  font-size: min(2rem, 9vw);
  letter-spacing: 0.08em;
  text-align: center;
  white-space: nowrap;
}

.handover-steps-head {
  padding-top: var(--space-4);
}
.handover-steps {
  overflow-wrap: anywhere;
}
.handover-copy .btn {
  width: 100%;
  background: var(--lantern);
  border-color: transparent;
  color: var(--on-lantern);
}
</style>
