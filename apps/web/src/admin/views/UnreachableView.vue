<script setup lang="ts">
import { useRoute, useRouter } from "vue-router";
import AdminScreen from "../AdminScreen.vue";
import ProblemNote from "../ProblemNote.vue";
import { safeNext } from "../next";

const route = useRoute();
const router = useRouter();
const retry = () => router.replace(safeNext(route.query["next"]) ?? { name: "import" });
</script>

<template>
  <AdminScreen title="Instance admin">
    <ProblemNote>
      <p>The server does not answer. Check that the instance is running.</p>
      <button
        type="button"
        class="btn line"
        @click="retry"
      >
        Try again
      </button>
    </ProblemNote>
  </AdminScreen>
</template>
