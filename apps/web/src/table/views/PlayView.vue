<script setup lang="ts">
import type { Target } from "@hireling/shared";
import { computed, ref } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import ConditionChips from "../ConditionChips.vue";
import ConditionPanel from "../ConditionPanel.vue";
import DeclarePanel from "../DeclarePanel.vue";
import PlayGoal from "../PlayGoal.vue";
import PoolBlock from "../PoolBlock.vue";
import SidePanel from "../SidePanel.vue";
import TableScreen from "../TableScreen.vue";
import ZoneChoice from "../ZoneChoice.vue";
import { useSession } from "../session";
import { choiceBlocks, openChoices, poolItems, tagline } from "../sheet";
import { testName } from "../tests";

const store = useSession();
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

const choosing = computed(() => choiceBlocks(character.value).length > 0);
const toChoose = computed(() => openChoices(store.definition, character.value));

const own = computed(() =>
  store.definition && character.value
    ? poolItems(store.definition, character.value.pools, {
        scopes: ["entity"],
        owner: character.value.id,
        changed: store.last?.pools ?? [],
      })
    : [],
);
const gear = computed(() => {
  const count = (list: unknown[] | undefined, one: string, many: string) =>
    list?.length ? [`${list.length} ${list.length === 1 ? one : many}`] : [];
  const parts = [
    ...count(character.value?.abilities, "ability", "abilities"),
    ...count(character.value?.items, "item", "items"),
  ];
  return parts.length ? `On this sheet: ${parts.join(" and ")}.` : "";
});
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
    anchor-bottom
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

    <template v-if="character">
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
      <!-- Keyed, so that what was typed for one character is not offered for another. -->
      <PlayGoal
        v-if="store.definition?.goal"
        :key="character.id"
        :character="character"
      />
      <RouterLink
        v-if="choosing"
        class="btn line choices-entry"
        to="/choices"
      >
        Choices
        <span
          v-if="toChoose"
          class="tag tone-ink"
        ><AppIcon
          name="dot"
          :size="16"
        />{{ toChoose }} still open</span>
        <AppIcon
          v-else
          name="go"
          :size="16"
        />
      </RouterLink>
      <!-- Below the pools, which must not move when the scene gets zones. -->
      <ZoneChoice
        v-if="store.view?.zones?.length"
        :character="character.id"
        legend="Where are you?"
      />
      <p
        v-if="gear"
        class="sub"
      >
        {{ gear }}
        <RouterLink
          class="link"
          to="/character"
        >
          See them
        </RouterLink>
      </p>
      <p>
        <RouterLink
          class="link"
          to="/edit"
        >
          Change the sheet
        </RouterLink>
      </p>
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
        <RouterLink
          class="btn line"
          to="/character"
        >
          Skills and gear
        </RouterLink>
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
        class="sub"
      >
        {{ store.definition?.testCategories.length ? "Tests and conditions need a connection." : "Changing conditions needs a connection." }}
      </p>
    </template>

    <template
      v-if="adding || listing || declaring"
      #overlay
    >
      <DeclarePanel
        v-if="declaring"
        @close="declaring = false"
      />
      <SidePanel
        v-else-if="!adding"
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
        v-else
        title="Add a condition"
        :targets="[target]"
        @close="adding = false"
      />
    </template>
  </TableScreen>
</template>

<style>
.choices-entry {
  flex-wrap: wrap;
  margin-block: var(--space-2);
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
  text-align: center;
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
  min-width: 0;
  line-height: 1.3;
}
/* Once there are chips, the button that adds one is a narrow column: its mark over its word. */
.sheet-strip .chips .chip.add.holds {
  flex-direction: column;
  justify-content: center;
  gap: 0;
  padding: 0 2px;
  line-height: 1.1;
  text-align: center;
}
.sheet-strip .chip.more {
  justify-content: center;
  padding: 0 6px;
}
.sheet-strip .chip.add:disabled {
  padding: 0 12px;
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
  border: 2px solid var(--rule-strong);
  border-radius: var(--radius-control);
  overflow: hidden;
}
.known-icon,
.known-short {
  display: none;
}
/* A small phone gives the width to the condition names: the facts are a mark with their count. */
@media (min-width: 19.01em) and (max-width: 24em) {
  .known-slot {
    flex-basis: 2.75rem;
  }
  .known-slot:empty {
    display: none;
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
    padding: 0 2px 0 6px;
  }
  .sheet-strip .chip-read .icon {
    display: none;
  }
  /* "+2" leaves the names more room than "2 more". */
  .sheet-strip .chip.more .plus {
    display: inline;
  }
  .sheet-strip .chip.more .word {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .sheet-strip .chip-remove {
    width: 2.75rem;
  }
}
/* A tall screen has room for a second row of chips. */
@media (min-width: 19em) and (min-height: 46em) {
  .sheet-strip {
    height: calc(6rem + 3 * var(--space-2) + 1px);
  }
  .sheet-strip .chips.strip .fit {
    flex-wrap: wrap;
    align-content: flex-start;
  }
  /* One row, like a chip: it does not stretch over both. */
  .known-slot {
    align-self: flex-start;
    height: 3rem;
  }
  .sheet-strip .chip {
    height: 3rem;
    min-width: 3rem;
  }
}
/* Enlarged text: two rows of one height, so that still nothing moves. The chips have a row of their own. */
@media (max-width: 19em) {
  .sheet-strip {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto 3.5rem;
    grid-template-rows: repeat(2, 2.75rem);
    height: calc(5.5rem + 3 * var(--space-2) + 1px);
  }
  .sheet-strip .chips {
    display: contents;
  }
  .sheet-strip .chips .fit {
    grid-area: 1 / 1 / 2 / -1;
  }
  .sheet-strip .chip.add {
    grid-area: 2 / 1;
    justify-content: center;
    padding: 0 4px;
    min-width: 0;
    line-height: 1.15;
    overflow-wrap: normal;
    word-break: keep-all;
  }
  /* A number alone would read as a count of something unnamed: each keeps its word, below the number. */
  .sheet-strip .chip.more {
    grid-area: 2 / 2;
    flex-direction: column;
    justify-content: center;
    min-width: var(--touch-min);
    padding: 0 2px;
    line-height: 1.1;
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
</style>
