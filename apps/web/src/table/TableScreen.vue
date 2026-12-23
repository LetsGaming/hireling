<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import AppIcon from "../components/AppIcon.vue";
import AppScreen from "../components/AppScreen.vue";
import BottomNav from "../components/BottomNav.vue";
import ReminderSlip from "../components/ReminderSlip.vue";
import ScreenDock from "../components/ScreenDock.vue";
import type { NavItem } from "../components/types";
import ChangeStrip from "./ChangeStrip.vue";
import DroppedNote from "./DroppedNote.vue";
import HeaderTools from "./HeaderTools.vue";
import { useGmPeek } from "./gmPeek";
import { LAPTOP, useMedia } from "./media";
import ReminderList from "./ReminderList.vue";
import ResultPanel from "./ResultPanel.vue";
import SessionChoices from "./SessionChoices.vue";
import SidePanel from "./SidePanel.vue";
import StartNext from "./StartNext.vue";
import { answer, slipFor } from "./reminders";
import { coversTable, mayRun, sessionSince, sessionState } from "./running";
import { useSession } from "./session";
import { arrival } from "../arrival";
import { testName } from "./tests";

const {
  title,
  subtitle = undefined,
  current = undefined,
  wide = false,
  anchorBottom = false,
  announcement = "",
  stripInHead = false,
  home = false,
  longTitle = false,
  quietSubtitle = false,
  pending = false,
  panel = false,
} = defineProps<{
  title: string;
  subtitle?: string | undefined;
  /** The section of the navigation; none hides it. */
  current?: "sheet" | "table" | "rules" | "party" | "journal" | undefined;
  wide?: boolean;
  anchorBottom?: boolean;
  announcement?: string;
  /** A wide screen shows the last change and Undo in the header and has no dock. */
  stripInHead?: boolean;
  /** The sheet or the table: a paused or ended session takes its place until it is looked past. */
  home?: boolean;
  longTitle?: boolean;
  /** The subtitle repeats what is known anyway, so enlarged text may do without it. */
  quietSubtitle?: boolean;
  /** The screen's own data is still on its way. */
  pending?: boolean;
  /** A screen of one matter, such as a form or a list: all of it is one panel. */
  panel?: boolean;
}>();

/** A laptop keeps the sections beside every screen of the table, also one that is under none of them. */
const laptop = useMedia(LAPTOP);
const store = useSession();
const router = useRouter();
const route = useRoute();
/** GM material read from campaign management: none of the running table's parts belong to it. */
const peek = useGmPeek();
const unseated = computed(() => !peek.value && store.status === "unseated");
const atTable = computed(() => !peek.value && store.status !== "unseated");

/** A paused or ended session, to be said on every screen. */
const stopped = computed(() => {
  const session = atTable.value ? store.view?.session : undefined;
  return session && session.status !== "open" ? session : undefined;
});
const covered = computed(() => home && coversTable(stopped.value));
const startsNext = computed(() => covered.value && stopped.value?.status === "ended" && Boolean(store.view && mayRun(store.view)));
const heading = computed(() => {
  // A phone without a seat is on no screen of the table, whatever its address says.
  if (unseated.value) return "Not at the table";
  if (!covered.value || !stopped.value) return title;
  return stopped.value.status === "paused" ? "Paused" : `Session ${stopped.value.number} ended`;
});

/** A covered screen has its action in the dock at every width. */
const inHead = computed(() => stripInHead && !covered.value);

const coveredSubtitle = computed(() => {
  if (!stopped.value) return undefined;
  const campaign = store.lobby?.campaign.name;
  const since = sessionSince(stopped.value);
  if (!since) return campaign;
  if (stopped.value.status === "paused") return `Session ${stopped.value.number}, ${since}`;
  const ended = `${since.charAt(0).toUpperCase()}${since.slice(1)}`;
  return campaign ? `${campaign}. ${ended}` : ended;
});

/** The table itself has not arrived yet. */
const waiting = computed(() => !peek.value && !unseated.value && (!store.view || !store.definition));

const items = computed<NavItem[]>(() => [
  // Before the first view only the address says whose phone this is.
  (store.view ? store.view.me.kind === "gm" : current === "table")
    ? { id: "table", label: "Table", href: "/gm", icon: "table" }
    : { id: "sheet", label: "Sheet", href: "/play", icon: "sheet" },
  { id: "rules", label: "Rules", href: "/rules", icon: "book" },
  { id: "party", label: "Party", href: "/party", icon: "people" },
  { id: "journal", label: "Journal", href: "/journal", icon: "log" },
]);

const more: NavItem[] = [{ id: "help", label: "Help", href: "/help", icon: "query" }];

/** A second tap on a button that has just taken the person here lands on the navigation under it. */
// Only when this screen was reached from another one of the app: opened or reloaded, nothing was tapped before.
const arrivedAt = arrival.inApp ? Date.now() : 0;
const SETTLE_MS = 400;

function go(id: string, event: MouseEvent) {
  if (event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  if (Date.now() - arrivedAt < SETTLE_MS) return;
  void router.push([...items.value, ...more].find((item) => item.id === id)?.href ?? "/play");
}

const status = computed(() => {
  if (store.failed.length) return { tone: "ink", icon: "no", word: "Unsent" } as const;
  if (store.status === "synced") return { tone: "ok", icon: "ok", word: "Synced" } as const;
  if (store.status === "connecting") return { tone: "plain", icon: "clock", word: "Connecting" } as const;
  return { tone: "plain", icon: "offline", word: "Offline" } as const;
});

/** Takes back the last change from the keys, on every screen of the table. */
function undoKey(event: KeyboardEvent) {
  const target = event.target as HTMLInputElement;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) && target.type !== "checkbox";
  if (typing || event.key.toLowerCase() !== "z" || !(event.ctrlKey || event.metaKey) || event.shiftKey) return;
  event.preventDefault();
  if (!peek.value) store.undo();
}
onMounted(() => window.addEventListener("keydown", undoKey));

onUnmounted(() => {
  window.removeEventListener("keydown", undoKey);
  store.read(false);
  store.remind(false);
});

/** A panel over the dock would take the field being typed in away, so it waits. */
const typing = ref(false);
const focusMoved = (target: EventTarget | null) => {
  typing.value = target instanceof Element && target.matches("textarea, input:not([type=checkbox], [type=radio])");
};

/** The slip comes up where play happens. Elsewhere the status line counts the reminders and opens them. */
const atPlay = computed(() => current === "sheet" || current === "table" || current === "party");
const nudge = computed(() => (typing.value || !atPlay.value ? undefined : store.nudge));
const slip = computed(() =>
  nudge.value && store.view ? slipFor(nudge.value, store.view, store.definition, store.online) : undefined,
);
const position = computed(() => {
  const count = store.view?.reminders.length ?? 0;
  return count > 1 ? `1 of ${count}` : undefined;
});
function readRule(rule: string | undefined) {
  if (!nudge.value || !rule) return;
  // It stays open and listed; the slip must not lie over the text it sends to.
  store.later(nudge.value.id);
  void router.push(rule);
}

const asking = computed(() => !typing.value && store.asking.length > 0);
const declared = computed(() => {
  const test = asking.value ? store.asking[0] : undefined;
  if (!test) return "";
  const who = store.view?.characters.find((c) => c.id === test.character)?.name;
  return `${testName(store.definition, test.test, test.skill, test.skillName, test.name)} declared${who ? ` for ${who}` : ""}`;
});
const said = computed(() => (slip.value ? `Reminder: ${slip.value.title}` : declared.value || announcement));
const slipLeft = ref(-Infinity);
watch(slip, (now, before) => {
  if (before && !now) slipLeft.value = performance.now();
});

watch(
  () => route.path,
  () => store.leftScreen(),
  { immediate: true },
);

watch(
  () => store.away,
  (away) => {
    if (away) void router.replace("/");
  },
  { immediate: true },
);

// A GM has no sheet, and a player no GM screen.
watch(
  () => store.view?.me.kind,
  (kind) => {
    const route = router.currentRoute.value;
    if (peek.value || !kind || !route.meta["seat"] || route.meta["seat"] === kind) return;
    void router.replace(kind === "gm" ? "/gm" : "/play");
  },
  { immediate: true },
);
</script>

<template>
  <AppScreen
    class="table-screen"
    :class="{ quiet: quietSubtitle && !covered, 'one-panel': panel && !waiting && !unseated }"
    :title="heading"
    :subtitle="unseated ? undefined : covered ? coveredSubtitle : subtitle"
    :wide="wide"
    :anchor-bottom="anchorBottom"
    :announcement="peek ? announcement : said"
    :modal="!peek && (store.reading || (!covered && Boolean($slots['overlay'])))"
    :sticky-head="inHead"
    :long-title="longTitle"
    :loaded="!waiting && !pending"
    skip-label="Go to the open panel"
    @focusin="focusMoved($event.target)"
    @focusout="focusMoved($event.relatedTarget)"
  >
    <template
      v-if="$slots['title'] && !covered && !unseated"
      #title
    >
      <slot name="title" />
    </template>
    <template
      v-if="$slots['back']"
      #back
    >
      <slot name="back" />
    </template>
    <template
      v-if="!inHead && atTable"
      #meta
    >
      <span
        class="tag"
        :class="[`tone-${status.tone}`, { settled: status.word === 'Synced' }]"
      ><AppIcon
        :name="status.icon"
        :size="16"
      /><span class="tag-word">{{ status.word }}</span></span>
    </template>
    <template #status>
      <span class="screen-status">
        <slot name="actions" />
        <!-- Where the strip is beside it, the strip already says "Offline". -->
        <span
          v-if="inHead && atTable && !(store.status === 'offline' && !store.failed.length)"
          class="tag"
          :class="`tone-${status.tone}`"
        ><AppIcon
          :name="status.icon"
          :size="16"
        />{{ status.word }}</span>
        <ChangeStrip v-if="inHead && atTable" />
        <HeaderTools v-if="atTable" />
      </span>
    </template>

    <template
      v-if="peek || (stopped && !covered && !route.path.startsWith('/session'))"
      #notice
    >
      <aside
        v-if="peek"
        class="session-banner"
        aria-label="GM material"
      >
        <AppIcon
          name="warn"
          :size="20"
        />
        <span>GM material, not for players</span>
        <RouterLink
          class="link"
          :to="peek.back"
        >
          Close
        </RouterLink>
      </aside>
      <aside
        v-else-if="stopped"
        class="session-banner"
        aria-label="Session"
      >
        <AppIcon
          :name="stopped.status === 'paused' ? 'clock' : 'ok'"
          :size="20"
        />
        <span>{{ sessionState(stopped) }}</span>
        <RouterLink
          class="link"
          to="/session"
        >
          Session
        </RouterLink>
      </aside>
    </template>

    <template #wait>
      <DroppedNote v-if="waiting" />
      <p
        v-if="waiting"
        class="table-notice sub"
        role="status"
      >
        <template v-if="store.stale">
          The copy of the table on this phone is too old to show to anyone. It needs a connection.
        </template>
        <template v-else>
          {{ store.status === "offline" ? "No copy of this table on this phone yet. It needs a connection." : "Loading the table." }}
        </template>
      </p>
      <slot
        v-else
        name="wait"
      />
    </template>

    <DroppedNote v-if="!waiting" />
    <div
      v-if="unseated"
      class="table-notice"
    >
      <h2>{{ store.lostGmSeat ? "This phone no longer holds the GM seat" : "This phone holds no character" }}</h2>
      <p v-if="store.lostGmSeat">
        It moved to another phone, was left, or the GM password changed. Whoever has the GM password can take it again.
      </p>
      <p v-else>
        It moved to another phone, was left, or this phone never joined.
      </p>
      <p v-if="store.dropped">
        {{ store.dropped }} unsent {{ store.dropped === 1 ? "change was" : "changes were" }} dropped with it.
      </p>
      <RouterLink
        class="btn primary"
        to="/claim"
      >
        Choose a character
      </RouterLink>
      <RouterLink
        class="link"
        to="/join"
      >
        Join with a room code
      </RouterLink>
    </div>
    <SessionChoices
      v-else-if="!waiting && covered"
      on-home
    />
    <slot v-else-if="!waiting" />

    <template
      v-if="!peek && (store.reading || (!covered && $slots['overlay']) || store.reminding || slip || asking)"
      #overlay
    >
      <SidePanel
        v-if="store.reading"
        class="facts-panel"
        title="What you know"
        close-label="Close"
        @close="store.read(false)"
      >
        <ul class="known-facts">
          <li
            v-for="fact in store.view?.facts"
            :key="fact.id"
          >
            <span
              v-if="store.unreadFacts.has(fact.id)"
              class="tag tone-ink new-fact"
            >New</span>
            {{ fact.text }}
          </li>
        </ul>
      </SidePanel>
      <slot
        v-else-if="!covered && $slots['overlay']"
        name="overlay"
      />
      <ReminderList v-else-if="store.reminding" />
      <ReminderSlip
        v-else-if="slip && nudge"
        :key="nudge.id"
        v-bind="slip"
        :position="position"
        @answer="(id) => nudge && answer(store, nudge, id)"
        @later="store.later(nudge.id)"
        @keydown.esc="store.later(nudge.id)"
        @read="readRule(slip.rule)"
      />
      <ResultPanel
        v-else
        :since="slipLeft"
      />
    </template>
    <template
      v-if="!inHead && !unseated && (!peek || $slots['action'])"
      #dock
    >
      <ScreenDock>
        <template
          v-if="!peek"
          #status
        >
          <ChangeStrip />
        </template>
        <template
          v-if="startsNext || ($slots['action'] && !covered) || (waiting && home && current === 'sheet')"
          #default
        >
          <StartNext v-if="startsNext" />
          <!-- The room of the sheet's buttons, so that their arrival moves nothing. -->
          <div
            v-else-if="waiting && !$slots['action']"
            class="action-hold"
          />
          <slot
            v-else
            name="action"
          />
        </template>
      </ScreenDock>
    </template>
    <template
      v-if="$slots['cover']"
      #cover
    >
      <slot name="cover" />
    </template>
    <template
      v-if="(current || laptop) && atTable"
      #nav
    >
      <BottomNav
        :items="items"
        :current="current ?? (route.path === '/help' ? 'help' : '')"
        :rail="laptop"
        brand="Hireling"
        :more="more"
        @select="go"
      />
    </template>
  </AppScreen>
</template>

<style>
/* A screen of one matter is one panel. The room it leaves goes under it, so that the foot stays at the bottom. */
/* Wide enough for what it holds on a tablet and a laptop: a narrow column in a wide window wastes it. */
.table-screen.one-panel {
  --screen-max: 64rem;
}
.table-screen.one-panel > .screen-main {
  flex: 0 1 auto;
  margin-block: var(--space-3) auto;
  padding: var(--space-3) var(--space-4);
  background: var(--paper-raised);
  border-radius: var(--radius-panel);
  box-shadow: var(--shadow-lift);
}
@media (max-width: 40em) {
  .table-screen.one-panel > .screen-main {
    margin-inline: var(--space-2);
    padding: var(--space-2) var(--space-3);
  }
}
.action-hold {
  min-height: 3.25rem;
}
/* The tools stand at the top of the header whatever stands beside them, so that they are in one place on every screen. */
.screen-status > .head-tools {
  align-self: flex-start;
}
.screen-status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-2) var(--space-3);
  margin-left: auto;
}
/* The strip takes what the title and the tabs leave: a longer message wraps inside it and moves nothing. */
.screen-head.sticky .screen-titles {
  flex: 0 1 auto;
}
.screen-head.sticky .screen-status {
  flex: 1 1 36rem;
  flex-wrap: nowrap;
  padding-left: var(--space-4);
}
.screen-head.sticky .screen-status > .strip {
  flex: 1 1 0;
  justify-content: flex-end;
  min-width: 14rem;
}
/* Undo stands right after what it undoes, and stays put whatever the sentence says. */
.screen-head.sticky .screen-status > .strip p {
  flex: 0 1 auto;
}
/* Enlarged text: the header keeps the title, and only what is not said elsewhere. */
@media (max-width: 17em) {
  .table-screen.quiet .screen-subtitle {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
}
/*
 * A small phone too: no state needs a line of its own. The mark alone stands in one place, so that a
 * change of state moves nothing; its word is still read out, and the dock says "Offline" in words.
 */
@media (max-width: 22em) {
  .table-screen .screen-sub > .tag {
    flex: 0 0 1rem;
  }
  .table-screen .screen-sub .tag-word {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
}
.session-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-4);
  background: var(--paper-sunken);
  border-bottom: 2px solid var(--rule-strong);
  font-weight: 700;
}
.session-banner .link {
  margin-left: auto;
}
.known-facts li {
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
.new-fact {
  margin-right: var(--space-2);
}
.table-notice {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--space-3);
  padding: var(--space-4) 0;
}
.section {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-top: var(--space-4);
  min-width: 0;
  overflow-wrap: break-word;
}
.iconlink {
  display: grid;
  place-items: center;
  flex: none;
  width: 3rem;
  height: 3rem;
  margin-left: calc(-1 * var(--space-3));
  color: var(--ink);
}
</style>
