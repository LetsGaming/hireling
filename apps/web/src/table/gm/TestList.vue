<script setup lang="ts">
import type { TestView } from "@hireling/shared";
import { computed } from "vue";
import AppIcon from "../../components/AppIcon.vue";
import OutcomeButtons from "../OutcomeButtons.vue";
import { useSession } from "../session";
import { OUTCOMES, testName } from "../tests";

/** The open tests alone, beside the scene, or the finished ones alone. Without it, both. */
const { part = undefined } = defineProps<{ part?: "open" | "done" | undefined }>();
const store = useSession();

/** Newest first. */
const tests = computed(() =>
  [...(store.view?.tests ?? [])].reverse().map((test) => ({
    test,
    who: store.view?.characters.find((c) => c.id === test.character)?.name ?? "",
    name: testName(store.definition, test.test, test.skill, test.skillName, test.name),
    result: OUTCOMES.find((o) => o.id === test.outcome),
  })),
);

/** Those without a result, by what is being tested. */
const open = computed(() => {
  const groups = new Map<string, typeof tests.value>();
  for (const entry of tests.value.filter((t) => !t.result)) {
    groups.set(entry.name, [...(groups.get(entry.name) ?? []), entry]);
  }
  return [...groups].map(([name, entries]) => ({ name, entries }));
});
const done = computed(() => tests.value.filter((t) => t.result));

function skipAll(name: string, entries: { test: TestView }[]) {
  const label = `${name}: ${entries.length} skipped`;
  store.sendAll(
    entries.map(({ test }) => ({ type: "test.outcome", declared: test.id, outcome: "skipped" })),
    { done: label, short: name },
  );
}
</script>

<template>
  <p
    v-if="part !== 'open' && !(part ? done : tests).length"
    class="sub"
  >
    {{ part ? "No finished test yet." : "No test declared yet." }}
  </p>
  <div
    v-for="group in part === 'done' ? [] : open"
    :key="group.name"
    class="test-group"
  >
    <div class="test-group-head">
      <h3>{{ group.name }}</h3>
      <button
        v-if="group.entries.length > 1"
        type="button"
        class="btn line"
        :disabled="!store.online"
        :aria-label="`Skip all: ${group.name}`"
        @click="skipAll(group.name, group.entries)"
      >
        <AppIcon
          name="skip"
          :size="18"
        />Skip all
      </button>
    </div>
    <ul>
      <li
        v-for="entry in group.entries"
        :key="entry.test.id"
        class="declared"
      >
        <div class="declared-head">
          <b>{{ entry.who }}</b>
        </div>
        <OutcomeButtons
          :test="entry.test"
          :who="entry.who"
        />
      </li>
    </ul>
  </div>
  <ul
    v-if="part !== 'open' && done.length"
    class="declarations"
  >
    <li
      v-for="entry in done"
      :key="entry.test.id"
      class="declared"
    >
      <div class="declared-head">
        <span><b>{{ entry.who }}</b>: {{ entry.name }}</span>
        <span class="tag tone-ink"><AppIcon
          :name="entry.result!.icon"
          :size="16"
        />{{ entry.result!.word }}</span>
      </div>
    </li>
  </ul>
</template>

<style>
.test-group-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.test-group-head h3 {
  margin: 0;
}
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
