<script setup lang="ts">
import { computed, ref } from "vue";
import AppIcon from "../components/AppIcon.vue";
import { adminApi, ApiError } from "./api";
import { useExplain } from "./explain";
import { focusOn } from "./focus";
import ProblemNote from "./ProblemNote.vue";

const { id, running, finished, fileName } = defineProps<{
  id: string;
  fileName: string | null;
  /** A finished draft holds review work, so removing it asks for the name. */
  finished: boolean;
  /** An unfinished import is cancelled, a finished one removed. */
  running: boolean;
}>();
const emit = defineEmits<{ removed: [] }>();

const explain = useExplain();
const root = ref<HTMLElement>();
const asking = ref(false);
const busy = ref(false);
const problem = ref("");

const typed = ref("");
const name = computed(() => fileName ?? "unnamed book");
const confirmed = computed(() => !finished || typed.value.trim() === name.value.trim());

async function ask(value: boolean) {
  asking.value = value;
  problem.value = "";
  typed.value = "";
  // The safe answer gets the focus.
  await focusOn("[data-safe]", root.value);
}

async function remove() {
  if (!confirmed.value) return;
  busy.value = true;
  problem.value = "";
  try {
    await adminApi.remove(id);
    emit("removed");
  } catch (error) {
    // Someone else removed it first, which is what was wanted.
    if (error instanceof ApiError && error.status === 404) emit("removed");
    else {
      problem.value = explain(error);
      await focusOn(".problem", root.value);
    }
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
      <p :id="`warning-${id}`">
        {{ running ? `Cancel the import of "${name}"?` : `Remove "${name}"?` }}
        The book and its draft are deleted<template v-if="finished">
          , with all review work
        </template>.
        This cannot be undone.
      </p>
      <p class="hint">
        A rulebook saved from it is deleted too, which is refused while a campaign plays with that game.
      </p>
      <label
        v-if="finished"
        class="field"
      >
        Type {{ name }} to confirm
        <input
          v-model="typed"
          name="confirm"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
        >
      </label>
      <div class="actions">
        <button
          type="button"
          class="btn destructive"
          :aria-describedby="`warning-${id}`"
          :disabled="busy || !confirmed"
          @click="remove"
        >
          <AppIcon name="no" />{{ running ? "Cancel import" : "Remove import" }}
        </button>
        <button
          type="button"
          class="btn line"
          data-safe
          :aria-describedby="`warning-${id}`"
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
        class="link harm"
        data-safe
        :aria-label="`${running ? 'Cancel' : 'Remove'} import of ${name}`"
        @click="ask(true)"
      >
        <AppIcon name="no" />{{ running ? "Cancel import" : "Remove import" }}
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
