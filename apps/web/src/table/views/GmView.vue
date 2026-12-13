<script setup lang="ts">
import type { Target } from "@hireling/shared";
import { computed, ref } from "vue";
import { RouterLink } from "vue-router";
import GmSeal from "../../components/GmSeal.vue";
import ConditionChips from "../ConditionChips.vue";
import ConditionPanel from "../ConditionPanel.vue";
import PoolBlock from "../PoolBlock.vue";
import SheetDetails from "../SheetDetails.vue";
import TableScreen from "../TableScreen.vue";
import AddNpcForm from "../gm/AddNpcForm.vue";
import NpcRoster from "../gm/NpcRoster.vue";
import RevealPanel from "../gm/RevealPanel.vue";
import { useSession } from "../session";
import { playerName, poolItems } from "../sheet";

const store = useSession();
/** What the condition panel adds to. */
const adding = ref<Target[] | null>(null);

const characters = computed(() =>
  (store.view?.characters ?? []).map((character) => ({
    character,
    player: playerName(store.lobby, character.id),
    target: { kind: "character" as const, id: character.id },
    rows: store.definition
      ? poolItems(store.definition, character.pools, {
          scopes: ["entity"],
          owner: character.id,
          changed: store.last?.pools ?? [],
          locked: !store.online,
        })
      : [],
  })),
);

const shared = computed(() =>
  store.definition && store.view
    ? poolItems(store.definition, store.view.sharedPools, {
        scopes: ["party", "gm"],
        owner: "shared",
        changed: store.last?.pools ?? [],
        locked: !store.online,
      })
    : [],
);

const subtitle = computed(() => {
  const code = store.lobby?.campaign.roomCode;
  return code ? `GM seat. Room code ${code}` : "GM seat";
});
</script>

<template>
  <TableScreen
    :title="store.lobby?.campaign.name ?? 'Table'"
    :subtitle="subtitle"
    :anchor-bottom="false"
    wide
  >
    <template #actions>
      <RouterLink
        class="link"
        to="/settings"
      >
        Settings
      </RouterLink>
    </template>

    <div class="gm-grid">
      <div class="gm-column">
        <section
          class="gm-panel"
          aria-labelledby="scene"
        >
          <div class="gm-head">
            <h2 id="scene">
              The scene
            </h2>
            <GmSeal />
          </div>
          <NpcRoster @condition="(targets) => (adding = targets)" />
          <h3>Add to the scene</h3>
          <AddNpcForm />
        </section>
        <section
          class="gm-panel"
          aria-labelledby="party"
        >
          <h2 id="party">
            Characters
          </h2>
          <p
            v-if="!characters.length"
            class="sub"
          >
            Nobody has joined yet. Players join with the room code {{ store.lobby?.campaign.roomCode }}.
          </p>
          <ul>
            <li
              v-for="{ character, player, target, rows } in characters"
              :key="character.id"
              class="gm-character"
            >
              <h3>{{ character.name }}</h3>
              <p class="sub">
                {{ player ? `${player}, on a phone` : "Not on a phone" }}
              </p>
              <PoolBlock
                :rows="rows"
                :target="target"
              />
              <ConditionChips
                :conditions="character.conditions ?? []"
                :target="target"
                :who="character.name"
                @add="adding = [target]"
              />
              <SheetDetails
                :character="character"
                :label="`${character.name}'s sheet`"
              />
            </li>
          </ul>
        </section>
      </div>
      <div class="gm-column">
        <section
          class="gm-panel"
          aria-labelledby="shared"
        >
          <h2 id="shared">
            Shared pools
          </h2>
          <PoolBlock
            :rows="shared"
            :target="{ kind: 'shared' }"
          />
        </section>
        <section
          class="gm-panel"
          aria-labelledby="reveal"
        >
          <h2 id="reveal">
            Reveal
          </h2>
          <RevealPanel />
        </section>
      </div>
    </div>

    <template
      v-if="adding"
      #overlay
    >
      <ConditionPanel
        :title="adding.length > 1 ? `Condition on ${adding.length}` : 'Add a condition'"
        :targets="adding"
        @close="adding = null"
      />
    </template>
  </TableScreen>
</template>

<style>
.gm-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: var(--space-4);
  padding-block: var(--space-4);
  overflow-wrap: anywhere;
}
@media (min-width: 53.75em) {
  .gm-grid {
    grid-template-columns: minmax(0, 1fr) minmax(0, 22rem);
    gap: var(--space-6);
  }
}
.gm-column {
  display: grid;
  gap: var(--space-4);
  min-width: 0;
}
.gm-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  padding: var(--space-3);
  background: var(--paper-raised);
  border: 1px solid var(--rule);
  border-radius: var(--radius-sheet);
}
.gm-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
}
.gm-panel h3 {
  margin-top: var(--space-2);
}
.gm-character {
  padding-bottom: var(--space-3);
}
.gm-panel .pool.changed {
  background: var(--paper-sunken);
}
</style>
