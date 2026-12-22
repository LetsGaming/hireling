<script setup lang="ts">
import type { Target } from "@hireling/shared";
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import GmSeal from "../../components/GmSeal.vue";
import TabBar from "../../components/TabBar.vue";
import ConditionPanel from "../ConditionPanel.vue";
import DeclarePanel from "../DeclarePanel.vue";
import PoolBlock from "../PoolBlock.vue";
import TableScreen from "../TableScreen.vue";
import GmActions from "../gm/GmActions.vue";
import GmCharacter from "../gm/GmCharacter.vue";
import InvitePanel from "../InvitePanel.vue";
import NpcRoster from "../gm/NpcRoster.vue";
import RevealPanel from "../gm/RevealPanel.vue";
import TestList from "../gm/TestList.vue";
import { COLUMNS, DOCKED, gmScreen } from "../gm/screen";
import SceneCard from "../SceneCard.vue";
import ZonesPanel from "../ZonesPanel.vue";
import { jumpTo } from "../focus";
import { useAdventure } from "../useAdventure";
import { coversTable, sessionAction } from "../running";
import { useMedia } from "../media";
import { useSession } from "../session";
import { device } from "../device";
import { playerName, poolItems } from "../sheet";

const store = useSession();
const route = useRoute();
const { adventure } = useAdventure();
/** Where the header has room for the last change and stays in view. */
const roomy = useMedia("(min-width: 53.75em) and (min-height: 40em)");
/** What the condition panel adds to. */
const adding = ref<Target[] | null>(null);
const declaring = ref(false);
const columns = useMedia(COLUMNS);
const docked = useMedia(DOCKED);
/** A window wide enough for the party to have a column of its own. */
const spacious = useMedia("(min-width: 120em) and (min-height: 40em)");
/** While enemies are ticked, their bar stands in the dock in place of the actions. */
const ticked = ref(0);
const picked = ref<string[]>([]);
const enemies = computed(() => store.view?.npcs ?? []);
const allPicked = computed(() => enemies.value.every((npc) => picked.value.includes(npc.id)));
const pickAll = () => (picked.value = allPicked.value ? [] : enemies.value.map((npc) => npc.id));

const TABS = [
  { id: "enemies", label: "Enemies" },
  { id: "characters", label: "Characters" },
  { id: "tools", label: "Tools" },
] as const;
const tabs = computed(() => {
  const open = store.view?.tests.filter((test) => !test.outcome).length ?? 0;
  return TABS.map((tab, at) => ({
    ...tab,
    key: device.keys ? String(at + 1) : undefined,
    waiting: tab.id === "tools" ? { count: open, what: open === 1 ? "open test" : "open tests" } : undefined,
  }));
});

/** The tab that holds each heading a link or a jump may name. */
const TAB_OF: Record<string, string> = {
  enemies: "enemies",
  party: "characters",
  tests: "tools",
  shared: "tools",
  reveal: "tools",
  table: "tools",
};

const characters = computed(() =>
  (store.view?.characters ?? []).map((character) => ({
    character,
    player: playerName(store.lobby, character.id),
    // A view from before the server said who is connected says nothing of it.
    away: Boolean(store.view?.connected && character.seat && !store.view.connected.includes(character.seat)),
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
/** Those with a player first: they are the ones at the table. */
const cards = computed(() => [...characters.value.filter((c) => c.player), ...characters.value.filter((c) => !c.player)]);

function toggle(id: string) {
  gmScreen.open = gmScreen.open.includes(id) ? gmScreen.open.filter((o) => o !== id) : [...gmScreen.open, id];
}

const listed = computed(() => cards.value.map((c) => c.character.id));
const allOpen = computed(() => listed.value.every((id) => gmScreen.open.includes(id)));
const toggleAll = () => (gmScreen.open = allOpen.value ? [] : listed.value);

const router = useRouter();
/** The invitation covers the screen. */
const inviting = ref(false);
const declarable = computed(
  () => Boolean(store.definition?.testCategories.length) && store.online && Boolean(store.view?.characters.length),
);

/** D declares, A adds enemies, 1 to 3 change the tab where there are tabs. While enemies are ticked the digits are their amounts. */
function keys(event: KeyboardEvent) {
  const target = event.target as HTMLInputElement;
  if (!device.keys || event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (/^(TEXTAREA|SELECT)$/.test(target.tagName) || (target.tagName === "INPUT" && target.type !== "checkbox")) return;
  if (adding.value || declaring.value || store.reading || store.reminding) return;
  if (inviting.value || coversTable(store.view?.session)) return;
  const key = event.key.toLowerCase();
  const tab = columns.value ? undefined : TABS[Number(key) - 1];
  if (tab && !(ticked.value && gmScreen.tab === "enemies")) gmScreen.tab = tab.id;
  else if (key === "d" && declarable.value) declaring.value = true;
  else if (key === "a") void router.push("/enemies/add");
  else return;
  event.preventDefault();
}
onMounted(() => window.addEventListener("keydown", keys));
onUnmounted(() => window.removeEventListener("keydown", keys));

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

watch(
  () => store.lobby?.campaign.roomCode,
  (code) => {
    if (!code || code === gmScreen.campaign) return;
    if (gmScreen.campaign) Object.assign(gmScreen, { tab: "enemies", open: [], reveal: false, seen: false });
    gmScreen.campaign = code;
  },
  { immediate: true },
);

/** In a column of its own the party is shown open, once: after that the cards are as the GM leaves them. */
watch(
  () => Boolean(store.view && store.lobby),
  (known) => {
    if (!known || gmScreen.seen) return;
    gmScreen.seen = true;
    if (spacious.value) gmScreen.open = characters.value.map((c) => c.character.id);
  },
  { immediate: true },
);

/** While nobody has joined, the invitation is what the GM needs first. */
const nobody = computed(() => !characters.value.some((c) => c.player));
const seats = computed(() =>
  characters.value.map((c) => ({ id: c.character.id, name: c.character.name, player: c.player ?? null, away: c.away })),
);
const seated = computed(() => seats.value.filter((seat) => seat.player).length);
/** The one filled button of the table: the next useful step. */
const lead = computed(() => {
  if (nobody.value) return "invite";
  return store.view?.scenes.some((scene) => scene.current) ? "test" : "scene";
});
const openTests = computed(() => store.view?.tests.some((test) => !test.outcome) ?? false);

watch(
  [() => Boolean(store.view && store.definition), () => route.hash],
  ([known]) => {
    const part = route.hash.slice(1);
    const tab = TAB_OF[part];
    if (!known || !tab) return;
    gmScreen.tab = tab;
    if (part === "reveal") gmScreen.reveal = true;
    if (part === "table") inviting.value = true;
    void nextTick(() => jumpTo(part));
  },
  { immediate: true },
);

const subtitle = computed(() => {
  const code = store.lobby?.campaign.roomCode;
  const session = store.view?.session;
  const state = { open: "", paused: " paused", ended: " ended" }[session?.status ?? "open"];
  const seat = session ? `Session ${session.number}${state}, GM` : "GM seat";
  return code ? `${seat}. Room code ${code}` : seat;
});

/** What a tab panel says of itself, which columns side by side have no use for. */
const panel = (id: string) =>
  columns.value ? {} : { role: "tabpanel", "aria-labelledby": `tab-${id}` };
const shown = (id: string) => columns.value || gmScreen.tab === id;

const opened = (event: Event) => (event.target as HTMLDetailsElement).open;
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
    <div
      id="join-first"
      class="gm-first"
    />
    <div class="gm-top panel">
      <section
        data-part="scene"
        class="gm-panel"
        aria-labelledby="scene"
      >
        <SceneCard :lead="lead === 'scene'">
          <RouterLink
            v-if="adventure"
            class="link"
            to="/adventure"
          >
            Adventure
          </RouterLink>
        </SceneCard>
      </section>
      <!-- Pausing or ending the session is in the menu; a wide screen keeps it beside the actions. -->
      <GmActions
        v-if="roomy"
        :lead="lead === 'test'"
        @declare="declaring = true"
      >
        <RouterLink
          v-if="!columns"
          class="link"
          to="/session"
        >
          <AppIcon
            name="clock"
            :size="18"
          />{{ sessionAction[store.view?.session.status ?? "open"] }}
        </RouterLink>
      </GmActions>
      <section
        v-if="columns && openTests"
        data-part="open-tests"
        class="gm-panel gm-open-tests"
        aria-label="Open tests"
      >
        <TestList part="open" />
      </section>
    </div>
    <TabBar
      v-if="!columns"
      v-model="gmScreen.tab"
      :tabs="tabs"
      label="Table"
    />

    <div
      class="gm-board"
      :class="{ columns }"
    >
      <div
        v-show="shown('enemies')"
        id="panel-enemies"
        class="gm-grid"
        v-bind="panel('enemies')"
      >
        <section
          data-part="enemies"
          class="gm-panel panel"
          aria-labelledby="enemies"
        >
          <div class="gm-head">
            <h2
              id="enemies"
              tabindex="-1"
            >
              Enemies
            </h2>
            <button
              v-if="enemies.length > 1"
              type="button"
              class="link select-all"
              @click="pickAll"
            >
              {{ allPicked ? "Select none" : "Select all" }}
            </button>
            <span
              v-if="!store.online"
              class="sr"
            >Changes need a connection.</span>
            <!-- A phone has one line for the heading: the short form keeps the enemies above the dock. -->
            <GmSeal :label="roomy ? 'Pools and conditions: GM only' : 'GM only'" />
          </div>
          <NpcRoster
            v-model:selected="picked"
            @condition="(targets) => (adding = targets)"
            @ticked="(count) => (ticked = count)"
          />
        </section>
        <div class="gm-column">
          <Teleport
            to="#gm-side-zones"
            defer
            :disabled="!columns"
          >
            <ZonesPanel class="panel" />
          </Teleport>
        </div>
      </div>

      <div class="gm-rail">
        <div
          id="gm-side-first"
          class="gm-side"
        />
        <div
          v-show="shown('characters')"
          id="panel-characters"
          class="gm-characters panel"
          v-bind="panel('characters')"
        >
          <h2
            id="party"
            :class="{ sr: !columns }"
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
          <button
            v-if="listed.length > 1"
            type="button"
            class="link gm-all"
            @click="toggleAll"
          >
            {{ allOpen ? "Close all" : "Open all" }}
          </button>
          <ul
            v-if="cards.length"
            class="gm-cards"
          >
            <GmCharacter
              v-for="{ character, player, away, target, rows } in cards"
              :key="character.id"
              :character="character"
              :player="player"
              :away="Boolean(player) && away"
              :target="target"
              :rows="rows"
              :open="gmScreen.open.includes(character.id)"
              @toggle="toggle(character.id)"
              @condition="adding = [target]"
            />
          </ul>
        </div>

        <div
          v-show="shown('tools')"
          id="panel-tools"
          class="gm-grid tools"
          v-bind="panel('tools')"
        >
          <div class="gm-column">
            <section
              v-if="store.definition?.testCategories.length"
              data-part="tests"
              class="gm-panel panel"
              aria-labelledby="tests"
            >
              <h2
                id="tests"
                tabindex="-1"
              >
                Tests
              </h2>
              <TestList :part="columns ? 'done' : undefined" />
            </section>
            <section
              data-part="shared-pools"
              class="gm-panel setup panel"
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
          </div>
          <div class="gm-column">
            <section
              data-part="reveal"
              class="gm-panel setup panel"
              aria-labelledby="reveal"
            >
              <details
                class="gm-fold"
                :open="gmScreen.reveal"
                @toggle="gmScreen.reveal = opened($event)"
              >
                <summary>
                  <h2
                    id="reveal"
                    tabindex="-1"
                  >
                    Reveal facts
                  </h2>
                </summary>
                <RevealPanel :adventure="adventure" />
              </details>
            </section>
            <!-- After revealing: the places are a long list, one choice for each character. -->
            <div
              id="gm-side-zones"
              class="gm-side"
            />
            <!-- While nobody has joined, the invitation is what the GM needs first. A laptop has it in the header afterwards. -->
            <Teleport
              :to="columns ? '#gm-side-first' : '#join-first'"
              defer
              :disabled="!nobody"
            >
              <section
                v-if="nobody || !roomy"
                data-part="codes"
                class="gm-panel setup panel"
                aria-labelledby="table"
              >
                <h2
                  id="table"
                  tabindex="-1"
                >
                  Players
                </h2>
                <p class="sub">
                  {{ nobody ? "Nobody has joined yet." : `${seated} of ${seats.length} characters have a player.` }}
                </p>
                <button
                  type="button"
                  class="btn gm-invite"
                  :class="nobody ? 'primary' : 'line'"
                  @click="inviting = true"
                >
                  <AppIcon
                    name="people"
                    :size="18"
                  />Invite players
                </button>
              </section>
            </Teleport>
            <section
              data-part="saved"
              class="gm-panel panel"
              aria-labelledby="saved-names"
            >
              <h2 id="saved-names">
                Names to use again
              </h2>
              <RouterLink
                class="btn line"
                to="/saved"
              >
                <AppIcon
                  name="paper"
                  :size="18"
                />Saved names
              </RouterLink>
            </section>
          </div>
        </div>
      </div>
    </div>
    <template
      v-if="inviting && store.lobby"
      #cover
    >
      <InvitePanel
        :code="store.lobby.campaign.roomCode"
        :seats="seats"
        @close="inviting = false"
      />
    </template>

    <template
      v-if="roomy && !nobody"
      #actions
    >
      <button
        type="button"
        class="btn line gm-invite"
        @click="inviting = true"
      >
        <AppIcon
          name="people"
          :size="18"
        />Invite players
      </button>
    </template>
    <template
      v-if="!roomy"
      #action
    >
      <!-- One cell for both, as high as the higher of them, on every tab: neither ticking a row nor changing the tab moves the actions. -->
      <div
        class="gm-foot"
        :class="{ tall: docked }"
      >
        <GmActions
          :lead="lead === 'test'"
          :class="{ 'gm-behind': docked && ticked && gmScreen.tab === 'enemies' }"
          @declare="declaring = true"
        />
        <div
          v-show="gmScreen.tab === 'enemies'"
          id="gm-foot-hit"
        />
      </div>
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
/* The scene with what is done in it: the first panel of the table. */
.gm-top {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-block: var(--space-3);
  overflow-wrap: break-word;
}
.gm-top > .gm-panel {
  padding: 0;
}
/* A laptop has the actions beside the scene, which leaves the height to the lists. */
@media (min-width: 53.75em) and (min-height: 40em) {
  .gm-top {
    flex-flow: row wrap;
    align-items: center;
    column-gap: var(--space-4);
  }
  .gm-top > .gm-panel {
    flex: 1 1 24rem;
  }
}
.gm-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: var(--space-4);
  padding-block: var(--space-3) var(--space-4);
  overflow-wrap: break-word;
}
@media (min-width: 53.75em) {
  .gm-grid {
    grid-template-columns: minmax(0, 1fr) minmax(0, 19rem);
    gap: var(--space-6);
  }
  /* What is read at length gets the wide column. */
  .gm-grid.tools {
    grid-template-columns: minmax(0, 19rem) minmax(0, 1fr);
  }
}
/* Without columns the rail is no box: its parts are tab panels of the board. */
.gm-rail {
  display: contents;
}
.gm-invite {
  align-self: flex-start;
}
/* As high as the tools beside it, so that the header is as high as on every other screen. */
.screen-status > .gm-invite {
  align-self: center;
  min-height: 3rem;
}
/* The open tests are one line under the scene: what waits for an answer is seen without a scroll. */
.gm-top > .gm-open-tests {
  flex: 1 1 100%;
  flex-flow: row wrap;
  align-items: center;
  gap: var(--space-2) var(--space-6);
  padding: 0 0 0 var(--space-3);
  border-top: 0;
  border-left: 3px solid var(--ink);
}
.gm-open-tests .test-group,
.gm-open-tests .test-group > ul {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-4);
}
.gm-open-tests .outcomes {
  flex-wrap: nowrap;
}
.gm-open-tests .outcomes .btn {
  flex: none;
  min-height: 2.75rem;
  padding-inline: var(--space-3);
}
.gm-open-tests .declared {
  flex-direction: row;
  align-items: center;
  padding: 0;
  border: 0;
}
.gm-characters {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
/* "Open all" stands beside the heading, not on a line of its own. */
.gm-board.columns .gm-characters {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
}
.gm-board.columns .gm-characters > * {
  grid-column: 1 / -1;
}
.gm-board.columns .gm-characters > h2 {
  grid-column: 1;
}
.gm-board.columns .gm-characters > .gm-all {
  grid-area: 1 / 2;
}
.gm-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
  align-items: start;
  gap: var(--space-2);
}
.gm-all {
  align-self: flex-end;
}
.gm-foot {
  display: grid;
  min-width: 0;
}
.gm-foot > * {
  grid-area: 1 / 1;
  align-self: end;
  min-width: 0;
}
.gm-behind {
  visibility: hidden;
}
/*
 * On a phone the cell is two rows of targets from the start, enemies or not and on every tab, and the actions fill
 * it, side by side. The dock is as high before the table arrives as after, and no empty band stands over the actions.
 */
.gm-foot.tall {
  min-height: calc(6.25rem + var(--space-2));
}
.gm-foot.tall > .gm-actions {
  align-items: stretch;
  align-self: stretch;
}
.gm-foot.tall > .gm-actions > * {
  flex: 1 1 8rem;
}
/* The empty part of the bar's cell lets the actions under it be pressed. */
#gm-foot-hit {
  pointer-events: none;
}
#gm-foot-hit > * {
  pointer-events: auto;
}
.gm-side:empty {
  display: none;
}
.gm-side {
  display: grid;
  gap: var(--space-4);
  min-width: 0;
}
/*
 * A dock with nothing to say paints only behind its action. The rest of the foot shows the list, and
 * a touch there reaches the list.
 */
.screen:has(.gm-board) .screen-foot:has(.strip.empty) {
  background: transparent;
  pointer-events: none;
}
.screen:has(.gm-board) .screen-foot:has(.strip.empty) :is(.dock-action, .over, .dockwrap + div) {
  pointer-events: auto;
}
.gm-first:not(:empty) {
  padding-top: var(--space-3);
}
.gm-panel h2 {
  scroll-margin-top: 8rem;
}
.gm-fold > summary {
  min-height: 3rem;
  padding: var(--space-2) 0;
  cursor: pointer;
}
.gm-fold > summary h2 {
  display: inline;
}
.gm-fold[open] > :not(summary) {
  margin-bottom: var(--space-3);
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
}
.gm-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
}
/* Beside the heading, without making its line taller. */
.gm-head .select-all {
  margin: -0.625rem auto -0.625rem 0;
}
.gm-panel h3 {
  margin-top: var(--space-2);
}
/* The enemies and a rail for the party and the tools, of the screen's height. The list and the rail scroll. */
.screen:has(.gm-board.columns) {
  height: 100dvh;
  min-height: 0;
}
.screen:has(.gm-board.columns) .screen-main {
  min-height: 0;
  padding-bottom: 0;
}
.screen:has(.gm-board.columns) .screen-main::after {
  display: none;
}
/* A slip or a panel lies over the column of tools, not over the enemies and their bar. */
.screen:has(.gm-board.columns) .over {
  left: auto;
  width: 26rem;
}
.screen-main > .gm-board.columns {
  flex: 1;
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  min-height: 0;
}
/* A laptop has the scene at the left of its panel, and what is done in it at the right: the actions, and under them what waits for an answer. */
.screen:has(.gm-board.columns) .gm-top {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: var(--space-2) var(--space-6);
  margin-block: var(--space-4);
}
.screen:has(.gm-board.columns) .gm-top > [data-part="scene"] {
  grid-row: 1 / 3;
}
.screen:has(.gm-board.columns) .gm-top > .gm-actions {
  grid-column: 2;
  justify-content: flex-end;
}
.screen:has(.gm-board.columns) .gm-top > .gm-open-tests {
  grid-column: 2;
  justify-self: end;
  max-width: 34rem;
}
.screen-main > .gm-board.columns {
  gap: var(--space-4);
  padding-bottom: var(--space-4);
}
.gm-board.columns > * {
  /* What is hidden for screen readers stays inside its column, not below the page. */
  position: relative;
  min-height: 0;
}
.gm-board.columns > .gm-rail,
.gm-board.columns #panel-tools {
  gap: var(--space-4);
}
/* Every column starts at one height. */
.gm-board.columns .gm-grid {
  padding-block: 0;
}
.gm-board.columns > #panel-enemies {
  display: flex;
  flex-direction: column;
  align-items: stretch;
}
.gm-board.columns > #panel-enemies > .gm-column {
  display: none;
}
/* The enemies' panel is as high as its list, and no higher than the column: then the list scrolls. */
.gm-board.columns [data-part="enemies"] {
  flex: 0 1 auto;
  min-height: 0;
}
.gm-board.columns .npcs {
  flex: 1;
  min-height: 0;
}
.gm-board.columns .npcs > ul {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
.gm-board.columns .npcs > .hit-bar {
  position: static;
  flex: none;
}
.gm-board.columns > .gm-rail {
  display: flex;
  flex-direction: column;
  overflow-y: auto;
}
.gm-board.columns > .gm-rail > * {
  flex: none;
}
.gm-board.columns #panel-tools {
  display: flex;
  flex-direction: column;
  /* Every panel of the rail is as wide as the rail, whatever it holds. */
  align-items: stretch;
}
/* A wide window has a column for each: the enemies, the party and the tools. */
@media (min-width: 120em) {
  .screen-main > .gm-board.columns {
    grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
  }
  .gm-board.columns > .gm-rail {
    display: contents;
  }
  .gm-board.columns > #panel-enemies {
    grid-row: 1 / 3;
  }
  .gm-board.columns #gm-side-first {
    grid-area: 1 / 2;
  }
  /* With nothing above it the party starts where the other columns start. */
  .gm-board.columns:has(#gm-side-first:empty) #panel-characters {
    grid-row: 1 / 3;
  }
  .gm-board.columns #panel-characters {
    grid-area: 2 / 2;
    align-self: start;
    max-height: 100%;
    overflow-y: auto;
  }
  .gm-board.columns #panel-tools {
    grid-area: 1 / 3 / 3;
    min-height: 0;
    overflow-y: auto;
  }
}
/* The damage bar takes two rows of targets and a line, and leaves the rest to the enemies. */
.gm-board.columns .hit-bar {
  gap: var(--space-1);
  padding: var(--space-1) 0 0;
}
.gm-board.columns .hit-bar > .btn {
  min-height: 2.75rem;
}
.gm-board.columns .hit-bar .num-btn,
.gm-board.columns .hit-bar .amounts .other input {
  min-height: 2.75rem;
}
.gm-board.columns .gm-panel h2 {
  scroll-margin-top: 0;
}
/* A short phone shows the first enemy without scrolling. */
@media (max-width: 40em) {
  .gm-top {
    margin-block: var(--space-2);
  }
  .gm-grid {
    padding-top: var(--space-2);
  }
  .gm-panel {
    gap: var(--space-2);
  }
}
</style>
