<script setup lang="ts">
import { computed } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import CardStep from "../build/CardStep.vue";
import EntriesStep from "../build/EntriesStep.vue";
import PoolsStep from "../build/PoolsStep.vue";
import ValuesStep from "../build/ValuesStep.vue";
import TableScreen from "../TableScreen.vue";
import { focusNextScreen } from "../focus";
import { useSession } from "../session";
import { skillsOf } from "../sheet";

const store = useSession();
const route = useRoute();
const router = useRouter();

const gm = computed(() => store.view?.me.kind === "gm");
/** A player changes their own sheet, whatever the address says. */
const character = computed(() =>
  store.view?.characters.find((c) => (gm.value ? c.id === route.query["character"] : c.mine)),
);

/** A step the system has nothing for is left out. */
const steps = computed(() => {
  const definition = store.definition;
  return [
    { id: "card", label: "Card", used: true },
    { id: "attributes", label: "Attributes", used: Boolean(definition?.attributes.length) },
    { id: "skills", label: "Skills", used: skillsOf(definition).length > 0 },
    { id: "abilities", label: "Abilities", used: true },
    { id: "items", label: "Items", used: true },
    { id: "pools", label: "Pools", used: Boolean(definition?.pools.some((p) => p.scope === "entity")) },
  ].filter((step) => step.used);
});
const at = computed(() => Math.max(0, steps.value.findIndex((step) => step.id === route.query["step"])));
const step = computed(() => steps.value[at.value] ?? { id: "card", label: "Card" });
const next = computed(() => steps.value[at.value + 1]);
const sheet = computed(() => (gm.value ? "/gm" : "/play"));

/** Without a step it leads to the sheet. */
function go(id: string | undefined) {
  focusNextScreen(router);
  void router.push(id ? { query: { ...route.query, step: id } } : sheet.value);
}

const subtitle = computed(() =>
  character.value
    ? `${character.value.name}. Step ${at.value + 1} of ${steps.value.length}. Saved as you go.`
    : undefined,
);
</script>

<template>
  <TableScreen
    :title="character ? step.label : 'Change the sheet'"
    :subtitle="subtitle"
    :anchor-bottom="false"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        :to="sheet"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">{{ gm ? "Back to the table" : "Back to sheet" }}</span>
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
          :aria-label="`Step ${index + 1}: ${item.label}`"
          @click="go(item.id)"
        >
          {{ index + 1 }}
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
        />
        <ValuesStep
          v-else-if="step.id === 'attributes'"
          :character="character"
          kind="attribute"
        />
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
          @click="go(next?.id)"
        >
          {{ next ? `Next: ${next.label}` : "Finish" }}
        </button>
      </div>
    </template>
  </TableScreen>
</template>

<style>
.build-steps {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  /* Six targets of full size fit a narrow phone only into part of the page margin. */
  margin-inline: calc(-1 * var(--space-2));
  padding-top: var(--space-3);
}
.build-steps button {
  flex: 1 1 0;
  min-width: var(--touch-min);
  min-height: 3rem;
  padding: 0;
  background: none;
  border: 2px solid var(--rule-strong);
  border-radius: var(--radius-control);
  font-weight: 700;
}
.build-steps button[aria-current="step"] {
  background: var(--ink);
  border-color: var(--ink);
  color: var(--paper);
  text-decoration: underline;
  text-underline-offset: 4px;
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
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
  gap: var(--space-2);
  overflow-wrap: anywhere;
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
