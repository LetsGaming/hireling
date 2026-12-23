<script setup lang="ts">
import { computed, nextTick, provide } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import BackgroundStep from "../build/BackgroundStep.vue";
import CardStep from "../build/CardStep.vue";
import DerivedRows from "../build/DerivedRows.vue";
import { STEP_COMMITS } from "../build/drafts";
import EntriesStep from "../build/EntriesStep.vue";
import PoolsStep from "../build/PoolsStep.vue";
import ValuesStep from "../build/ValuesStep.vue";
import TableScreen from "../TableScreen.vue";
import { focusNextScreen } from "../focus";
import { useSession } from "../session";

const store = useSession();
const route = useRoute();
const router = useRouter();

const gm = computed(() => store.view?.me.kind === "gm");
/** A player changes their own sheet, whatever the address says. */
const character = computed(() =>
  store.view?.characters.find((c) => (gm.value ? c.id === route.query["character"] : c.mine)),
);

/** Every sheet can hold scores and pools of its own, so no step is ever empty. */
const steps = [
  { id: "card", label: "Card" },
  { id: "attributes", label: "Attributes" },
  { id: "skills", label: "Skills" },
  { id: "abilities", label: "Abilities" },
  { id: "items", label: "Items" },
  { id: "pools", label: "Pools" },
] as const;
const at = computed(() => Math.max(0, steps.findIndex((step) => step.id === route.query["step"])));
const step = computed(() => steps[at.value] ?? steps[0]);
const next = computed(() => steps[at.value + 1]);
/** Where the steps were opened from. */
const origin = computed(() => {
  if (gm.value) return { path: "/gm", back: "Back to the table" };
  return route.query["from"] === "character"
    ? { path: "/character", back: "Back to skills and gear" }
    : { path: "/play", back: "Back to sheet" };
});

const commits = new Set<() => void>();
provide(STEP_COMMITS, commits);

function commit() {
  for (const each of commits) each();
}

/** Without a step it leads back to where the steps were opened from. */
function go(id: string | undefined) {
  commit();
  focusNextScreen(router);
  void router.push(id ? { query: { ...route.query, step: id } } : origin.value.path);
}

async function finish() {
  commit();
  focusNextScreen(router);
  await router.push(origin.value.path);
  // The fields save themselves as the steps go away, which has to come first.
  await nextTick();
  if (store.online) store.say("Sheet saved.");
}

const subtitle = computed(() =>
  character.value
    ? `${character.value.name}. Saved as you go.`
    : undefined,
);
</script>

<template>
  <TableScreen
    panel
    :title="character ? step.label : 'Change the sheet'"
    :subtitle="subtitle"
    :anchor-bottom="false"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        :to="origin.path"
        @click="commit"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">{{ origin.back }}</span>
      </RouterLink>
    </template>

    <p
      v-if="!character"
      class="table-notice"
    >
      There is no character to change here.
    </p>
    <template v-else>
      <nav
        class="build-steps"
        aria-label="Steps"
      >
        <button
          v-for="(item, index) in steps"
          :key="item.id"
          type="button"
          :aria-current="index === at ? 'step' : undefined"
          @click="go(item.id)"
        >
          <span class="sr">Step </span>{{ index + 1 }}<span class="sr">:</span> {{ item.label }}
        </button>
      </nav>
      <p
        v-if="!store.online"
        class="table-notice sub"
      >
        Changing the sheet needs a connection.
      </p>
      <fieldset
        :key="`${character.id} ${step.id}`"
        class="step-fields"
        :disabled="!store.online"
      >
        <legend class="sr">
          {{ step.label }}
        </legend>
        <CardStep
          v-if="step.id === 'card'"
          :character="character"
        >
          <BackgroundStep :character="character" />
        </CardStep>
        <template v-else-if="step.id === 'attributes'">
          <ValuesStep
            :character="character"
            kind="attribute"
          />
          <DerivedRows :character="character" />
        </template>
        <ValuesStep
          v-else-if="step.id === 'skills'"
          :character="character"
          kind="skill"
        />
        <EntriesStep
          v-else-if="step.id === 'abilities'"
          :character="character"
          kind="ability"
        />
        <EntriesStep
          v-else-if="step.id === 'items'"
          :character="character"
          kind="item"
        />
        <PoolsStep
          v-else
          :character="character"
        />
      </fieldset>
    </template>

    <template
      v-if="character"
      #action
    >
      <div class="step-buttons">
        <button
          type="button"
          class="btn line"
          @click="go(steps[at - 1]?.id)"
        >
          Back
        </button>
        <button
          type="button"
          class="btn primary"
          @click="next ? go(next.id) : finish()"
        >
          {{ next ? `Next: ${next.label}` : "Finish" }}
        </button>
      </div>
    </template>
  </TableScreen>
</template>

<style>
.build-steps {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(7rem, 100%), 1fr));
  gap: var(--space-1);
  padding-top: var(--space-3);
}
.build-steps button {
  min-width: var(--touch-min);
  min-height: 3rem;
  padding: 0 var(--space-2);
  background: none;
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-control);
  font-weight: 700;
}
.build-steps button[aria-current="step"] {
  border-color: var(--rule-strong);
  border-top: 6px solid var(--ink);
  color: var(--ink);
}
.step-fields {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  margin: 0;
  padding: var(--space-3) 0 0;
  border: 0;
  overflow-wrap: anywhere;
}
.step-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  overflow-wrap: break-word;
}
/* Side by side while each keeps its words whole, else one below the other. */
.step-buttons > :first-child {
  flex: 1 1 5rem;
}
.step-buttons > :last-child {
  flex: 2 1 10rem;
}
.add-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2);
}
.add-row .field {
  flex: 1 1 8rem;
}
.sheet-entry {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
.sheet-entry-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
}
</style>
