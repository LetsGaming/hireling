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
        <span class="title-name">{{ character.name }}</span><span class="sr">, settings</span>
        <AppIcon
          name="go"
          :size="16"
        />
      </RouterLink>
    </template>

    <template v-if="character">
      <!-- Above the pools, and the entry's width is held open: nothing here shifts them when it appears. -->
      <section
        class="sheet-strip"
        aria-labelledby="conditions"
      >
        <h2
          id="conditions"
          class="sr"
        >
          Conditions
        </h2>
        <ConditionChips
          :conditions="character.conditions ?? []"
          :target="target"
          @add="adding = true"
        />
        <div class="known-slot">
          <button
            v-if="store.view?.facts.length"
            type="button"
            class="known"
            @click="store.read(true)"
          >
            <span>What you know</span> <b>{{ store.view.facts.length }}</b>
          </button>
        </div>
      </section>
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
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 2.75rem;
  min-height: 2.75rem;
  padding-block: 7px;
  margin-block: -7px;
  color: inherit;
  text-decoration: none;
  overflow-wrap: anywhere;
}
.title-link .icon {
  flex: none;
}
.title-name {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  min-width: 0;
}
.sheet-strip {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
.sheet-strip .chips {
  flex: 1;
  min-width: 0;
}
.sheet-strip .chip {
  min-height: 2.75rem;
  min-width: 2.75rem;
  padding: 0 10px;
  text-align: left;
  font-size: 1rem;
}
/* A long free text is cut after two lines here; screen readers get all of it. */
.sheet-strip .chip-text {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  line-height: 1.15;
}
.known-slot {
  flex: 0 0 5rem;
  display: flex;
  min-height: 2.75rem;
}
.known {
  flex: 1;
  min-width: 2.75rem;
  padding: 0;
  font-weight: 700;
  line-height: 1.15;
  background: var(--paper-raised);
  border: 2px solid var(--party);
  border-radius: var(--radius-control);
  overflow-wrap: anywhere;
}
@media (max-width: 19em) {
  .sheet-strip {
    flex-wrap: wrap;
  }
  .sheet-strip .chips {
    flex-basis: 100%;
  }
}
</style>
