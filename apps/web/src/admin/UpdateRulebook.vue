<script setup lang="ts">
import { ref, useId } from "vue";
import { focusOn } from "./focus";

/** A running campaign takes the newest rulebook only after it is said what that does. */
const { busy, campaign = undefined } = defineProps<{
  busy: boolean;
  /** Named on the button where several campaigns could be meant. */
  campaign?: string;
}>();
const emit = defineEmits<{ update: [] }>();

const root = ref<HTMLElement>();
const warning = useId();
const asking = ref(false);

async function ask(value: boolean) {
  asking.value = value;
  await focusOn(value ? "[data-keep-version]" : "[data-update]", root.value);
}
</script>

<template>
  <div
    ref="root"
    class="update-rulebook"
  >
    <template v-if="asking">
      <p :id="warning">
        <template v-if="campaign">
          {{ campaign }}:
        </template>
        The table changes to the newest rulebook at once, also in the middle of a game. There is no way back.
      </p>
      <div class="actions">
        <button
          type="button"
          class="btn destructive"
          :disabled="busy"
          @click="emit('update')"
        >
          Update the table now
        </button>
        <button
          type="button"
          class="btn line"
          data-keep-version
          :aria-describedby="warning"
          @click="ask(false)"
        >
          Keep the current one
        </button>
      </div>
    </template>
    <button
      v-else
      type="button"
      class="btn primary update-button"
      data-update
      :disabled="busy"
      @click="ask(true)"
    >
      Update to the new version<template v-if="campaign">
        <span class="sr"> in </span><span class="btn-hint">{{ campaign }}</span>
      </template>
    </button>
  </div>
</template>

<style>
.update-rulebook {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--space-3);
  align-self: stretch;
}
/* The campaign's name goes under the label, not beside it. */
.update-button {
  flex-direction: column;
  gap: 0;
}
.update-button .btn-hint {
  font-weight: 400;
}
</style>
