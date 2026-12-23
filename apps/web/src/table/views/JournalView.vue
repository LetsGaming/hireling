<script setup lang="ts">
import type { ShareAudience } from "@hireling/shared";
import { computed, nextTick, ref, watchEffect } from "vue";
import { RouterLink, useRoute } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import { useDraft } from "../build/drafts";
import AudiencePicker from "../AudiencePicker.vue";
import { jumpTo } from "../focus";
import { dayOf, useJournal } from "../journal";
import TableScreen from "../TableScreen.vue";
import RecordTimeline from "../RecordTimeline.vue";
import { useSession } from "../session";
import { audienceName, noteReaders } from "../sheet";

const store = useSession();
const others = computed(() => noteReaders(store.view));
/** No PIN keeps the next holder of this seat away from what is written here. */
const unguarded = computed(
  () => Boolean(store.view) && store.view?.me.kind !== "gm" && store.lobby?.characters.find((c) => c.mine)?.pin === false,
);
const route = useRoute();
/** Kept while the screen is left, so that a half written note is still there on return. */
const text = useDraft("journal note");
/** A question carried over from a search that found nothing. */
if (typeof route.query["note"] === "string" && route.query["note"]) text.value = route.query["note"];
const audience = ref<ShareAudience>("owner");
/** The audience is asked for once a note is being written. */
const writing = ref(false);
const query = ref("");

const { lines, problem, read, load } = useJournal();
const waiting = computed(() => !read.value && !problem.value && store.online);
/** What was shown once stays: a connection that comes back reads the record again. */
const shown = ref(false);
watchEffect(() => {
  if (store.view && !waiting.value) shown.value = true;
});
const number = computed(() => store.view?.session.number ?? 1);
/** Newest first: what was just written is at the top. */
const current = computed(() => lines.value.filter((line) => line.session === number.value).reverse());
/** Newest first, each with the day it began. */
const past = computed(() =>
  Array.from({ length: number.value - 1 }, (_, index) => number.value - 1 - index).map((session) => {
    const at = lines.value.find((line) => line.session === session && line.at)?.at;
    return { session, date: at ? dayOf(at) : "" };
  }),
);
const found = computed(() => {
  const words = query.value.trim().toLowerCase();
  return words ? lines.value
        .filter((line) => [line, ...(line.steps ?? [])].some((part) => part.text.toLowerCase().includes(words)))
        .reverse() : [];
});
const state = computed(() => ({ open: "", paused: ", paused", ended: ", ended" })[store.view?.session.status ?? "open"]);

function add() {
  const value = text.value.trim();
  if (!value) return;
  const to = audience.value;
  const seen = to === "owner" ? "only you see it" : `seen by ${to === "party" ? "the party" : audienceName(to, others.value)}`;
  const sent = store.send(
    { type: "note.add", text: value, audience: to },
    { done: `Note added, ${seen}`, short: "Note" },
  );
  if (!sent) return;
  text.value = "";
  audience.value = "owner";
  writing.value = false;
}

/** The audience appears above the field, which must not slip out of sight when it does. */
async function open(event: FocusEvent) {
  if (writing.value) return;
  writing.value = true;
  await nextTick();
  if (event.target instanceof HTMLElement) event.target.scrollIntoView({ block: "nearest" });
}

/** Safari does not focus a radio button or a button that is tapped, so a tap in the form ends in no focus at all. */
let pressing = false;
const press = (down: boolean) => {
  pressing = down;
};

function leave(event: FocusEvent) {
  const form = event.currentTarget as HTMLElement;
  if (pressing) return;
  if (!text.value.trim() && audience.value === "owner" && !form.contains(event.relatedTarget as Node | null)) writing.value = false;
}
</script>

<template>
  <TableScreen
    title="Journal"
    :subtitle="store.lobby?.campaign.name"
    quiet-subtitle
    current="journal"
    :anchor-bottom="false"
    wide
    :pending="waiting && !shown"
  >
    <template #wait>
      <p
        class="table-notice sub"
        role="status"
      >
        Loading the journal.
      </p>
    </template>
    <div class="journal-columns">
      <div class="journal-find panel">
        <div
          v-if="!store.online"
          class="table-notice sub"
        >
          <p>The journal needs a connection. {{ read ? "This is what had arrived." : "Your notes are below." }}</p>
        </div>
        <div
          v-else-if="problem"
          class="table-notice"
        >
          <p role="alert">
            {{ problem }}
          </p>
          <button
            type="button"
            class="btn line"
            @click="load"
          >
            Try again
          </button>
        </div>
        <div class="journal-links">
          <RouterLink
            class="link"
            to="/saved?back=journal"
          >
            Saved names
          </RouterLink>
          <a
            v-if="past.length"
            class="link past-link"
            href="#past"
            @click.prevent="jumpTo('past')"
          >Past sessions</a>
        </div>
        <p class="sub">
          Saved names are people and places you keep to use again.
        </p>
        <label class="field journal-search">
          Search the journal
          <input
            v-model="query"
            type="search"
            maxlength="100"
            enterkeyhint="search"
          >
        </label>
        <p class="sub">
          Searches every session. Type a word from a note or its title.
        </p>
      </div>
      <div class="journal-log panel">
        <template v-if="query.trim()">
          <h2 class="journal-head">
            Found in all sessions
          </h2>
          <p
            v-if="!found.length"
            class="table-notice sub"
            role="status"
          >
            Nothing found.
          </p>
          <RecordTimeline
            :lines="found"
            editable
          />
        </template>
        <template v-else>
          <h2 class="journal-head">
            Session {{ number }}{{ state }}
          </h2>
          <p
            v-if="!current.length"
            class="table-notice sub"
          >
            Nothing recorded yet. A new note is only yours until you share it.
          </p>
          <RecordTimeline
            :lines="current"
            editable
          />
        </template>
      </div>
      <div
        v-if="past.length && !query.trim()"
        class="journal-past panel"
      >
        <h2
          id="past"
          class="journal-head"
          tabindex="-1"
        >
          Past sessions
        </h2>
        <ul class="past">
          <li
            v-for="item in past"
            :key="item.session"
          >
            <RouterLink :to="`/journal/${item.session}`">
              <b>Session {{ item.session }}</b>
              <span class="sub">{{ item.date }}</span>
              <AppIcon
                name="go"
                :size="18"
              />
            </RouterLink>
          </li>
        </ul>
      </div>
    </div>

    <template #action>
      <form
        class="compose"
        @submit.prevent="add"
        @focusin="open"
        @focusout="leave"
        @pointerdown="press(true)"
        @pointerup="press(false)"
        @pointercancel="press(false)"
      >
        <AudiencePicker
          v-if="writing || text || audience !== 'owner'"
          v-model="audience"
          :people="others"
          legend="Who can see the new note?"
        />
        <p
          v-if="unguarded && audience !== 'party'"
          class="sub"
        >
          No PIN is set, so whoever takes this character later reads your notes.
        </p>
        <div class="add-note">
          <label class="field">
            Add a note
            <input
              v-model="text"
              maxlength="2000"
            >
          </label>
          <button
            type="submit"
            class="btn line"
          >
            Add
          </button>
        </div>
      </form>
    </template>
  </TableScreen>
</template>

<style>
.journal-columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-3);
  min-width: 0;
  padding-block: var(--space-2);
}
/* A laptop has finding on the left and the record beside it. */
@media (min-width: 53.75em) {
  .journal-columns {
    grid-template-columns: minmax(0, 22rem) minmax(0, 1fr);
    grid-template-rows: auto 1fr;
    align-items: start;
    column-gap: var(--space-6);
  }
  .journal-log {
    grid-area: 1 / 2 / 3;
  }
  .journal-past {
    grid-area: 2 / 1;
  }
}
/* A laptop has the note field under the record it adds to. */
@media (min-width: 68em) and (min-height: 40em) {
  .dock .compose {
    max-width: none;
    margin-inline: 0;
    padding-left: calc(22rem + var(--space-4));
  }
  .journal-columns {
    gap: var(--space-4);
    padding-block: var(--space-4);
  }
}
.journal-head {
  padding-top: var(--space-3);
}
.journal-search {
  padding-top: var(--space-2);
}
.journal-links {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.past li {
  border-bottom: 1px solid var(--rule);
}
.past a {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  min-height: 3.25rem;
  color: var(--ink);
  text-decoration: none;
  overflow-wrap: anywhere;
}
.past a .sub {
  margin-left: auto;
}
.compose {
  width: 100%;
  max-width: 40rem;
  margin-inline: auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}
html:has(.compose) {
  scroll-padding-bottom: 22rem;
}
/* The composer is tall: on a short screen or with enlarged text it goes back into the page. */
@media (max-height: 45em) {
  .screen-foot:has(.compose) {
    position: static;
  }
  html:has(.compose) {
    scroll-padding-bottom: 0;
  }
}
/* A status line that sticks to the bottom would lie over the composer. */
.dock:has(.compose) > .dock-status {
  position: static;
}
.add-note {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2);
}
.add-note .field {
  flex: 1 1 10rem;
}
</style>
