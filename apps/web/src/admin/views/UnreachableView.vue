<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import AdminScreen from "../AdminScreen.vue";
import ProblemNote from "../ProblemNote.vue";
import { adminApi } from "../api";
import { focusOn } from "../focus";
import { clock } from "../format";
import { safeNext } from "../next";

const route = useRoute();
const router = useRouter();
const checking = ref(false);
const result = ref("");

async function retry() {
  checking.value = true;
  result.value = "Checking.";
  try {
    await adminApi.state();
    await router.replace(safeNext(route.query["next"]) ?? { name: "admin" });
  } catch {
    // Said below, with the time.
  }
  checking.value = false;
  // Still here: the server did not answer, or stopped again on the way.
  if (router.currentRoute.value.name !== "unreachable") return;
  result.value = `Still no answer at ${clock(new Date())}.`;
  await focusOn("[data-retry]");
}
// Opened by its address, the page must not claim a silence nobody has tried.
onMounted(retry);
</script>

<template>
  <AdminScreen
    title="Instance admin"
    :back="null"
  >
    <ProblemNote>
      <p>The server does not answer. Check that the instance is running.</p>
      <button
        type="button"
        class="btn line"
        data-retry
        :disabled="checking"
        @click="retry"
      >
        {{ checking ? "Checking" : "Try again" }}
      </button>
    </ProblemNote>
    <p
      class="result"
      role="status"
    >
      {{ result }}
    </p>
  </AdminScreen>
</template>
