<script setup lang="ts">
import type { Command } from "@hireling/shared";
import { computed, ref } from "vue";
import ChoiceList from "../components/ChoiceList.vue";
import OutcomeButtons from "./OutcomeButtons.vue";
import SidePanel from "./SidePanel.vue";
import { useSession } from "./session";
import { conditionName, skillsOf } from "./sheet";
import { testName } from "./tests";

/** One tap on a test declares it. Nothing is rolled. */
const emit = defineEmits<{ close: [] }>();
const store = useSession();

type Who = Extract<Command, { type: "test.declare" }>["who"];

const gm = computed(() => store.view?.me.kind === "gm");
const characters = computed(() => store.view?.characters ?? []);
const mine = computed(() => characters.value.find((c) => c.mine));
const others = computed(() => characters.value.filter((c) => !c.mine));

const ways = computed(() =>
  gm.value
    ? [
        { id: "table", label: "Whole table" },
        { id: "chosen", label: "Chosen players" },
      ]
    : [
        { id: "me", label: "Me" },
        ...(others.value.length ? [{ id: "other", label: "Someone else" }] : []),
        { id: "table", label: "Whole table" },
      ],
);
const way = ref(gm.value ? "table" : "me");
const picked = ref("");
const chosen = ref<string[]>([]);
const skill = ref("");

const other = computed(() => others.value.find((c) => c.id === picked.value) ?? others.value[0]);
const tested = computed(() => (way.value === "me" ? mine.value : way.value === "other" ? other.value : undefined));

const who = computed((): Who | null => {
  if (way.value === "table") return { table: true };
  if (way.value === "chosen") return chosen.value.length ? { characters: [...chosen.value] } : null;
  return tested.value ? { character: tested.value.id } : null;
});

/** What applies to whoever is testing, as far as this viewer may know it. */
const applying = computed(() => (tested.value?.conditions ?? []).map((c) => conditionName(store.definition, c)));

const choices = computed(() =>
  (store.definition?.testCategories ?? []).map((category) => ({
    id: category.id,
    label: category.label,
    disabled: !store.online || !who.value,
  })),
);

const stillOpen = computed(() =>
  gm.value
    ? []
    : (store.view?.tests ?? [])
        .filter((t) => t.mine && !t.outcome)
        .map((test) => ({ test, who: characters.value.find((c) => c.id === test.character)?.name ?? "" })),
);

function declare(test: string) {
  if (!who.value) return;
  const name = testName(store.definition, test, skill.value || undefined);
  const sent = store.send(
    { type: "test.declare", who: who.value, test, ...(skill.value ? { skill: skill.value } : {}) },
    { done: `${name} declared`, short: name },
  );
  if (sent) emit("close");
}
</script>

<template>
  <SidePanel
    title="Declare a test"
    @close="emit('close')"
  >
    <p
      v-if="!store.online"
      class="sub"
    >
      Declaring needs a connection.
    </p>
    <fieldset class="picks">
      <legend>Who is testing?</legend>
      <label
        v-for="option in ways"
        :key="option.id"
        class="pick-one"
      >
        <input
          v-model="way"
          type="radio"
          name="who"
          :value="option.id"
        >
        {{ option.label }}
      </label>
    </fieldset>
    <label
      v-if="way === 'other'"
      class="field"
    >
      Character
      <select
        :value="other?.id"
        @change="picked = ($event.target as HTMLSelectElement).value"
      >
        <option
          v-for="character in others"
          :key="character.id"
          :value="character.id"
        >{{ character.name }}</option>
      </select>
    </label>
    <fieldset
      v-if="way === 'chosen'"
      class="picks"
    >
      <legend>Which players?</legend>
      <label
        v-for="character in characters"
        :key="character.id"
        class="pick-one"
      >
        <input
          v-model="chosen"
          type="checkbox"
          :value="character.id"
        >
        {{ character.name }}
      </label>
    </fieldset>
    <label
      v-if="skillsOf(store.definition).length"
      class="field"
    >
      Skill, if the test uses one
      <select v-model="skill">
        <option value="">None</option>
        <option
          v-for="item in skillsOf(store.definition)"
          :key="item.id"
          :value="item.id"
        >{{ item.label }}</option>
      </select>
    </label>
    <p
      v-if="applying.length"
      class="sub"
    >
      Applies now: {{ applying.join(", ") }}.
    </p>
    <ChoiceList
      :choices="choices"
      @choose="declare"
    />
    <template v-if="stillOpen.length">
      <h3>Without a result</h3>
      <ul>
        <li
          v-for="entry in stillOpen"
          :key="entry.test.id"
          class="open-test"
        >
          <p>{{ testName(store.definition, entry.test.test, entry.test.skill) }}, {{ entry.who }}</p>
          <OutcomeButtons
            :test="entry.test"
            :who="entry.who"
          />
        </li>
      </ul>
    </template>
  </SidePanel>
</template>

<style>
.open-test {
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
</style>
