<script setup lang="ts">
import { computed } from "vue";
import { useRouter } from "vue-router";
import { focusNextScreen } from "./focus";
import { useSession } from "./session";

/** The next step once a session has ended, in the dock of whoever may take it. */
const store = useSession();
const router = useRouter();
const number = computed(() => (store.view?.session.number ?? 1) + 1);

function start() {
  focusNextScreen(router);
  void router.push("/session/start");
}
</script>

<template>
  <div class="start-next">
    <button
      type="button"
      class="btn primary"
      :disabled="!store.online"
      @click="start"
    >
      Start session {{ number }}
    </button>
    <p
      v-if="!store.online"
      class="sub"
    >
      Needs a connection to start a session.
    </p>
  </div>
</template>

<style>
.start-next {
  display: grid;
  gap: var(--space-2);
}
</style>
