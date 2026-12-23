<script setup lang="ts">
import type { Target } from "@hireling/shared";
import { computed, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import ConditionChips from "../ConditionChips.vue";
import ConditionPanel from "../ConditionPanel.vue";
import DeclarePanel from "../DeclarePanel.vue";
import PlayGoal from "../PlayGoal.vue";
import PoolBlock from "../PoolBlock.vue";
import PlayLine from "../PlayLine.vue";
import SheetDetails from "../SheetDetails.vue";
import SheetKit, { type Ability } from "../SheetKit.vue";
import SheetSkills from "../SheetSkills.vue";
import SheetStats from "../SheetStats.vue";
import TabBar from "../../components/TabBar.vue";
import { useSheetWriter } from "../build/writer";
import { entryOf, rulePath } from "../rules";
import { attributeScores, gearOf, skillScores, valueScores } from "../sheetParts";
import { sheetTab } from "../sheetTab";
import SidePanel from "../SidePanel.vue";
import TableScreen from "../TableScreen.vue";
import ZoneChoice from "../ZoneChoice.vue";
import { ROOMY, useMedia } from "../media";
import { useSession } from "../session";
import { choiceBlocks, goalToPick, picksGoal, poolItems, tagline } from "../sheet";
import { testName } from "../tests";

/** From a tablet on the sheet's parts stand side by side. A phone has them behind tabs. */
const roomy = useMedia(ROOMY);
const store = useSession();
const sheet = useSheetWriter();
const adding = ref(false);
const listing = ref(false);
const declaring = ref(false);

const character = computed(() => store.view?.characters.find((c) => c.mine));
const target = computed<Target>(() => ({ kind: "character", id: character.value?.id ?? "" }));

/** Declarations about this player that have no result yet. */
const open = computed(() => (store.view?.tests ?? []).filter((t) => t.mine && !t.outcome));
const openLabel = computed(() => {
  const [first, ...more] = open.value;
  if (!first) return "";
  if (more.length) return `Open tests: ${open.value.length}`;
  const other = store.view?.characters.find((c) => c.id === first.character && !c.mine)?.name;
  return `Open test: ${testName(store.definition, first.test, first.skill, first.skillName, first.name)}${other ? `, ${other}` : ""}`;
});

/** Options still to be picked. A goal to pick is said by the goal line. */
const toChoose = computed(
  () =>
    choiceBlocks(character.value).filter(
      ({ part, choices }) =>
        !picksGoal(store.definition, character.value, part) &&
        choices.filter((c) => c.kept).length < (part.choose ?? 0),
    ).length,
);

const goal = computed(() => (store.definition?.goal ? store.definition.goal.label : undefined));
const goalWords = computed(() => {
  const held = character.value?.goal;
  if (held) {
    const words = held.achieved ? `Achieved: ${held.text}` : held.text;
    return goalToPick(store.definition, character.value) ? `New one allowed. ${words}` : words;
  }
  return character.value?.origin === "imported" ? "None picked yet" : "None for this session yet";
});
/** A pre-made with no goal yet goes straight to where one is picked. */
const pickGoal = computed(() => !character.value?.goal && goalToPick(store.definition, character.value));

const attributes = computed(() => (character.value ? attributeScores(store.definition, character.value) : []));
const values = computed(() => (character.value ? valueScores(store.definition, character.value) : []));
const skills = computed(() => (character.value ? skillScores(store.definition, character.value) : []));
const gear = computed(() => (character.value ? gearOf(store.definition, character.value) : []));
const weapons = computed(() => gear.value.filter((g) => g.weapon));
const carried = computed(() => gear.value.filter((g) => !g.weapon));

/** What an ability does, as far as the sheet knows: its text, and what its reminders say. */
const abilityWords = (id: string, text: string | undefined): string[] => {
  const rule = character.value ? sheet.abilityRule(character.value.id, id) : undefined;
  const said = rule && rule.setting !== "off" ? rule.triggers.map((t) => t.text).filter(Boolean) : [];
  return [...(text ? [text] : []), ...said];
};
const abilities = computed<Ability[]>(() =>
  (character.value?.abilities ?? []).map(({ id, label, text }) => ({ id, label, short: abilityWords(id, text)[0] ?? "" })),
);

const TABS = [
  { id: "play", label: "Play" },
  { id: "kit", label: "Kit" },
  { id: "story", label: "Story" },
] as const;
const shown = (id: string) => roomy.value || sheetTab.tab === id;
/** What a tab panel says of itself, which parts side by side have no use for. */
const panel = (id: string) => (roomy.value ? {} : { role: "tabpanel", "aria-labelledby": `tab-${id}` });

/** The line of the kit that is open in a panel over the sheet. */
const opened = ref<{ ability: string } | { item: string }>();
/** Who the character is, over the sheet. A phone has it behind a tab. */
const story = ref(false);
const openAbility = computed(() => {
  const at = opened.value;
  const found = at && "ability" in at ? character.value?.abilities?.find((a) => a.id === at.ability) : undefined;
  return found && { title: found.label, lines: abilityWords(found.id, found.text), rule: entryOf(store.definition?.abilities, found.id) };
});
const openItem = computed(() => {
  const at = opened.value;
  const found = at && "item" in at ? gear.value.find((g) => g.key === at.item) : undefined;
  if (!found) return undefined;
  const stats = Object.entries(found.stats).flatMap(([name, value]) => (value ? [`${name}: ${value}`] : []));
  const lines = [found.note, ...stats, found.traits.join(", ")].filter((line): line is string => Boolean(line));
  return { title: found.label, lines, rule: found.rule };
});
const openLine = computed(() => openAbility.value ?? openItem.value);
watch(
  () => character.value?.id,
  () => ((opened.value = undefined), (story.value = false)),
);

const zones = computed(() => store.view?.zones ?? []);
const place = computed(() => zones.value.find((zone) => zone.characters.includes(character.value?.id ?? "")));

/** Which of the lines under the pools is open. */
const line = ref<"goal" | "place">();
watch(
  () => character.value?.id,
  () => (line.value = undefined),
);
// Only the picker is about places: an open goal keeps what is being typed into it.
watch([() => place.value?.id, () => zones.value.length > 0], () => {
  if (line.value === "place") line.value = undefined;
});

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
    quiet-subtitle
    current="sheet"
    home
    wide
  >
    <template
      v-if="character"
      #title
    >
      <RouterLink
        class="title-link"
        to="/settings"
        :aria-label="`${character.name}, settings`"
      >
        <span class="title-name">{{ character.name }} <AppIcon
          name="go"
          :size="16"
        /></span>
      </RouterLink>
    </template>

    <div
      v-if="character"
      class="sheet"
      :class="{ roomy }"
    >
      <!-- Above the pools: one height per screen size, whatever is added to it or revealed. -->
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
          strip
          :conditions="character.conditions ?? []"
          :target="target"
          @add="adding = true"
          @list="listing = true"
        />
        <div class="known-slot">
          <button
            v-if="store.view?.facts.length"
            type="button"
            class="known"
            @click="store.read(true)"
          >
            <AppIcon
              name="note"
              :size="16"
              class="known-icon"
            /><span class="known-words">What you know</span> <span
              class="known-short"
              aria-hidden="true"
            >Known</span> <b v-if="store.unreadFacts.size">{{ store.unreadFacts.size }}<span class="sr"> new</span></b>
          </button>
        </div>
      </section>
      <TabBar
        v-if="!roomy"
        v-model="sheetTab.tab"
        class="sheet-tabs"
        :tabs="TABS"
        label="Sheet"
      />
      <div
        v-if="roomy"
        class="sheet-top"
      >
        <SheetStats
          :scores="attributes"
          label="Attributes"
        />
        <SheetStats
          :scores="values"
          label="Values"
        />
      </div>
      <div
        v-show="shown('play')"
        id="panel-play"
        class="sheet-play"
        v-bind="panel('play')"
      >
        <p
          v-if="!own.length && store.definition?.pools.some((pool) => pool.scope === 'entity')"
          class="table-notice"
        >
          No pools on this sheet yet.
          <RouterLink
            class="link"
            to="/edit?step=pools"
          >
            Set the pools
          </RouterLink>
        </p>
        <div class="sheet-pools panel">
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
        <SheetSkills
          v-if="!roomy"
          :scores="skills"
        />
        <SheetStats
          v-if="!roomy"
          :scores="attributes"
          label="Attributes"
        />
        <SheetStats
          v-if="!roomy"
          :scores="values"
          label="Values"
        />
        <!-- Below the pools: a line that appears or goes moves none of them. -->
        <div class="play-lines panel">
          <PlayLine
            v-if="goal"
            class="goal-line"
            :label="goal"
            :words="goalWords"
            :to="pickGoal ? '/choices' : undefined"
            @open="line = 'goal'"
          />
          <PlayLine
            v-if="toChoose"
            label="Open"
            :words="`Choices: ${toChoose} still open`"
            to="/choices"
          />
          <PlayLine
            v-if="zones.length"
            class="place-line"
            label="Place"
            :words="place?.name ?? 'No place picked'"
            @open="line = 'place'"
          />
        </div>
      </div>
      <div
        v-if="roomy"
        class="sheet-side-skills"
      >
        <SheetSkills :scores="skills" />
      </div>
      <div
        v-show="shown('kit')"
        id="panel-kit"
        class="sheet-side-kit"
        v-bind="panel('kit')"
      >
        <div
          v-if="roomy"
          class="sheet-side-links"
        >
          <button
            type="button"
            class="link"
            @click="story = true"
          >
            Story
          </button>
          <RouterLink
            v-if="choiceBlocks(character).length"
            class="link"
            to="/choices"
          >
            Choices
          </RouterLink>
          <RouterLink
            class="link"
            to="/edit"
          >
            Change the sheet
          </RouterLink>
        </div>
        <SheetKit
          :weapons="weapons"
          :table="roomy"
          :abilities="abilities"
          :gear="carried"
          @ability="(id) => (opened = { ability: id })"
          @item="(key) => (opened = { item: key })"
        />
      </div>
      <div
        v-if="!roomy"
        v-show="shown('story')"
        id="panel-story"
        class="sheet-story"
        v-bind="panel('story')"
      >
        <SheetDetails
          :character="character"
          label="Story"
          :level="2"
          open
          cards
          story
        />
        <div class="sheet-side-links">
          <RouterLink
            v-if="choiceBlocks(character).length"
            class="link"
            to="/choices"
          >
            Choices
          </RouterLink>
          <RouterLink
            class="link"
            to="/edit"
          >
            Change the sheet
          </RouterLink>
        </div>
      </div>
    </div>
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
      v-if="character"
      #action
    >
      <!-- With the dock, so that it is seen without scrolling past the pools. -->
      <div class="sheet-actions">
        <button
          v-if="openLabel"
          type="button"
          class="btn line open-entry"
          @click="store.ask(open.map((t) => t.id))"
        >
          {{ openLabel }}
        </button>
        <button
          v-if="store.definition?.testCategories.length"
          type="button"
          class="btn primary"
          :disabled="!store.online"
          @click="declaring = true"
        >
          Declare a test
        </button>
      </div>
      <p
        v-if="!store.online"
        class="sr"
      >
        {{ store.definition?.testCategories.length ? "Tests and conditions need a connection." : "Changing conditions needs a connection." }}
      </p>
    </template>

    <template
      v-if="adding || listing || declaring || line || openLine || story"
      #overlay
    >
      <DeclarePanel
        v-if="declaring"
        @close="declaring = false"
      />
      <SidePanel
        v-else-if="line === 'goal' && goal && character"
        :title="goal"
        close-label="Close"
        @close="line = undefined"
      >
        <!-- Keyed, so that what was typed for one character is not offered for another. -->
        <PlayGoal
          :key="character.id"
          :character="character"
          @changed="line = undefined"
        />
      </SidePanel>
      <SidePanel
        v-else-if="line === 'place' && character"
        title="Your place"
        close-label="Close"
        @close="line = undefined"
      >
        <ZoneChoice
          :character="character.id"
          legend="Where are you?"
        />
      </SidePanel>
      <SidePanel
        v-else-if="openLine"
        :title="openLine.title"
        close-label="Close"
        @close="opened = undefined"
      >
        <p
          v-for="(words, at) in openLine.lines"
          :key="at"
          class="written"
        >
          {{ words }}
        </p>
        <RouterLink
          v-if="openLine.rule"
          class="btn line"
          :to="rulePath(openLine.rule)"
        >
          Open the rule
        </RouterLink>
      </SidePanel>
      <SidePanel
        v-else-if="story && character"
        title="Story"
        close-label="Close"
        @close="story = false"
      >
        <SheetDetails
          :character="character"
          label="Story"
          :level="3"
          open
          story
        />
      </SidePanel>
      <SidePanel
        v-else-if="!adding && listing"
        title="Conditions"
        close-label="Close"
        @close="listing = false"
      >
        <ConditionChips
          :conditions="character?.conditions ?? []"
          :target="target"
          @add="adding = true"
        />
      </SidePanel>
      <ConditionPanel
        v-else-if="adding || !listing"
        title="Add a condition"
        :targets="[target]"
        @close="adding = false"
      />
    </template>
  </TableScreen>
</template>

<style>
/* A phone: the conditions, the tabs, and the panel of the chosen tab. */
.sheet {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.sheet > [class^="sheet-"]:not(.sheet-strip, .sheet-tabs) {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  padding-top: var(--space-2);
}
.sheet-side-links {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0 var(--space-4);
}
.sheet .play-lines.panel {
  padding-block: 0;
}
/* A short phone gives every pixel to the pools, so that all of them stand above the dock. */
@media (max-height: 41em) and (min-width: 20em) {
  .sheet:not(.roomy) > .sheet-strip {
    height: calc(2.75rem + 2 * var(--space-1) + 1px);
    padding-block: var(--space-1);
  }
  .sheet-tabs [role="tab"] {
    min-height: 2.75rem;
  }
  .sheet:not(.roomy) > .sheet-play {
    padding-top: 0;
  }
  .sheet:not(.roomy) .sheet-pools.panel {
    margin-top: var(--space-1);
    padding-block: 0;
  }
  .sheet:not(.roomy) .pool .pool-num {
    font-size: 1.5rem;
  }
  .screen:has(.sheet) .screen-head {
    padding-block: var(--space-1);
  }
  .screen:has(.sheet) .dock {
    --dock-pad: var(--space-1);
  }
  .title-link .title-name {
    font-size: 1.0625rem;
    line-height: 1.05;
  }
}
@media (20em <= width < 22em) and (max-height: 41em) {
  .title-link .title-name {
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }
}
/* With room, as on a paper sheet: the numbers in a strip, pools and skills, the weapons across, the rest below. */
.sheet.roomy {
  display: grid;
  grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr);
  grid-template-areas:
    "top top"
    "strip skills"
    "play skills"
    "kit kit";
  grid-template-rows: auto auto 1fr auto;
  align-items: start;
  gap: var(--space-3) var(--space-4);
  padding-block: var(--space-3);
}
.sheet.roomy > .sheet-top {
  grid-area: top;
  flex-direction: row;
  flex-wrap: wrap;
  padding: 0;
}
.sheet.roomy > .sheet-top > :first-child {
  flex: 7 1 28rem;
}
.sheet.roomy > .sheet-top > :last-child {
  flex: 6 1 24rem;
}
.sheet.roomy > .sheet-strip {
  grid-area: strip;
}
.sheet.roomy > .sheet-play,
.sheet.roomy > .sheet-side-skills,
.sheet.roomy > .sheet-side-kit {
  padding: 0;
  gap: var(--space-3);
}
.sheet.roomy > .sheet-play {
  grid-area: play;
}
/* The skills are a narrow column beside the pools, which are what is worked. */
.sheet.roomy > .sheet-side-skills {
  grid-area: skills;
}
.sheet.roomy .sheet-skills ul {
  columns: 2 8.5rem;
}
.sheet.roomy .sheet-skills .skill b {
  font-size: 1.25rem;
}
.sheet.roomy > .sheet-side-kit {
  grid-area: kit;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
}
.sheet.roomy > .sheet-side-kit > :is(.sheet-side-links, .sheet-weapons) {
  grid-column: 1 / -1;
}
.sheet.roomy > .sheet-side-kit > .sheet-side-links {
  order: 1;
}
/* With the width of a laptop the pools are large, to be read and pressed from where one sits. */
@media (min-width: 68em) {
  .sheet.roomy .sheet-pools .pool {
    padding-block: var(--space-2);
  }
  .sheet.roomy .sheet-pools .pool > .track {
    margin-top: var(--space-1);
  }
  .sheet.roomy .pool .pool-name {
    font-size: 1.375rem;
  }
  .sheet.roomy .pool .pool-num {
    font-size: 2.5rem;
  }
  .sheet.roomy .pool .box {
    width: 2.25rem;
    height: 2.25rem;
  }
  .sheet.roomy .pool .boxes {
    gap: var(--space-1);
  }
  .sheet.roomy .pool .step-btn {
    min-width: 7rem;
    font-size: 1.25rem;
  }
}
.sheet-actions > .open-entry {
  flex-basis: 100%;
  overflow-wrap: anywhere;
}
/* The third button makes the dock taller: a focused control has to scroll clear of it. */
@media not all and (min-height: 609px) and (max-height: 38em) {
  html:has(.sheet-actions > .open-entry):not(:has(.over)) {
    scroll-padding-bottom: 16rem;
  }
}
.sheet-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.sheet-actions > * {
  flex: 1 1 8rem;
  padding-inline: var(--space-2);
  text-align: center;
}
/* The pools and the lines are two panels with a little room between them. */
.sheet-pools.panel {
  margin-top: var(--space-2);
}
.play-lines.panel {
  margin-top: var(--space-2);
  padding-block: 0;
}
/* A short phone gives every pixel to the pools, so that all of them stand above the dock. */
@media (max-height: 41em) {
  .sheet-pools.panel {
    margin-top: 0;
    padding-block: 0;
  }
}
/* The dock has its own edge: the last line needs no room of its own above it. */
.play-lines {
  margin-bottom: calc(-1 * var(--space-3));
}
.title-link {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  min-width: 3rem;
  min-height: 3rem;
  padding-block: 7px;
  margin-block: -7px;
  color: inherit;
  text-decoration: none;
  overflow-wrap: break-word;
}
/* Inside the name, so that it follows the last word wherever the name breaks. */
.title-link .icon {
  display: inline;
  vertical-align: middle;
}
.title-name {
  flex: 0 1 auto;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  min-width: 0;
}
/* A small phone sets a long name smaller, so that three lines hold it and the pools stay in sight. */
@media (20em <= width < 22em) {
  .title-name {
    font-size: 1.0625rem;
    line-height: 1.05;
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }
}
@media (width < 20em) {
  .title-name {
    -webkit-line-clamp: 4;
    line-clamp: 4;
  }
}
/* One line at one height: conditions that do not fit are scrolled to sideways. */
.sheet-strip {
  display: flex;
  align-items: stretch;
  gap: var(--space-2);
  height: calc(2.75rem + 2 * var(--space-2) + 1px);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
.sheet-strip .chips {
  flex: 1;
}
.sheet-strip .chip {
  height: 2.75rem;
  min-height: 0;
  min-width: 2.75rem;
  padding: 0 10px;
  text-align: left;
  font-size: 1rem;
}
/* A long free text is cut after two lines here; screen readers and the list get all of it. */
.sheet-strip .chip-text {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  text-overflow: ellipsis;
  overflow-wrap: normal;
  min-width: 0;
  line-height: 1.3;
}
/* The narrowest phones: one line, and a narrower Add, so that a word stays whole. */
@media (min-width: 19.01em) and (max-width: 22em) {
  .sheet-strip,
  .sheet-strip .chips {
    gap: var(--space-1);
  }
  .sheet-strip .chip-text {
    -webkit-line-clamp: 1;
    line-clamp: 1;
  }
  .sheet-strip .chips .chip.add {
    width: 2.75rem;
  }
}
/* A narrow column at the end of the line, the same with and without chips or a connection. */
.sheet-strip .chips .chip.add {
  flex-direction: column;
  justify-content: center;
  gap: 0;
  width: 3.5rem;
  padding: 0 2px;
  line-height: 1.1;
  text-align: center;
}
.known-slot {
  flex: 0 0 4.75rem;
  display: flex;
}
.known {
  flex: 1;
  min-width: 2.75rem;
  padding: 0;
  font-weight: 700;
  font-size: 1rem;
  line-height: 1.3;
  background: var(--paper-raised);
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-control);
  overflow: hidden;
}
.known-icon,
.known-short {
  display: none;
}
/* A small phone gives the width to the condition names: the facts are a mark with their count. */
@media (min-width: 19.01em) and (max-width: 26em) {
  .known-slot {
    flex-basis: 2.75rem;
  }
  .known {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    line-height: 1.1;
  }
  .known-icon {
    display: block;
  }
  .known-words {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .sheet-strip .chip-read {
    padding: 0 0 0 5px;
  }
  .sheet-strip .chip-read .icon {
    display: none;
  }
  .sheet-strip .chip-remove {
    width: 2.75rem;
  }
}
/* Enlarged text: two rows of one height, so that still nothing moves. The chips have a row of their own. */
@media (max-width: 19em) {
  .sheet-strip {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 2.75rem 3.5rem;
    grid-template-rows: repeat(2, 2.75rem);
    height: calc(5.5rem + 3 * var(--space-2) + 1px);
  }
  .sheet-strip .chips {
    display: contents;
  }
  .sheet-strip .chips .fit {
    grid-area: 1 / 1 / 2 / -1;
  }
  .sheet-strip .chips .chip.all {
    grid-area: 2 / 2;
    width: auto;
  }
  .sheet-strip .chips .chip.add {
    grid-area: 2 / 1;
    width: auto;
    min-width: 0;
    overflow-wrap: normal;
    word-break: keep-all;
  }
  .known-slot {
    grid-area: 2 / 3;
    align-self: stretch;
    height: auto;
  }
  .known {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    line-height: 1.1;
  }
  .known-short {
    display: inline;
  }
  .known-words {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
}
/* With the width of a laptop the buttons keep the size of buttons. */
@media (min-width: 68em) and (min-height: 40em) {
  .sheet-actions {
    justify-content: flex-end;
  }
  .sheet-actions > * {
    flex: 0 1 18rem;
  }
}
</style>
