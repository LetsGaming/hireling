<script setup lang="ts">
import type { Target } from "@hireling/shared";
import { computed, ref } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import ConditionChips from "../ConditionChips.vue";
import ConditionPanel from "../ConditionPanel.vue";
import PoolBlock from "../PoolBlock.vue";
import SheetDetails from "../SheetDetails.vue";
import TableScreen from "../TableScreen.vue";
import { useSession } from "../session";
import { poolItems, tagline } from "../sheet";

const store = useSession();
const adding = ref(false);

const character = computed(() => store.view?.characters.find((c) => c.mine));
const target = computed<Target>(() => ({ kind: "character", id: character.value?.id ?? "" }));

const own = computed(() =>
  store.definition && character.value
    ? poolItems(store.definition, character.value.pools, {
        scopes: ["entity"],
        owner: character.value.id,
        changed: store.last?.pools ?? [],
      })
    : [],
);
const party = computed(() =>
  store.definition && store.view
    ? poolItems(store.definition, store.view.sharedPools, {
        scopes: ["party"],
        owner: "shared",
        changed: store.last?.pools ?? [],
        locked: !store.online,
      })
    : [],
);
</script>

<template>
  <TableScreen
    :title="character?.name ?? 'Your sheet'"
    :subtitle="character ? tagline(store.definition, character) || undefined : undefined"
    current="sheet"
  >
    <template
      v-if="character"
      #title
    >
      <RouterLink
        class="title-link"
        to="/settings"
      >
        {{ character.name }}<span class="sr">, settings</span>
        <AppIcon
          name="go"
          :size="16"
        />
      </RouterLink>
    </template>

    <template v-if="character">
      <!-- Always the same height, so that a reveal never moves the pools. -->
      <button
        type="button"
        class="known-row"
        :disabled="!store.view?.facts.length"
        @click="store.read(true)"
      >
        <span>What you know</span>
        <span class="sub">{{ store.view?.facts.length || "Nothing yet" }}<AppIcon
          v-if="store.view?.facts.length"
          name="go"
          :size="16"
        /></span>
      </button>
      <div>
        <PoolBlock
          :rows="own"
          :target="target"
        />
        <PoolBlock
          v-if="party.length"
          :rows="party"
          :target="{ kind: 'shared' }"
        />
      </div>
      <section
        class="section"
        aria-labelledby="conditions"
      >
        <h2 id="conditions">
          Conditions
        </h2>
        <ConditionChips
          :conditions="character.conditions ?? []"
          :target="target"
          @add="adding = true"
        />
      </section>
      <SheetDetails
        :character="character"
        label="Abilities, items and background"
      />
    </template>
    <p
      v-else
      class="table-notice"
    >
      This phone holds no character.
      <RouterLink to="/claim">
        Choose one
      </RouterLink>
    </p>

    <template
      v-if="adding"
      #overlay
    >
      <ConditionPanel
        title="Add a condition"
        :targets="[target]"
        @close="adding = false"
      />
    </template>
  </TableScreen>
</template>

<style>
.title-link {
  position: relative;
  z-index: 1;
  display: inline-block;
  min-width: 2.75rem;
  min-height: 2.75rem;
  padding-block: 7px;
  margin-block: -7px;
  color: inherit;
  text-decoration: none;
  overflow-wrap: anywhere;
}
.title-link .icon {
  display: inline;
  vertical-align: middle;
  margin-left: 6px;
}
.known-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  min-height: 3rem;
  padding: 0;
  text-align: left;
  background: none;
  border: 0;
  border-bottom: 1px solid var(--rule);
  font-weight: 700;
}
.known-row .sub {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 400;
}
</style>
