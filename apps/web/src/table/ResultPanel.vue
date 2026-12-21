<script setup lang="ts">
import { computed, useId } from "vue";
import AppIcon from "../components/AppIcon.vue";
import OutcomeButtons from "./OutcomeButtons.vue";
import { useSession } from "./session";
import { conditionName, signed } from "./sheet";
import { testName } from "./tests";

/** Offered after a declaration. Answering is optional and nothing behind it is blocked. */
const { since = -Infinity } = defineProps<{
  /** When a reminder slip left the place this panel appears in. */
  since?: number;
}>();
const store = useSession();
const heading = useId();

const test = computed(() => store.asking[0]);
const character = computed(() => store.view?.characters.find((c) => c.id === test.value?.character));
const who = computed(() => character.value?.name ?? "");

const category = computed(() => store.definition?.testCategories.find((c) => c.id === test.value?.test));
const attribute = computed(() => store.definition?.attributes.find((a) => a.id === category.value?.attribute)?.label);

/** A condition that changes no number may bear on any test, so it is always named. */
const applying = computed(() => {
  const targets = [test.value?.test, test.value?.skill, category.value?.attribute];
  return (character.value?.conditions ?? []).flatMap((held) => {
    const condition = store.definition?.conditions.find((c) => c.id === held.condition);
    if (!condition?.modifiers?.length) return [conditionName(store.definition, held)];
    const changes = condition.modifiers.filter((m) => targets.includes(m.target)).map((m) => signed(m.value));
    return changes.length ? [`${condition.label} ${changes.join(", ")}`] : [];
  });
});

/** A tap meant for the slip that was here must not record a result. */
function guard(event: MouseEvent) {
  if (event.detail > 0 && performance.now() - since < 400) event.stopPropagation();
}
</script>

<template>
  <section
    v-if="test"
    class="result"
    :aria-labelledby="heading"
    @keydown.esc="store.stopAsking()"
    @click.capture="guard"
  >
    <div class="panel-head">
      <h2 :id="heading">
        {{ testName(store.definition, test.test, test.skill, test.skillName, test.name) }}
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
        {{ " " }}{{ store.asking.length - 1 }} more after this.
      </template>
    </p>
    <p v-if="attribute || applying.length">
      <template v-if="attribute">
        Uses {{ attribute }}.
      </template>
      <template v-if="applying.length">
        <template
          v-for="(name, index) in applying"
          :key="index"
        >
          <span class="condition">{{ name }}</span>{{ index < applying.length - 1 ? "," : "" }}
        </template>
        {{ applying.length === 1 ? "applies" : "apply" }} to {{ character?.mine ? "you" : who }}.
      </template>
    </p>
    <p
      v-if="!store.online"
      class="sub"
    >
      Recording the result needs a connection.
    </p>
    <OutcomeButtons
      :test="test"
      :who="who"
    />
    <button
      v-if="store.last?.kind.startsWith('test.')"
      type="button"
      class="link"
      :disabled="!store.online"
      :aria-label="`Undo: ${store.last.label}`"
      @click="store.undo()"
    >
      <AppIcon
        name="undo"
        :size="18"
      />Undo: {{ store.last.label }}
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
