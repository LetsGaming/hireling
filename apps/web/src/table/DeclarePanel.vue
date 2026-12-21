<script setup lang="ts">
import type { Command } from "@hireling/shared";
import { computed, ref } from "vue";
import ChoiceList from "../components/ChoiceList.vue";
import { useMedia } from "./media";
import OutcomeButtons from "./OutcomeButtons.vue";
import SidePanel from "./SidePanel.vue";
import { useSession } from "./session";
import { conditionName, skillsOf } from "./sheet";
import { testName } from "./tests";

/** One tap on a test declares it. Nothing is rolled. */
const emit = defineEmits<{ close: [] }>();
const store = useSession();

type Who = Extract<Command, { type: "test.declare" }>["who"];

/** Enlarged text: who is tested is one row, so that the tests stay in sight. */
const large = useMedia("(max-width: 19em)");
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
/** The test whose skill is being chosen. */
const picking = ref("");

const other = computed(() => others.value.find((c) => c.id === picked.value) ?? others.value[0]);
const tested = computed(() => (way.value === "me" ? mine.value : way.value === "other" ? other.value : undefined));

const who = computed((): Who | null => {
  if (way.value === "table") return { table: true };
  if (way.value === "chosen") return chosen.value.length ? { characters: [...chosen.value] } : null;
  return tested.value ? { character: tested.value.id } : null;
});

/** What applies to whoever is testing, as far as this viewer may know it. */
const held = computed(() => tested.value?.conditions ?? []);
const modifiers = (condition: string | undefined) =>
  store.definition?.conditions.find((c) => c.id === condition)?.modifiers ?? [];
/** A condition that changes no number may bear on any test, so it is said once above them all. */
const general = computed(() =>
  held.value.filter((c) => !modifiers(c.condition).length).map((c) => conditionName(store.definition, c)),
);
const hint = (targets: (string | undefined)[]): string | undefined =>
  held.value
    .filter((c) => modifiers(c.condition).some((m) => targets.includes(m.target)))
    .map((c) => conditionName(store.definition, c))
    .join(", ") || undefined;

/** The skills the player's own sheet lists, those the book does not name included. */
const listed = computed(() => [
  ...skillsOf(store.definition).filter((skill) => mine.value?.skills?.[skill.id] !== undefined),
  ...(mine.value?.own ?? []).filter((entry) => entry.kind === "skill"),
]);
/** Offered beside the tests, so that a skill test takes one tap less. */
const shortcuts = computed(() => {
  const categories = (store.definition?.testCategories ?? []).filter((c) => c.picksSkill);
  if (way.value !== "me" || picking.value) return [];
  return categories.flatMap((category) =>
    listed.value.map((skill) => ({
      id: `${category.id} ${skill.id}`,
      label: categories.length > 1 ? `${skill.label}, ${category.label}` : skill.label,
      hint: hint([skill.id, category.id]),
      condition: true,
      disabled: !store.online,
    })),
  );
});

function chooseSkill(id: string) {
  const [test = "", skill = ""] = id.split(" ");
  declare(test, skill);
}

const choices = computed(() => {
  const disabled = !store.online || !who.value;
  if (picking.value) {
    const own = way.value === "me" ? listed.value.filter((s) => !skillsOf(store.definition).some((k) => k.id === s.id)) : [];
    return [...skillsOf(store.definition), ...own].map(({ id, label }) => ({ id, label, hint: hint([id, picking.value]), condition: true, disabled }));
  }
  return (store.definition?.testCategories ?? []).map(({ id, label, attribute }) => ({
    id,
    label,
    hint: hint([id, attribute]),
    condition: true,
    disabled,
  }));
});

function choose(id: string) {
  if (picking.value) return declare(picking.value, id);
  const category = store.definition?.testCategories.find((c) => c.id === id);
  if (category?.picksSkill && skillsOf(store.definition).length) picking.value = id;
  else declare(id);
}

const stillOpen = computed(() =>
  gm.value
    ? []
    : (store.view?.tests ?? [])
        .filter((t) => t.mine && !t.outcome)
        .map((test) => ({ test, who: characters.value.find((c) => c.id === test.character)?.name ?? "" })),
);

function declare(test: string, skill?: string) {
  if (!who.value) return;
  const name = testName(store.definition, test, skill, listed.value.find((s) => s.id === skill)?.label);
  const sent = store.send(
    { type: "test.declare", who: who.value, test, ...(skill ? { skill } : {}) },
    { done: `${name} declared`, short: name },
  );
  if (sent) emit("close");
}
</script>

<template>
  <SidePanel
    class="declare"
    title="Declare a test"
    @close="emit('close')"
  >
    <p
      v-if="!store.online"
      class="sub"
    >
      Declaring a test needs a connection.
    </p>
    <label
      v-if="large"
      class="field"
    >
      Who is testing?
      <select
        v-model="way"
        name="who"
      >
        <option
          v-for="option in ways"
          :key="option.id"
          :value="option.id"
        >{{ option.label }}</option>
      </select>
    </label>
    <fieldset
      v-else
      class="picks"
    >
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
    <p
      v-if="way === 'chosen' && !chosen.length"
      class="sub"
    >
      Pick at least one player to declare the test.
    </p>
    <p
      v-if="general.length"
      class="sub"
    >
      Applies now:
      <template
        v-for="(name, index) in general"
        :key="index"
      >
        <span class="condition">{{ name }}</span>{{ index < general.length - 1 ? "," : "." }}
      </template>
    </p>
    <template v-if="picking">
      <h3>{{ testName(store.definition, picking) }}: which skill?</h3>
      <button
        type="button"
        class="link"
        @click="picking = ''"
      >
        Other tests
      </button>
    </template>
    <ChoiceList
      :choices="choices"
      @choose="choose"
    />
    <template v-if="shortcuts.length">
      <h3>Your skills</h3>
      <ChoiceList
        :choices="shortcuts"
        @choose="chooseSkill"
      />
    </template>
    <template v-if="stillOpen.length">
      <h3>Without a result</h3>
      <ul>
        <li
          v-for="entry in stillOpen"
          :key="entry.test.id"
          class="open-test"
        >
          <p>{{ testName(store.definition, entry.test.test, entry.test.skill, entry.test.skillName) }}, {{ entry.who }}</p>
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
@media (max-width: 19em) {
  .declare {
    gap: var(--space-1);
  }
  .declare .panel-head h2 {
    font-size: 1rem;
  }
  .declare .choices {
    gap: var(--space-1);
  }
  .declare .choice {
    min-height: 2.5rem;
    padding-block: var(--space-1);
  }
}
.open-test {
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
</style>
