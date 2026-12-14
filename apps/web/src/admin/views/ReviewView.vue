<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, provide, reactive, ref, useTemplateRef, watch } from "vue";
import { onBeforeRouteLeave, onBeforeRouteUpdate, RouterLink, useRoute, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import AdminScreen from "../AdminScreen.vue";
import { TARGETS } from "../shapes";
import { adminApi, ApiError } from "../api";
import {
  distinctTitle,
  entryTitle,
  explainProblems,
  type Filters,
  LISTS,
  matches,
  nextPending,
  plural,
  type ReviewEntry,
  type ReviewStatus,
} from "../entries";
import EntryDetail from "../EntryDetail.vue";
import EntryMeta from "../EntryMeta.vue";
import { useExplain } from "../explain";
import { focusOn } from "../focus";
import ProblemNote from "../ProblemNote.vue";

/** A whole book has too many entries to draw at once on a phone. */
const CHUNK = 100;

const { id } = defineProps<{ id: string }>();
const route = useRoute();
const router = useRouter();
const explain = useExplain();

const entries = ref<ReviewEntry[] | null>(null);
const playerEdition = ref(false);
/** The one GM-only entry the reviewer opened. It is dropped as soon as another entry is chosen. */
const revealed = ref<ReviewEntry | null>(null);
const filters = reactive<Filters>({ list: "", confidence: "", status: "" });
const limit = ref(CHUNK);
const busy = ref(false);
const problem = ref("");
const entryProblem = ref("");
const notice = ref("");
const asking = ref<"bulk" | "seed" | null>(null);
const refusal = ref<({ message: string } & ReturnType<typeof explainProblems>) | null>(null);
const seeded = ref<{ systemId: string; version: number } | null>(null);
const pane = ref<HTMLElement>();
const detail = useTemplateRef("detail");
/** Answers the navigation that waits while the reviewer decides about unsaved changes. */
const leaving = ref<((leave: boolean) => void) | null>(null);

// The position, not the id: an id in the address bar would name a GM-only entry.
const selected = computed(() => {
  const value = route.query["entry"];
  const index = typeof value === "string" ? Number(value) : NaN;
  return entries.value?.[index] ? index : null;
});
const current = computed(() => {
  const entry = selected.value === null ? undefined : entries.value?.[selected.value];
  if (!entry) return null;
  return revealed.value?.list === entry.list && revealed.value.id === entry.id
    ? { ...entry, body: revealed.value.body, reason: revealed.value.reason, page: revealed.value.page }
    : entry;
});
const listed = computed(() =>
  (entries.value ?? []).flatMap((entry, index) => (matches(entry, filters) ? [index] : [])),
);
const page = computed(() => listed.value.slice(0, limit.value));
const rows = computed(() =>
  (entries.value ?? []).flatMap((entry, index) => (page.value.includes(index) ? [{ index, entry }] : [])),
);
const kinds = computed(() => {
  const readable = entries.value?.filter((entry) => entry.audience !== "gm");
  const present = new Set<string>(readable?.map((entry) => entry.list));
  return Object.entries(LISTS).filter(([name]) => present.has(name));
});
const counts = computed(() => {
  const tally: Record<ReviewStatus, number> = { pending: 0, accepted: 0, skipped: 0 };
  for (const entry of entries.value ?? []) tally[entry.status]++;
  return tally;
});
const sure = computed(() => (entries.value ?? []).filter((e) => e.status === "pending" && e.confidence === "high"));
const gmAmong = (list: ReviewEntry[]) => list.filter((e) => e.audience === "gm").length;
const gmPending = computed(() => gmAmong((entries.value ?? []).filter((e) => e.status === "pending")));
/** What finishing now would leave out, by kind. GM entries are only counted as a whole. */
const leftOut = computed(() => {
  const open = (entries.value ?? []).filter((e) => e.status === "pending" && e.audience !== "gm");
  return Object.entries(LISTS).flatMap(([name, words]) => {
    const count = open.filter((e) => e.list === name).length;
    return count ? [{ name, text: plural(count, words[0].toLowerCase(), words[1].toLowerCase()) }] : [];
  });
});
const previous = computed(() => listed.value.findLast((i) => selected.value !== null && i < selected.value));
const following = computed(() => listed.value.find((i) => selected.value !== null && i > selected.value));

watch(filters, () => (limit.value = CHUNK));
watch(selected, () => {
  revealed.value = null;
  entryProblem.value = "";
});

async function load() {
  problem.value = "";
  try {
    const job = await adminApi.job(id);
    if (job.status !== "done") await router.replace({ name: "progress", params: { id } });
    else {
      playerEdition.value = job.playerEdition;
      entries.value = await adminApi.entries(id);
    }
  } catch (error) {
    problem.value = explain(error);
  }
}

async function select(index: number | null) {
  const from = selected.value;
  const query = index === null ? {} : { entry: String(index) };
  // Opening from the list adds a history step, so the phone's back button returns to the list.
  const failure = await router[from === null ? "push" : "replace"]({ query });
  if (failure) return;
  if (index !== null) await focusOn("h2", pane.value);
  else await focusOn(`[data-entry="${from}"]`);
}

async function go(index: number | undefined) {
  if (index === undefined) return;
  if (!page.value.includes(index)) limit.value = listed.value.indexOf(index) + CHUNK;
  await select(index);
}

/** Reads the entries again and keeps each at its place, so the selected one stays selected. */
async function reload() {
  const key = (entry: ReviewEntry) => `${entry.list}/${entry.id}`;
  const places = new Map(entries.value?.map((entry, index) => [key(entry), index]));
  const fresh = await adminApi.entries(id);
  const place = (entry: ReviewEntry) => places.get(key(entry)) ?? fresh.length;
  entries.value = fresh.sort((a, b) => place(a) - place(b));
}

function mayLeave(): boolean | Promise<boolean> {
  if (!detail.value?.isDirty()) return true;
  leaving.value?.(false);
  return new Promise((resolve) => {
    leaving.value = resolve;
    void focusOn("[data-keep]", pane.value);
  });
}

async function answer(leave: boolean) {
  const resolve = leaving.value;
  leaving.value = null;
  if (leave) detail.value?.discard();
  else await detail.value?.focusForm();
  resolve?.(leave);
}

onBeforeRouteUpdate(mayLeave);
onBeforeRouteLeave(mayLeave);

/** Closing or reloading the tab can only be asked about by the browser itself. */
function warn(event: BeforeUnloadEvent) {
  if (detail.value?.isDirty()) event.preventDefault();
}
onMounted(() => window.addEventListener("beforeunload", warn));
onUnmounted(() => window.removeEventListener("beforeunload", warn));

function nextAfter(index: number) {
  const next = nextPending(entries.value ?? [], listed.value, index);
  if (next !== undefined && !page.value.includes(next)) limit.value = listed.value.indexOf(next) + CHUNK;
  return next;
}

async function leaveForGm() {
  if (selected.value !== null) await select(nextAfter(selected.value) ?? null);
}

async function act(work: () => Promise<void>): Promise<boolean> {
  busy.value = true;
  entryProblem.value = "";
  try {
    await work();
    return true;
  } catch (error) {
    entryProblem.value = explain(error);
    await focusOn(".problem", pane.value);
    return false;
  } finally {
    busy.value = false;
  }
}

const open = () =>
  act(async () => {
    const entry = current.value;
    if (!entry) return;
    const found = await adminApi.revealEntry(id, entry);
    // The reviewer may have moved on while the request was under way.
    if (current.value?.id === found.id && current.value.list === found.list) {
      revealed.value = found;
      await focusOn("h2", pane.value);
    }
  });

async function setStatus(status: ReviewStatus) {
  const index = selected.value;
  const entry = index === null ? undefined : entries.value?.[index];
  if (index === null || !entry) return;
  // Found before the change, which can take this entry out of a filtered list.
  const next = nextAfter(index);
  const saved = await act(async () => {
    await adminApi.setStatus(id, entry, status);
    entry.status = status;
    seeded.value = null;
  });
  if (!saved || selected.value !== index) return;
  if (next !== undefined) await select(next);
  else await focusOn("h2", pane.value);
}

async function save(body: Record<string, unknown>): Promise<boolean> {
  const entry = selected.value === null ? undefined : entries.value?.[selected.value];
  const opened = current.value;
  if (!entry || !opened) return false;
  const { page: at, reason } = opened;
  return act(async () => {
    await adminApi.edit(id, entry, body);
    const gm = body["audience"] === "gm";
    Object.assign(entry, {
      audience: gm ? "gm" : "player",
      status: "accepted",
      edited: true,
      body: gm ? null : body,
      page: gm ? null : at,
      reason: gm ? null : reason,
    });
    if (gm) revealed.value = { ...entry, body, page: at, reason };
    seeded.value = null;
  });
}

async function finishing(work: () => Promise<void>) {
  busy.value = true;
  asking.value = null;
  problem.value = "";
  notice.value = "";
  refusal.value = null;
  try {
    await work();
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) {
      refusal.value = { message: error.message, ...explainProblems(error.problems, entries.value ?? []) };
    } else problem.value = explain(error);
  } finally {
    busy.value = false;
  }
  await focusOn(refusal.value ? ".refusal" : problem.value ? ".page-problem" : ".notice");
}

async function ask(value: "bulk" | "seed" | null) {
  const was = asking.value;
  asking.value = value;
  await focusOn(value ? ".toolbar [data-safe]" : `[data-ask="${was}"]`);
}

const acceptSure = () =>
  finishing(async () => {
    const { accepted } = await adminApi.acceptHigh(id);
    await reload();
    notice.value = `${plural(accepted, "entry", "entries")} accepted.`;
  });

const seedWithRest = () =>
  finishing(async () => {
    await adminApi.acceptRest(id);
    await reload();
    seeded.value = await adminApi.seed(id);
  });

async function acceptUnopened() {
  await finishing(async () => {
    const { accepted } = await adminApi.acceptGmUnseen(id);
    await reload();
    notice.value = `${plural(accepted, "GM-only entry", "GM-only entries")} accepted unopened.`;
    seeded.value = null;
  });
  if (notice.value) await select(null);
}

const seed = () =>
  finishing(async () => {
    seeded.value = await adminApi.seed(id);
  });

const finish = () => (counts.value.pending ? ask("seed") : seed());

const namedEntries = computed(() =>
  (refusal.value?.named ?? []).map((index) => ({ index, name: distinctTitle(entries.value ?? [], index) })),
);

async function show(index: number) {
  clearFilters();
  // The filter watcher resets the limit, so raise it only after that has run.
  await nextTick();
  limit.value = Math.max(CHUNK, index + 1);
  await select(index);
}

function showSkipped() {
  clearFilters();
  filters.status = "skipped";
}

provide(TARGETS, (lists) =>
  (entries.value ?? []).flatMap((entry, index) =>
    lists.includes(entry.list) && entry.body ? [[entry.id, distinctTitle(entries.value ?? [], index)] as const] : [],
  ),
);

function clearFilters() {
  Object.assign(filters, { list: "", confidence: "", status: "" });
}

onMounted(load);
</script>

<template>
  <AdminScreen
    title="Review the draft"
    wide
    sign-out
    :before-sign-out="mayLeave"
  >
    <ProblemNote
      v-if="problem"
      class="page-problem"
    >
      <p>{{ problem }}</p>
      <button
        v-if="!entries"
        type="button"
        class="btn line"
        @click="load"
      >
        Try again
      </button>
    </ProblemNote>
    <p v-if="!entries && !problem">
      Reading the draft.
    </p>
    <template v-if="entries">
      <section
        class="toolbar"
        :class="{ 'has-selection': selected !== null }"
        aria-label="Review progress"
      >
        <p class="tally">
          <span class="tag tone-plain"><AppIcon
            name="clock"
            :size="16"
          />{{ counts.pending }} pending</span>
          <span class="tag tone-ok"><AppIcon
            name="ok"
            :size="16"
          />{{ counts.accepted }} accepted</span>
          <span class="tag"><AppIcon
            name="skip"
            :size="16"
          />{{ counts.skipped }} skipped</span>
        </p>
        <div
          v-if="!asking"
          class="actions"
        >
          <button
            type="button"
            class="btn line"
            :disabled="busy || !sure.length"
            data-ask="bulk"
            @click="ask('bulk')"
          >
            Accept {{ sure.length }} high-confidence
          </button>
          <button
            type="button"
            class="btn line"
            :disabled="busy"
            data-ask="seed"
            @click="finish"
          >
            Finish and seed
          </button>
        </div>
        <div
          v-else
          class="confirm"
        >
          <p v-if="asking === 'bulk'">
            Accept {{ plural(sure.length, "entry", "entries") }} the importer is sure of?
            <template v-if="gmAmong(sure)">
              {{ gmAmong(sure) }} of them are GM only and stay unopened.
            </template>
          </p>
          <p v-else>
            {{ plural(counts.pending, "pending entry", "pending entries") }} will be left out.
            <template v-if="gmPending">
              {{ gmPending }} of them are GM only.
            </template>
          </p>
          <ul
            v-if="asking === 'seed' && leftOut.length"
            class="left-out"
          >
            <li
              v-for="item in leftOut"
              :key="item.name"
            >
              {{ item.text }}
            </li>
          </ul>
          <div class="actions">
            <button
              v-if="asking === 'seed' && leftOut.length"
              type="button"
              class="btn primary"
              :disabled="busy"
              @click="seedWithRest"
            >
              Accept these and seed
            </button>
            <button
              type="button"
              class="btn"
              :class="asking === 'seed' && leftOut.length ? 'line' : 'primary'"
              :disabled="busy"
              @click="asking === 'bulk' ? acceptSure() : seed()"
            >
              {{ asking === "bulk" ? `Yes, accept ${sure.length}` : "Yes, seed now" }}
            </button>
            <button
              type="button"
              class="btn line"
              data-safe
              @click="ask(null)"
            >
              Keep reviewing
            </button>
          </div>
        </div>
      </section>

      <p
        class="notice"
        role="status"
        tabindex="-1"
      >
        <template v-if="seeded">
          <AppIcon name="ok" /> Saved {{ seeded.systemId }}, version {{ seeded.version }}.
          <RouterLink
            class="link"
            :to="{ name: 'import' }"
          >
            Import another book
          </RouterLink>
        </template>
        <template v-else-if="notice">
          <AppIcon name="ok" /> {{ notice }}
        </template>
      </p>
      <ProblemNote
        v-if="refusal"
        class="refusal"
      >
        <p>{{ refusal.message }}</p>
        <ul class="errors">
          <li
            v-for="(line, index) in refusal.lines"
            :key="index"
          >
            {{ line }}
          </li>
        </ul>
        <p v-if="refusal.hasGm">
          Accept the skipped entries again, or ask the GM to finish the review.
        </p>
        <div class="actions">
          <button
            v-if="refusal.hasGm"
            type="button"
            class="btn line"
            @click="showSkipped"
          >
            Show skipped entries
          </button>
          <button
            v-for="item in namedEntries"
            :key="item.index"
            type="button"
            class="btn line"
            @click="show(item.index)"
          >
            Show {{ item.name }}
          </button>
        </div>
      </ProblemNote>

      <div
        class="review"
        :class="{ 'has-selection': selected !== null }"
      >
        <section
          class="review-list"
          aria-label="Entries"
        >
          <div class="filters">
            <label class="field">
              Kind of entry
              <select v-model="filters.list">
                <option value="">All kinds</option>
                <option
                  v-for="[name, words] in kinds"
                  :key="name"
                  :value="name"
                >{{ words[1] }}</option>
              </select>
            </label>
            <label class="field">
              Confidence
              <select v-model="filters.confidence">
                <option value="">Any confidence</option>
                <option value="low">Low confidence</option>
                <option value="check">To check</option>
                <option value="high">High confidence</option>
              </select>
            </label>
            <label class="field">
              Status
              <select v-model="filters.status">
                <option value="">Any status</option>
                <option value="pending">Pending</option>
                <option value="accepted">Accepted</option>
                <option value="skipped">Skipped</option>
              </select>
            </label>
          </div>
          <p class="sub">
            {{ plural(listed.length, "entry", "entries") }}, doubtful first
          </p>
          <ul class="entry-list">
            <li
              v-for="{ index, entry } in rows"
              :key="index"
            >
              <button
                type="button"
                class="entry-row"
                :data-entry="index"
                :aria-current="index === selected ? 'true' : undefined"
                @click="select(index)"
              >
                <span class="entry-title">{{ entryTitle(entry) }}</span>
                <EntryMeta :entry="entry" />
              </button>
            </li>
          </ul>
          <div
            v-if="listed.length > page.length"
            class="actions"
          >
            <button
              type="button"
              class="btn line"
              @click="limit += CHUNK"
            >
              Show {{ Math.min(CHUNK, listed.length - page.length) }} more
            </button>
          </div>
          <div
            v-if="!listed.length"
            class="actions"
          >
            <p>{{ entries.length ? "No entry matches these filters." : "The draft has no entries." }}</p>
            <button
              v-if="entries.length"
              type="button"
              class="btn line"
              @click="clearFilters"
            >
              Clear filters
            </button>
          </div>
        </section>
        <div
          ref="pane"
          class="detail"
        >
          <ProblemNote
            v-if="leaving"
            class="unsaved"
          >
            <p>This entry has unsaved changes.</p>
            <div class="actions">
              <button
                type="button"
                class="btn primary"
                data-keep
                @click="answer(false)"
              >
                Keep editing
              </button>
              <button
                type="button"
                class="btn destructive"
                @click="answer(true)"
              >
                Discard changes and leave
              </button>
            </div>
          </ProblemNote>
          <nav
            v-if="current"
            class="step-entries"
            aria-label="Previous and next entry"
          >
            <button
              type="button"
              class="btn line"
              :disabled="previous === undefined"
              @click="go(previous)"
            >
              Previous entry
            </button>
            <button
              type="button"
              class="btn line"
              :disabled="following === undefined"
              @click="go(following)"
            >
              Next entry
            </button>
          </nav>
          <EntryDetail
            v-if="current"
            :key="`${current.list}/${current.id}`"
            ref="detail"
            :player-edition="playerEdition"
            :job-id="id"
            :entry="current"
            :busy="busy"
            :problem="entryProblem"
            :gm-pending="gmPending"
            :save="save"
            @open="open"
            @accept-unopened="acceptUnopened"
            @leave="leaveForGm"
            @accept="setStatus('accepted')"
            @skip="setStatus('skipped')"
            @back="select(null)"
          />
          <p
            v-else
            class="detail-empty sub"
          >
            Choose an entry to read it.
          </p>
        </div>
      </div>
    </template>
    <div class="actions">
      <RouterLink
        class="link"
        :to="{ name: 'progress', params: { id } }"
      >
        <AppIcon
          name="back"
          :size="18"
        />Back to the import
      </RouterLink>
    </div>
  </AdminScreen>
</template>

<style>
.toolbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3) var(--space-6);
}
.tally,
.notice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-4);
}
/* Stays in the tree so a later message is announced, without leaving a gap. */
.notice:empty {
  position: absolute;
}
.confirm {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.errors {
  list-style: disc;
  padding-left: var(--space-4);
}
.review {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: var(--space-6);
}
.review-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}
.filters {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}
.filters > .field {
  flex: 1 1 9rem;
}
.entry-list li {
  border-bottom: 1px solid var(--rule);
}
.entry-row {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-1);
  width: 100%;
  min-height: 4rem;
  padding: var(--space-2);
  text-align: left;
  background: none;
  border: 2px solid transparent;
  border-radius: var(--radius-control);
}
.entry-row:hover {
  border-color: var(--rule-strong);
}
.entry-row[aria-current="true"] {
  background: var(--paper-raised);
  border-color: var(--ink);
}
.entry-title {
  font: 700 1.1875rem/1.3 var(--font-serif);
}
.detail {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}
.detail > * {
  flex: none;
}
.step-entries {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}
.step-entries > .btn {
  flex: 1 1 8rem;
}
.detail-empty {
  display: none;
}
.toolbar.has-selection,
.review.has-selection > .review-list,
.review:not(.has-selection) > .detail {
  display: none;
}
/* In em, so that enlarged text falls back to one column. */
@media (min-width: 60em) {
  .toolbar.has-selection {
    display: flex;
  }
  .review {
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  }
  .review.has-selection > .review-list {
    display: flex;
  }
  .review:not(.has-selection) > .detail {
    display: flex;
  }
  .detail-empty {
    display: block;
  }
  .detail {
    position: sticky;
    top: var(--space-4);
    max-height: calc(100dvh - 2 * var(--space-4));
    overflow: auto;
  }
  .detail-back {
    display: none;
  }
}
@media (forced-colors: active) {
  .entry-row {
    border-color: Canvas;
  }
  .entry-row[aria-current="true"] {
    border-color: Highlight;
  }
}
</style>
