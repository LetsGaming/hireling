<script setup lang="ts">
import { ref } from "vue";
import CopyButton from "../components/CopyButton.vue";
import { adminApi } from "./api";
import { useExplain } from "./explain";

const explain = useExplain();
const invite = ref("");
const problem = ref("");
const busy = ref(false);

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
}
</script>

<template>
  <section
    class="invite"
    aria-labelledby="invite"
  >
    <h2 id="invite">
      Invite a GM
    </h2>
    <p class="sub">
      A code lets someone start one campaign without the admin password. It lasts 7 days.
    </p>
    <button
      type="button"
      class="btn line"
      :disabled="busy"
      @click="make"
    >
      Create invite code
    </button>
    <p role="status">
      <template v-if="invite">
        Invite code <b class="code">{{ invite }}</b>. It is shown only here.
      </template>
      {{ problem }}
    </p>
    <CopyButton
      v-if="invite"
      :text="invite"
      label="Copy the invite code"
    />
  </section>
</template>

<style>
.invite {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
}
.code {
  font-size: 1.25rem;
  letter-spacing: 0.08em;
  user-select: all;
}
</style>
