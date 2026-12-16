<script setup lang="ts">
import { computed } from "vue";
import AppIcon from "../../components/AppIcon.vue";
import OutcomeButtons from "../OutcomeButtons.vue";
import { useSession } from "../session";
import { OUTCOMES, testName } from "../tests";

const store = useSession();

/** Newest first. */
const tests = computed(() =>
  [...(store.view?.tests ?? [])].reverse().map((test) => ({
    test,
    who: store.view?.characters.find((c) => c.id === test.character)?.name ?? "",
    name: testName(store.definition, test.test, test.skill, test.skillName),
    result: OUTCOMES.find((o) => o.id === test.outcome),
  })),
);
</script>

<template>
  <p
    v-if="!tests.length"
    class="sub"
  >
    No test declared yet.
  </p>
  <ul
    v-else
    class="declarations"
  >
    <li
      v-for="entry in tests"
      :key="entry.test.id"
      class="declared"
    >
      <div class="declared-head">
        <span><b>{{ entry.who }}</b>: {{ entry.name }}</span>
        <span
          class="tag"
          :class="entry.result ? 'tone-ink' : 'tone-plain'"
        ><AppIcon
          :name="entry.result?.icon ?? 'clock'"
          :size="16"
        />{{ entry.result?.word ?? "Declared" }}</span>
      </div>
      <OutcomeButtons
        v-if="!entry.result"
        :test="entry.test"
        :who="entry.who"
      />
    </li>
  </ul>
</template>

<style>
.declared {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
.declared-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--space-2);
}
</style>
