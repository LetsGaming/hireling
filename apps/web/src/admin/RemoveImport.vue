<script setup lang="ts">
import { nextTick, ref } from "vue";
import AppIcon from "../components/AppIcon.vue";
import { adminApi, ApiError } from "./api";
import { useExplain } from "./explain";
import ProblemNote from "./ProblemNote.vue";

const { id, running } = defineProps<{
  id: string;
  /** An unfinished import is cancelled, a finished one removed. */
  running: boolean;
}>();
const emit = defineEmits<{ removed: [] }>();

const explain = useExplain();
const root = ref<HTMLElement>();
const asking = ref(false);
const busy = ref(false);
const problem = ref("");

async function ask(value: boolean) {
  asking.value = value;
  problem.value = "";
  await nextTick();
  // The safe answer gets the focus.
  root.value?.querySelector<HTMLElement>("[data-safe]")?.focus();
}

async function remove() {
  busy.value = true;
  problem.value = "";
  try {
    await adminApi.remove(id);
    emit("removed");
  } catch (error) {
    // Someone else removed it first, which is what was wanted.
    if (error instanceof ApiError && error.status === 404) emit("removed");
    else problem.value = explain(error);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div
    ref="root"
    class="remove"
  >
    <ProblemNote v-if="problem">
      <p>{{ problem }}</p>
    </ProblemNote>
    <template v-if="asking">
      <p>
        {{ running ? "Cancel this import?" : "Remove this import?" }}
        The book and its draft are deleted. Seeded systems stay.
      </p>
      <div class="actions">
        <button
          type="button"
          class="btn destructive"
          :disabled="busy"
          @click="remove"
        >
          <AppIcon name="no" />{{ running ? "Yes, cancel it" : "Yes, remove it" }}
        </button>
        <button
          type="button"
          class="btn line"
          data-safe
          @click="ask(false)"
        >
          Keep it
        </button>
      </div>
    </template>
    <div
      v-else
      class="actions"
    >
      <button
        type="button"
        class="link"
        data-safe
        @click="ask(true)"
      >
        {{ running ? "Cancel import" : "Remove import" }}
      </button>
    </div>
  </div>
</template>

<style>
.remove {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
</style>
