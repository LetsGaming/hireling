<script setup lang="ts">
import { ref } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import CopyButton from "../../components/CopyButton.vue";
import { loopback } from "../../table/reach";
import AdminScreen from "../AdminScreen.vue";
import ProblemNote from "../ProblemNote.vue";
import { adminApi } from "../api";
import { useExplain } from "../explain";
import { focusOn } from "../focus";

const explain = useExplain();
const invite = ref("");
const problem = ref("");
const busy = ref(false);

const origin = location.origin;
const unreachable = loopback();
// Only secure pages have a clipboard.
const clipboard = Boolean(navigator.clipboard);

const steps = () => [
  `Open ${origin} on your phone.`,
  "Tap Start a campaign.",
  `Enter the code ${invite.value} and a campaign name.`,
  "Create your character. Friends join with the room code the app shows you.",
];
const message = () =>
  ["Your invite code for Hireling:", invite.value, "", ...steps().map((step, at) => `${at + 1}. ${step}`)].join("\n");

async function make() {
  busy.value = true;
  problem.value = "";
  try {
    invite.value = (await adminApi.createInvite()).invite;
  } catch (error) {
    problem.value = explain(error);
  } finally {
    busy.value = false;
  }
  await focusOn(problem.value ? ".problem" : "[data-invite]");
}
</script>

<template>
  <AdminScreen
    title="Invite code"
    subtitle="For one person, one campaign"
    sign-out
  >
    <p>
      With an invite code, someone starts their own campaign without the admin password. To join a campaign that
      exists, people need its room code instead.
    </p>
    <ProblemNote v-if="problem">
      <p>{{ problem }}</p>
    </ProblemNote>
    <template v-if="invite">
      <p
        class="code"
        tabindex="-1"
        data-invite
      >
        {{ invite }}
      </p>
      <p>Works once, for 7 days. It is shown only here.</p>
      <p
        v-if="unreachable"
        class="warning"
      >
        <AppIcon
          name="warn"
          :size="18"
        />This address points at this computer only. Open the app by its network address before you send it.
      </p>
      <h2>Send this with it</h2>
      <ol class="howto send">
        <li
          v-for="step in steps()"
          :key="step"
        >
          {{ step }}
        </li>
      </ol>
      <CopyButton
        v-if="clipboard"
        :text="message()"
        label="Copy code and steps"
      />
      <p
        v-else
        class="hint"
      >
        Select the code and the steps to copy them.
      </p>
      <RouterLink
        class="btn line"
        :to="{ name: 'admin' }"
      >
        Done
      </RouterLink>
    </template>
    <button
      v-else
      type="button"
      class="btn primary"
      :disabled="busy"
      @click="make"
    >
      Create invite code
    </button>
  </AdminScreen>
</template>

<style>
.code {
  padding: var(--space-3);
  text-align: center;
  font: 700 2rem/1.2 var(--font-serif);
  letter-spacing: 0.08em;
  background: var(--paper-sunken);
  border: 2px dashed var(--rule-strong);
  border-radius: var(--radius-control);
  overflow-wrap: anywhere;
  user-select: all;
}
.warning {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  font-weight: 700;
}
.howto {
  margin: 0;
  padding-left: 1.4rem;
}
.howto.send {
  user-select: all;
}
</style>
