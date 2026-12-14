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
import AddNpcForm from "../gm/AddNpcForm.vue";
import NpcRoster from "../gm/NpcRoster.vue";
import RevealPanel from "../gm/RevealPanel.vue";
import TestList from "../gm/TestList.vue";
import SceneSwitcher from "../SceneSwitcher.vue";
import { useMedia } from "../media";
import { useSession } from "../session";
import { playerName, poolItems } from "../sheet";

const store = useSession();
/** Where the header has room for the last change and stays in view. */
const roomy = useMedia("(min-width: 53.75em) and (min-height: 40em)");
/** What the condition panel adds to. */
const adding = ref<Target[] | null>(null);
const declaring = ref(false);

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
const qrOpen = ref<boolean | null>(null);
watch(
  () => Boolean(store.view && store.lobby),
  (known) => {
    if (known && qrOpen.value === null) qrOpen.value = !characters.value.some((c) => c.player);
  },
  { immediate: true },
);

/** The sheet links sit below the scene, so the header offers a way down to them. */
function toCharacters() {
  const heading = document.getElementById("party");
  heading?.focus({ preventScroll: true });
  heading?.scrollIntoView();
}

const scene = computed(() => store.view?.scenes.find((s) => s.current)?.name);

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
    :strip-in-head="roomy"
  >
    <template #actions>
      <nav
        class="sections"
        aria-label="Sections"
      >
        <RouterLink to="/gm">
          Session
        </RouterLink>
        <RouterLink to="/settings">
          Settings
        </RouterLink>
        <button
          type="button"
          class="link"
          @click="toCharacters"
        >
          Sheets and reminders
        </button>
      </nav>
    </template>

    <div class="gm-grid">
      <div class="gm-column">
        <section
          class="gm-panel"
          aria-labelledby="scene"
        >
          <div class="gm-head">
            <h2 id="scene">
              {{ scene ?? "The scene" }}
            </h2>
            <span
              v-if="!store.online"
              class="sub"
            >Changes need a connection</span>
            <GmSeal />
          </div>
          <SceneSwitcher />
          <NpcRoster @condition="(targets) => (adding = targets)" />
          <h3>Add to the scene</h3>
          <AddNpcForm />
        </section>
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
                {{ player ? `${player}, on a phone` : "Not on a phone" }}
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
      </div>
      <div class="gm-column">
        <section
          v-if="store.definition?.testCategories.length"
          class="gm-panel"
          aria-labelledby="tests"
        >
          <h2 id="tests">
            Tests
          </h2>
          <button
            type="button"
            class="btn line"
            :disabled="!store.online || !characters.length"
            @click="declaring = true"
          >
            {{ store.online ? "Declare test" : "Declare test: needs a connection" }}
          </button>
          <TestList />
        </section>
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
        <section
          class="gm-panel"
          aria-labelledby="table"
        >
          <h2 id="table">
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
              />{{ player ? "On a phone" : "Not on a phone" }}</span>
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
      </div>
    </div>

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
  overflow-wrap: anywhere;
}
@media (min-width: 53.75em) {
  .gm-grid {
    grid-template-columns: minmax(0, 1fr) minmax(0, 22rem);
    gap: var(--space-6);
  }
}
.sections {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}
.sections a {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 3rem;
  min-width: 3rem;
  padding: 0 var(--space-3);
  color: var(--soot);
  text-decoration: none;
  border-bottom: 3px solid transparent;
}
.sections a[aria-current="page"] {
  color: var(--ink);
  border-bottom-color: var(--ink);
}
@media (forced-colors: active) {
  .sections a {
    border-color: Canvas;
  }
  .sections a[aria-current="page"] {
    border-color: Highlight;
  }
}
#party {
  scroll-margin-top: 8rem;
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
