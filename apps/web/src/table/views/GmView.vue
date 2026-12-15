<script setup lang="ts">
import type { Target } from "@hireling/shared";
import { computed, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import GmSeal from "../../components/GmSeal.vue";
import ConditionChips from "../ConditionChips.vue";
import ConditionPanel from "../ConditionPanel.vue";
import DeclarePanel from "../DeclarePanel.vue";
import JoinCode from "../JoinCode.vue";
import PoolBlock from "../PoolBlock.vue";
import SheetDetails from "../SheetDetails.vue";
import TableScreen from "../TableScreen.vue";
import NpcRoster from "../gm/NpcRoster.vue";
import RevealPanel from "../gm/RevealPanel.vue";
import TestList from "../gm/TestList.vue";
import SceneCard from "../SceneCard.vue";
import ZonesPanel from "../ZonesPanel.vue";
import { jumpTo } from "../focus";
import { useAdventure } from "../useAdventure";
import { sessionAction } from "../running";
import { useMedia } from "../media";
import { useSession } from "../session";
import { playerName, poolItems } from "../sheet";

const store = useSession();
const { adventure } = useAdventure();
/** Where the header has room for the last change and stays in view. */
const roomy = useMedia("(min-width: 53.75em) and (min-height: 40em)");
/** What the condition panel adds to. */
const adding = ref<Target[] | null>(null);
const declaring = ref(false);
/** While enemies are ticked, their bar above the dock is the action. */
const ticked = ref(0);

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
          level: 4,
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
        level: 3,
      })
    : [],
);

/** Decided once, when the table is first known, and the GM's from then on. */
const nobody = computed(() => !characters.value.some((c) => c.player));
const qrOpen = ref<boolean | null>(null);
watch(
  () => Boolean(store.view && store.lobby),
  (known) => {
    if (known && qrOpen.value === null) qrOpen.value = nobody.value;
  },
  { immediate: true },
);

/** Everything the GM has is on this screen or one tap from it. */
const parts = computed(() => [
  { id: "enemies", label: "Enemies" },
  { id: "party", label: "Characters" },
  ...(store.definition?.testCategories.length ? [{ id: "tests", label: "Tests" }] : []),
  { id: "shared", label: "Shared pools" },
  { id: "reveal", label: "Reveal" },
  { id: "table", label: "Join code" },
]);

const subtitle = computed(() => {
  const code = store.lobby?.campaign.roomCode;
  const session = store.view?.session;
  const state = { open: "", paused: " paused", ended: " ended" }[session?.status ?? "open"];
  const seat = session ? `Session ${session.number}${state}, GM` : "GM seat";
  return code ? `${seat}. Room code ${code}` : seat;
});
</script>

<template>
  <TableScreen
    :title="store.lobby?.campaign.name ?? 'Table'"
    :subtitle="subtitle"
    current="table"
    home
    :anchor-bottom="false"
    wide
    :strip-in-head="roomy"
  >
    <nav
      class="gm-jump"
      aria-label="On this screen"
    >
      <a
        v-for="part in parts"
        :key="part.id"
        class="link"
        :href="`#${part.id}`"
        @click.prevent="jumpTo(part.id)"
      >
        {{ part.label }}
      </a>
      <RouterLink
        v-if="roomy"
        class="link"
        to="/session"
      >
        <AppIcon
          name="clock"
          :size="18"
        />{{ sessionAction[store.view?.session.status ?? "open"] }}
      </RouterLink>
    </nav>
    <div
      id="join-first"
      class="gm-first"
    />
    <div class="gm-grid">
      <div class="gm-column">
        <section
          class="gm-panel"
          aria-labelledby="scene"
        >
          <SceneCard />
          <div class="gm-head">
            <h3
              id="enemies"
              tabindex="-1"
            >
              Enemies
            </h3>
            <span
              v-if="!store.online"
              class="sub"
            >Changes need a connection.</span>
            <GmSeal />
          </div>
          <NpcRoster
            @condition="(targets) => (adding = targets)"
            @ticked="(count) => (ticked = count)"
          />
          <RouterLink
            v-if="roomy"
            class="btn line"
            to="/enemies/add"
          >
            <AppIcon
              name="plus"
              :size="18"
            />Add enemies
          </RouterLink>
          <RouterLink
            class="btn line"
            to="/saved"
          >
            <AppIcon
              name="paper"
              :size="18"
            />Saved
          </RouterLink>
          <RouterLink
            v-if="adventure"
            class="btn line"
            to="/adventure"
          >
            <AppIcon
              name="book"
              :size="18"
            />Adventure
          </RouterLink>
          <!-- Below the enemies, so that a short phone still opens on them. -->
          <ZonesPanel />
        </section>
      </div>
      <div class="gm-column">
        <section
          class="gm-panel"
          aria-labelledby="party"
        >
          <h2
            id="party"
            tabindex="-1"
          >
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
                {{ player ? `${player}, on a phone` : "Not on a phone yet" }}
              </p>
              <RouterLink
                class="link"
                :to="{ path: '/edit', query: { character: character.id } }"
              >
                Change {{ character.name }}'s sheet and reminders
              </RouterLink>
              <PoolBlock
                :rows="rows"
                :target="target"
                :who="character.name"
              />
              <ConditionChips
                :conditions="character.conditions ?? []"
                :target="target"
                :who="character.name"
                @add="adding = [target]"
              />
              <SheetDetails
                :level="4"
                :character="character"
                :label="`${character.name}'s sheet`"
              />
            </li>
          </ul>
        </section>
        <section
          v-if="store.definition?.testCategories.length"
          class="gm-panel"
          aria-labelledby="tests"
        >
          <h2
            id="tests"
            tabindex="-1"
          >
            Tests
          </h2>
          <button
            type="button"
            class="btn line"
            :disabled="!store.online || !characters.length"
            @click="declaring = true"
          >
            Declare a test
          </button>
          <p
            v-if="!store.online"
            class="sub"
          >
            Declaring a test needs a connection.
          </p>
          <p
            v-else-if="!characters.length"
            class="sub"
          >
            Nobody has a character yet.
          </p>
          <TestList />
        </section>
        <section
          class="gm-panel setup"
          aria-labelledby="shared"
        >
          <h2
            id="shared"
            tabindex="-1"
          >
            Shared pools
          </h2>
          <PoolBlock
            :rows="shared"
            :target="{ kind: 'shared' }"
          />
        </section>
        <section
          class="gm-panel setup"
          aria-labelledby="reveal"
        >
          <h2
            id="reveal"
            tabindex="-1"
          >
            Reveal
          </h2>
          <RevealPanel :adventure="adventure" />
        </section>
        <!-- While nobody has joined, the code is what the GM needs first. -->
        <Teleport
          to="#join-first"
          defer
          :disabled="!nobody"
        >
          <section
            class="gm-panel setup"
            aria-labelledby="table"
          >
            <h2
              id="table"
              tabindex="-1"
            >
              Table
            </h2>
            <ul class="table-list">
              <li
                v-for="{ character, player } in characters"
                :key="character.id"
              >
                <span>{{ character.name }}</span>
                <span
                  class="tag"
                  :class="player ? 'tone-ink' : 'tone-plain'"
                ><AppIcon
                  :name="player ? 'ok' : 'paper'"
                  :size="16"
                />{{ player ? "On a phone" : "Not on a phone yet" }}</span>
              </li>
            </ul>
            <details
              v-if="store.lobby"
              class="details qr"
              :open="qrOpen === true"
              @toggle="qrOpen = ($event.target as HTMLDetailsElement).open"
            >
              <summary>Join by QR code</summary>
              <JoinCode :code="store.lobby.campaign.roomCode" />
            </details>
          </section>
        </Teleport>
      </div>
    </div>

    <!-- Pausing or ending the session is in the menu; the wide screen keeps it beside the jump links. -->
    <template
      v-if="!roomy && !ticked"
      #action
    >
      <RouterLink
        class="btn line"
        to="/enemies/add"
      >
        <AppIcon
          name="plus"
          :size="18"
        />Add enemies
      </RouterLink>
    </template>

    <template
      v-if="adding || declaring"
      #overlay
    >
      <DeclarePanel
        v-if="declaring"
        @close="declaring = false"
      />
      <ConditionPanel
        v-else-if="adding"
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
  overflow-wrap: break-word;
}
@media (min-width: 53.75em) {
  .gm-grid {
    grid-template-columns: minmax(0, 1fr) minmax(0, 22rem);
    gap: var(--space-6);
  }
}
.gm-first:not(:empty) {
  padding-top: var(--space-4);
}
.gm-panel h2,
#enemies {
  scroll-margin-top: 8rem;
}
.gm-jump {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  padding-top: var(--space-2);
  overflow-x: auto;
  border-bottom: 1px solid var(--rule);
}
.gm-jump .link {
  flex: none;
  padding-inline: var(--space-3);
  white-space: nowrap;
}
.table-list li {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
  min-height: 2.5rem;
  border-bottom: 1px solid var(--rule);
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
.gm-panel.setup {
  padding-inline: 0;
  background: none;
  border-width: 1px 0 0;
  border-radius: 0;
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
.gm-head h3 {
  margin: 0;
}
.gm-character {
  padding-bottom: var(--space-3);
}
.gm-panel .pool.changed {
  background: var(--paper-sunken);
}
/* A short phone shows the first enemy without scrolling. */
@media (max-width: 40em) {
  .gm-jump {
    padding-top: var(--space-2);
  }
  .gm-grid {
    padding-top: 0;
  }
  .gm-panel {
    gap: var(--space-2);
    padding-top: var(--space-2);
  }
}
</style>
