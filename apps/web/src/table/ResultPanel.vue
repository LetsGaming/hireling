<script setup lang="ts">
import { computed, useId } from "vue";
import AppIcon from "../components/AppIcon.vue";
import OutcomeButtons from "./OutcomeButtons.vue";
import { useSession } from "./session";
import { testName } from "./tests";

/** Offered after a declaration. Answering is optional and nothing behind it is blocked. */
const store = useSession();
const heading = useId();

const test = computed(() => store.asking[0]);
const who = computed(() => store.view?.characters.find((c) => c.id === test.value?.character)?.name ?? "");
</script>

<template>
  <section
    v-if="test"
    class="result"
    :aria-labelledby="heading"
    @keydown.esc="store.stopAsking()"
  >
    <div class="panel-head">
      <h2 :id="heading">
        {{ testName(store.definition, test.test, test.skill) }}
      </h2>
      <button
        type="button"
        class="link"
        @click="store.stopAsking()"
      >
        Close
      </button>
    </div>
    <p>
      Declared for {{ who }}.<template v-if="store.asking.length > 1">
        {{ store.asking.length - 1 }} more after this.
      </template>
    </p>
    <OutcomeButtons
      :test="test"
      :who="who"
    />
    <button
      v-if="store.last"
      type="button"
      class="link"
      :disabled="!store.online"
      @click="store.undo()"
    >
      <AppIcon
        name="undo"
        :size="18"
      />Undo<span class="sr">: {{ store.last.label }}</span>
    </button>
  </section>
</template>

<style>
.result {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  overflow-wrap: anywhere;
}
.result > .link {
  align-self: flex-start;
}
</style>
