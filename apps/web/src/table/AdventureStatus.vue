<script setup lang="ts">
import { useGmPeek } from "./gmPeek";
import { useSession } from "./session";

/** What stands in place of the adventure while there is nothing to show. */
const { missing = "This campaign has no such adventure scene." } = defineProps<{
  state: "waiting" | "none";
  problem: string;
  missing?: string;
}>();
defineEmits<{ retry: [] }>();
const store = useSession();
const peek = useGmPeek();
</script>

<template>
  <p
    v-if="state === 'none'"
    class="table-notice sub"
  >
    {{ missing }}
  </p>
  <p
    v-else-if="!peek && !store.online"
    class="table-notice sub"
  >
    The adventure needs a connection.
  </p>
  <div
    v-else-if="problem"
    class="table-notice"
    role="alert"
  >
    <p>{{ problem }}</p>
    <button
      type="button"
      class="btn line"
      @click="$emit('retry')"
    >
      Try again
    </button>
  </div>
  <p
    v-else
    class="table-notice sub"
    role="status"
  >
    Loading the adventure.
  </p>
</template>
