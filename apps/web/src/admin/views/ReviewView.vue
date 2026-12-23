<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, provide, reactive, ref, useTemplateRef, watch } from "vue";
import { onBeforeRouteLeave, onBeforeRouteUpdate, RouterLink, useRoute, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import AdminScreen from "../AdminScreen.vue";
import ChoiceLink from "../../components/ChoiceLink.vue";
import { tableApi } from "../../table/api";
import { device } from "../../table/device";
import { TOUCH_ONLY, useMedia } from "../../table/media";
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
import { linksOf, search, tally, topSections, within } from "../links";
import SectionStatus from "../SectionStatus.vue";
import ProblemNote from "../ProblemNote.vue";
import UpdateRulebook from "../UpdateRulebook.vue";

/** A whole book has too many entries to draw at once on a phone. */
const CHUNK = 100;

const { id } = defineProps<{ id: string }>();
const route = useRoute();
const router = useRouter();
const explain = useExplain();
/** The session ended with an edit on screen. Signing in elsewhere keeps it. */
const lapsed = ref(false);

const entries = ref<ReviewEntry[] | null>(null);
const playerEdition = ref(false);
const fileName = ref<string | null>(null);
const missingGoals = ref<{ label: string; field: string; values: string[] } | null>(null);
const words = ref("");
/** The one GM-only entry the reviewer opened. It is dropped as soon as another entry is chosen. */
const revealed = ref<ReviewEntry | null>(null);
const filters = reactive<Filters>({ list: "", confidence: "", status: "" });
const limit = ref(CHUNK);
const busy = ref(false);
const problem = ref("");
const entryProblem = ref("");
const notice = ref("");
const asking = ref<"bulk" | "finish" | null>(null);
const touch = useMedia(TOUCH_ONLY);
const refusal = ref<({ message: string } & ReturnType<typeof explainProblems>) | null>(null);
/** Set once the accepted entries are saved as the rulebook. */
const wasSaved = ref(false);
const startedAs = ref("");
/** What the last bulk acceptance of a section changed, so that it can be taken back. */
const undoable = ref<number[]>([]);
/** The same for the accept of the sure entries, as the server named them. */
const undoableBulk = ref<{ list: string; id: string }[]>([]);
/** The filters are folded away on a phone, until asked for. */
const filtering = ref(false);
const saved = ref<{ name: string; behind: { id: string; name: string; taken: boolean }[] } | null>(null);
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
const searching = computed(() => words.value.trim() !== "");
const hits = computed(() => new Map(search(entries.value ?? [], words.value).map((hit) => [hit.index, hit.snippet])));
const listed = computed(() =>
  (entries.value ?? []).flatMap((entry, index) =>
    matches(entry, filters) && (!searching.value || hits.value.has(index)) ? [index] : [],
  ),
);
const sections = computed(() =>
  topSections(entries.value ?? []).map((index) => ({
    index,
    title: distinctTitle(entries.value ?? [], index),
    counts: tally(entries.value ?? [], within(entries.value ?? [], index)),
  })),
);
const gmEntries = computed(() =>
  (entries.value ?? []).flatMap((entry, index) => (entry.audience === "gm" ? [index] : [])),
);
const links = computed(() =>
  current.value ? linksOf(entries.value ?? [], current.value) : { parent: null, linked: null, sections: [], listed: [] },
);
const openBelow = computed(() =>
  selected.value === null || current.value?.list !== "ruleEntries"
    ? []
    : within(entries.value ?? [], selected.value).filter((index) => entries.value?.[index]?.status === "pending"),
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
const signature = () => (entries.value ?? []).map((e) => `${e.status}${e.edited ? "e" : ""}`).join();
const changed = computed(() => signature() !== startedAs.value);
const filtersSet = computed(() => Object.values(filters).filter(Boolean).length);
const sure = computed(() => (entries.value ?? []).filter((e) => e.status === "pending" && e.confidence === "high"));
const gmAmong = (list: ReviewEntry[]) => list.filter((e) => e.audience === "gm").length;
const unsure = computed(
  () => (entries.value ?? []).filter((e) => e.status === "pending" && e.confidence !== "high").length,
);
const gmPending = computed(() => gmAmong((entries.value ?? []).filter((e) => e.status === "pending")));
/** What finishing now would leave out, by kind. GM entries are only counted as a whole. */
const leftOut = computed(() => {
  const open = (entries.value ?? []).filter((e) => e.status === "pending" && e.audience !== "gm");
  return Object.entries(LISTS).flatMap(([name, [one, many]]) => {
    const count = open.filter((e) => e.list === name).length;
    return count ? [{ name, text: plural(count, one.toLowerCase(), many.toLowerCase()) }] : [];
  });
});
/** Why finishing would save an empty rulebook, where only what is accepted now is counted. */
const empty = computed(() => {
  if (counts.value.accepted) return "";
  if (!entries.value?.length) return "Nothing would be saved: nothing was read from this book.";
  return "Nothing would be saved: no entry is accepted.";
});
/** Nothing is accepted and nothing is left that finishing could accept. */
const nothing = computed(() => {
  if (counts.value.pending) return "";
  if (wasSaved.value && !changed.value) return "This review is already saved. Change an entry to save a new version.";
  return empty.value;
});
const inWords = new Intl.ListFormat("en-GB");
/** What the table loses without the open entries of a kind, by name. */
const consequences = computed(() => {
  const open = (list: ReviewEntry["list"]) =>
    (entries.value ?? []).filter((e) => e.list === list && e.status === "pending" && e.audience !== "gm").map(entryTitle);
  const pools = open("pools");
  const tests = open("testCategories");
  return [
    pools.length ? `Without ${inWords.format(pools)}, sheets cannot count ${pools.length === 1 ? "it" : "them"}.` : "",
    tests.length
      ? `Without ${inWords.format(tests)}, players cannot declare ${tests.length === 1 ? "that test" : "those tests"}. With no test type at all, there is no Declare button.`
      : "",
  ].filter(Boolean);
});
const previous = computed(() => listed.value.findLast((i) => selected.value !== null && i < selected.value));
const following = computed(() => listed.value.find((i) => selected.value !== null && i > selected.value));

watch([filters, words], () => (limit.value = CHUNK));
watch(selected, () => {
  undoable.value = [];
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
      fileName.value = job.fileName;
      missingGoals.value =
        job.goal && job.missingGoalValues.length
          ? { label: job.goal.label, field: job.goal.field, values: job.missingGoalValues }
          : null;
      wasSaved.value = job.saved;
      entries.value = await adminApi.entries(id);
      startedAs.value = signature();
    }
  } catch (error) {
    problem.value = explain(error);
  }
}

/** `step` adds a history step, so that Back returns from a section to where it was opened. */
async function select(index: number | null, step = false) {
  const from = selected.value;
  const query = index === null ? {} : { entry: String(index) };
  // Opening from the list adds a history step, so the phone's back button returns to the list.
  const failure = await router[from === null || step ? "push" : "replace"]({ query });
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

/** Single keys for the entry on screen. They can be switched off, and never act while something is typed or asked. */
function shortcut(event: KeyboardEvent) {
  if (!device.keys || event.ctrlKey || event.metaKey || event.altKey || event.repeat || event.defaultPrevented) return;
  if ((event.target as Element).closest?.("input:not([type=checkbox]), textarea, select, [contenteditable]")) return;
  const entry = current.value;
  if (!entry || saved.value || asking.value || leaving.value || busy.value || detail.value?.isEditing()) return;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (key === "ArrowLeft") void go(previous.value);
  else if (key === "ArrowRight") void go(following.value);
  else if (!entry.body) return;
  else if (key === "a" && entry.status !== "accepted") void setStatus("accepted");
  else if (key === "s" && entry.status !== "skipped") void setStatus("skipped");
  else if (key === "e") void detail.value?.edit();
  else return;
  event.preventDefault();
}
onMounted(() => window.addEventListener("keydown", shortcut));
onUnmounted(() => window.removeEventListener("keydown", shortcut));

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
  lapsed.value = false;
  try {
    await work();
    return true;
  } catch (error) {
    lapsed.value = error instanceof ApiError && error.status === 401 && Boolean(detail.value?.isDirty());
    entryProblem.value = lapsed.value
      ? "Your admin session ended. Your edit is still here: sign in, then save again."
      : explain(error);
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

/** The pointer is still over the same button when the view moves on to the next entry. */
const SETTLE_MS = 400;
let advancedAt = 0;

async function setStatus(status: ReviewStatus) {
  if (status !== "pending" && Date.now() - advancedAt < SETTLE_MS) return;
  const index = selected.value;
  const entry = index === null ? undefined : entries.value?.[index];
  if (index === null || !entry) return;
  // Found before the change, which can take this entry out of a filtered list.
  const next = status === "pending" ? undefined : nextAfter(index);
  const saved = await act(async () => {
    await adminApi.setStatus(id, entry, status);
    entry.status = status;
  });
  if (!saved || selected.value !== index) return;
  if (next !== undefined) {
    advancedAt = Date.now();
    return select(next);
  }
  await focusOn("h2", pane.value);
  // Shown, and so focusable, only where the toolbar with its Finish is hidden.
  if (!counts.value.pending) await focusOn("[data-all-checked]", pane.value);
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
  });
}

async function removePicture(picture: string): Promise<boolean> {
  const entry = current.value;
  if (!entry) return false;
  return act(async () => {
    await adminApi.removePicture(id, picture);
    entry.pictures = entry.pictures?.filter((held) => held.id !== picture) ?? [];
    await focusOn("h2", pane.value);
  });
}

async function finishing(work: () => Promise<void>) {
  if (!(await mayLeave())) return;
  busy.value = true;
  asking.value = null;
  problem.value = "";
  notice.value = "";
  refusal.value = null;
  // Only what was done last can be taken back.
  undoable.value = [];
  undoableBulk.value = [];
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

async function ask(value: "bulk" | "finish" | null) {
  const was = asking.value;
  asking.value = value;
  await focusOn(value ? ".toolbar [data-safe]" : `[data-ask="${was}"]`);
}

const acceptSure = () =>
  finishing(async () => {
    const { accepted, entries: taken } = await adminApi.acceptHigh(id);
    await reload();
    undoableBulk.value = taken ?? [];
    notice.value = `${plural(accepted, "entry", "entries")} accepted.`;
  });

function undoBulk() {
  const taken = undoableBulk.value;
  return finishing(async () => {
    await adminApi.unaccept(id, taken);
    await reload();
    notice.value = "Taken back.";
  });
}

async function saveBook() {
  const { systemId } = await adminApi.seed(id);
  // The book is saved by now; what comes next is only offered where it can be read.
  const [systems, campaigns] = await Promise.all([
    tableApi.systems().catch(() => []),
    adminApi.campaignDetails().catch(() => []),
  ]);
  const name = systems.find((system) => system.id === systemId)?.name ?? "The rulebook";
  wasSaved.value = true;
  startedAs.value = signature();
  saved.value = {
    name,
    behind: campaigns
      .filter((campaign) => campaign.systemId === systemId && campaign.version < campaign.latest)
      .map((campaign) => ({ id: campaign.id, name: campaign.name, taken: false })),
  };
}

async function acceptOpen() {
  if (leftOut.value.length) await adminApi.acceptRest(id);
  // Takes the GM's entries in without reading any of them.
  if (gmPending.value) await adminApi.acceptGmUnseen(id);
  await reload();
}

const finishWithout = () => finishing(saveBook);
const finishWithAll = () =>
  finishing(async () => {
    await acceptOpen();
    await saveBook();
  });
const finish = () => (counts.value.pending ? ask("finish") : finishWithout());

const retryLabel = computed(() => {
  const count = refusal.value?.needed.length ?? 0;
  if (count) return `Accept the ${plural(count, "needed entry", "needed entries")} and try again`;
  return refusal.value?.hidden && counts.value.pending ? "Accept what is still open and try again" : "";
});

function retry() {
  const { needed = [], hidden = false } = refusal.value ?? {};
  return finishing(async () => {
    if (needed.length) {
      for (const index of needed) {
        const entry = entries.value?.[index];
        if (entry) await adminApi.setStatus(id, entry, "accepted");
      }
      if (hidden && gmPending.value) await adminApi.acceptGmUnseen(id);
      await reload();
    } else await acceptOpen();
    await saveBook();
  });
}

const acceptSection = () =>
  act(async () => {
    const done: number[] = [];
    try {
      for (const index of openBelow.value) {
        const entry = entries.value?.[index];
        if (!entry) continue;
        await adminApi.setStatus(id, entry, "accepted");
        entry.status = "accepted";
        done.push(index);
      }
    } finally {
      undoableBulk.value = [];
      undoable.value = done;
      notice.value = done.length ? `${plural(done.length, "entry", "entries")} accepted.` : "";
    }
    await focusOn(".notice");
  });

const undoSection = () =>
  act(async () => {
    const back = undoable.value;
    undoable.value = [];
    for (const index of back) {
      const entry = entries.value?.[index];
      if (!entry) continue;
      await adminApi.setStatus(id, entry, "pending");
      entry.status = "pending";
    }
    notice.value = "";
    await focusOn("h2", pane.value);
  });

async function acceptUnopened() {
  await finishing(async () => {
    const { accepted } = await adminApi.acceptGmUnseen(id);
    await reload();
    notice.value = `${plural(accepted, "GM-only entry", "GM-only entries")} accepted unopened.`;
  });
  if (notice.value) await select(null);
}

async function take(campaign: { id: string; taken: boolean }) {
  busy.value = true;
  problem.value = "";
  try {
    await adminApi.updateCampaign(campaign.id);
    campaign.taken = true;
  } catch (error) {
    problem.value = explain(error);
  } finally {
    busy.value = false;
  }
  await focusOn(problem.value ? ".page-problem" : ".notice");
}

async function reopen() {
  saved.value = null;
  await select(null);
}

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
    :title="saved ? 'Rulebook saved' : 'Review the book'"
    :subtitle="fileName ?? undefined"
    wide
    sign-out
    :loaded="Boolean(entries || problem)"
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
    <template v-if="entries && saved">
      <p>
        {{ saved.name }} is saved with {{ plural(counts.accepted, "entry", "entries") }}.
        <template v-if="counts.pending + counts.skipped">
          {{ counts.pending + counts.skipped }} {{ counts.pending + counts.skipped === 1 ? "was" : "were" }} left out.
        </template>
        New campaigns use it. A campaign that already runs takes it only when you say so.
      </p>
      <p
        class="notice"
        role="status"
        tabindex="-1"
      >
        <template v-if="saved.behind.some((campaign) => campaign.taken)">
          <AppIcon name="ok" /> Now on the new version:
          {{ saved.behind.filter((c) => c.taken).map((c) => c.name).join(", ") }}.
        </template>
      </p>
      <h2>What next</h2>
      <div class="what-next">
        <UpdateRulebook
          v-for="campaign in saved.behind.filter((c) => !c.taken)"
          :key="campaign.id"
          :campaign="campaign.name"
          :busy="busy"
          @update="take(campaign)"
        />
        <ChoiceLink
          to="/campaigns/new?from=admin"
          label="Start a campaign"
          hint="Play yourself, alone or with others"
          :next="!saved.behind.length"
        />
        <ChoiceLink
          :to="{ name: 'invite' }"
          label="Give someone an invite code"
          hint="They start their own campaign"
        />
        <RouterLink
          class="btn line"
          :to="{ name: 'admin' }"
        >
          Back to the checklist
        </RouterLink>
        <button
          type="button"
          class="link"
          @click="reopen"
        >
          Open the review again
        </button>
      </div>
    </template>
    <template v-else-if="entries">
      <section
        class="toolbar"
        :class="{ 'has-selection': selected !== null }"
        aria-label="Review progress"
      >
        <p
          v-if="counts.pending"
          class="instruction"
        >
          Check the doubtful ones, then accept the rest.
        </p>
        <p
          v-if="wasSaved && !changed"
          class="instruction"
          role="status"
        >
          <AppIcon name="ok" /> A rulebook is already saved from this review.
        </p>
        <p
          v-if="counts.pending"
          class="instruction sub"
        >
          High confidence: the importer read it cleanly. To check: the reason on the entry says what to look at. Low
          confidence: likely wrong or incomplete, compare it with the book.
        </p>
        <p
          v-if="missingGoals"
          class="instruction sub"
          data-goal-missing
        >
          No {{ missingGoals.label.toLowerCase() }} table was found for these values of {{ missingGoals.field }}:
          {{ missingGoals.values.join(", ") }}. The book may have one the importer missed or merged.
        </p>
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
            v-if="sure.length || !wasSaved"
            type="button"
            class="btn"
            :class="sure.length ? 'primary' : 'line'"
            :disabled="busy || !sure.length"
            data-ask="bulk"
            @click="ask('bulk')"
          >
            Accept {{ sure.length }} high-confidence
          </button>
          <button
            type="button"
            class="btn"
            :class="sure.length ? 'line' : 'primary'"
            :disabled="busy || !!nothing"
            data-ask="finish"
            @click="finish"
          >
            Finish
          </button>
          <p
            v-if="nothing"
            class="sub"
          >
            {{ nothing }}
          </p>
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
          <template v-else>
            <p>
              {{ plural(counts.accepted, "entry", "entries") }} will be used at the table.
              {{ counts.pending }} {{ counts.pending === 1 ? "is" : "are" }} still open:
            </p>
            <ul class="left-out">
              <li
                v-for="item in leftOut"
                :key="item.name"
              >
                {{ item.text }}
              </li>
            </ul>
            <p v-if="gmPending">
              {{ gmPending }} {{ gmPending === 1 ? "is GM-only. It is" : "are GM-only. They are" }} accepted without being shown to you.
            </p>
            <p
              v-for="line in consequences"
              :key="line"
            >
              {{ line }}
            </p>
            <p v-if="unsure && unsure !== counts.pending">
              {{ unsure }} of the open entries {{ unsure === 1 ? "is" : "are" }} marked To check or worse.
            </p>
            <p v-if="empty">
              {{ empty }} You cannot finish without the open entries.
            </p>
          </template>
          <div class="actions">
            <template v-if="asking === 'finish'">
              <button
                type="button"
                class="btn line"
                :disabled="busy"
                @click="finishWithAll"
              >
                Accept these {{ counts.pending }} and finish
              </button>
              <button
                type="button"
                class="btn line"
                :disabled="busy || !!empty"
                @click="finishWithout"
              >
                Finish without them
              </button>
            </template>
            <button
              v-else
              type="button"
              class="btn primary"
              :disabled="busy"
              @click="acceptSure"
            >
              Accept {{ plural(sure.length, "entry", "entries") }}
            </button>
            <button
              type="button"
              class="btn"
              :class="asking === 'finish' ? 'primary' : 'line'"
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
        <template v-if="notice">
          <AppIcon name="ok" /> {{ notice }}
          <button
            v-if="undoable.length || undoableBulk.length"
            type="button"
            class="link"
            :disabled="busy"
            @click="undoable.length ? undoSection() : undoBulk()"
          >
            Undo
          </button>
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
          {{
            counts.skipped
              ? "Accept the skipped entries again, or open the GM entry after its warning and correct it here."
              : "Open the GM entry after its warning and correct it here. It shows what only the GM should read."
          }}
        </p>
        <button
          v-if="retryLabel"
          type="button"
          class="btn primary"
          :disabled="busy"
          @click="retry"
        >
          {{ retryLabel }}
        </button>
        <div class="actions">
          <button
            v-if="refusal.hasGm && counts.skipped"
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
          <label class="field">
            Search what was read
            <input
              v-model="words"
              type="search"
              name="search"
              autocomplete="off"
            >
          </label>
          <template v-if="!searching && sections.length">
            <h2>Sections of the book</h2>
            <ul class="entry-list">
              <li
                v-for="section in sections"
                :key="section.index"
              >
                <button
                  type="button"
                  class="section-row"
                  :data-section="section.index"
                  :aria-current="section.index === selected ? 'true' : undefined"
                  @click="select(section.index)"
                >
                  <span class="entry-title">{{ section.title }}</span>
                  <SectionStatus :counts="section.counts" />
                </button>
              </li>
              <li v-if="gmEntries.length">
                <button
                  type="button"
                  class="section-row"
                  @click="select(gmEntries[0] ?? null)"
                >
                  <span class="entry-title">For the GM</span>
                  <SectionStatus :counts="tally(entries, gmEntries)" />
                </button>
              </li>
            </ul>
            <h2>All entries</h2>
          </template>
          <button
            type="button"
            class="btn line filters-toggle"
            :aria-expanded="filtering"
            @click="filtering = !filtering"
          >
            Filters<template v-if="filtersSet">
              ({{ filtersSet }} set)
            </template>
          </button>
          <div
            class="filters"
            :class="{ folded: !filtering }"
          >
            <label class="field">
              Kind of entry
              <select v-model="filters.list">
                <option value="">All kinds</option>
                <option
                  v-for="[name, names] in kinds"
                  :key="name"
                  :value="name"
                >{{ names[1] }}</option>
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
          <p
            class="sub"
            role="status"
          >
            {{ plural(listed.length, "entry", "entries") }}{{ searching ? " found" : ", doubtful first" }}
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
                <span
                  v-if="searching && hits.get(index)"
                  class="snippet"
                >{{ hits.get(index) }}</span>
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
            <p v-if="searching">
              Nothing that was read matches. GM-only entries are not searched.
            </p>
            <p v-else>
              {{ entries.length ? "No entry matches these filters." : "Nothing was read from this book." }}
            </p>
            <button
              v-if="entries.length && !searching"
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
              :data-shortcut="device.keys ? '←' : undefined"
              :aria-keyshortcuts="device.keys ? 'ArrowLeft' : undefined"
              :disabled="previous === undefined"
              @click="go(previous)"
            >
              Previous entry
            </button>
            <button
              type="button"
              class="btn line"
              :data-shortcut="device.keys ? '→' : undefined"
              :aria-keyshortcuts="device.keys ? 'ArrowRight' : undefined"
              :disabled="following === undefined"
              @click="go(following)"
            >
              Next entry
            </button>
          </nav>
          <div
            v-if="current && !counts.pending"
            class="all-checked"
            tabindex="-1"
            data-all-checked
          >
            <p><AppIcon name="ok" /> All checked.</p>
            <button
              type="button"
              class="btn primary"
              :disabled="busy || !!nothing"
              @click="finish"
            >
              Finish
            </button>
            <p
              v-if="nothing"
              class="sub"
            >
              {{ nothing }}
            </p>
          </div>
          <EntryDetail
            v-if="current"
            :key="`${current.list}/${current.id}`"
            ref="detail"
            :player-edition="playerEdition"
            :job-id="id"
            :entry="current"
            :busy="busy"
            :problem="entryProblem"
            :lapsed="lapsed"
            :gm-pending="gmPending"
            :save="save"
            :remove-picture="removePicture"
            :entries="entries"
            :links="links"
            :open-here="openBelow.length"
            :keys="device.keys"
            @open="open"
            @accept-unopened="acceptUnopened"
            @leave="leaveForGm"
            @accept="setStatus('accepted')"
            @skip="setStatus('skipped')"
            @pending="setStatus('pending')"
            @back="select(null)"
            @go="(index) => select(index, true)"
            @accept-section="acceptSection"
          />
          <label
            v-if="current && !touch"
            class="setting"
          >
            <span><b>Keyboard shortcuts</b><br><span class="sub">A accept, S skip, E edit, left and right arrows for the previous and next entry.</span></span>
            <input
              v-model="device.keys"
              name="shortcuts"
              type="checkbox"
              class="tick"
            >
          </label>
          <p
            v-else-if="!current"
            class="detail-empty sub"
          >
            Choose an entry to read it.
          </p>
        </div>
      </div>
    </template>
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
  flex: 1 1 100%;
  gap: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-control);
}
.instruction {
  flex-basis: 100%;
}
.all-checked {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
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
.what-next {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
/* Not a grid: inside the wrapping toolbar its height is measured as one column, which leaves a gap. */
.confirm .left-out {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-6);
}
.snippet {
  font-weight: 400;
}
.entry-row,
.section-row {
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
.entry-row:hover,
.section-row:hover {
  border-color: var(--rule-strong);
}
.entry-row[aria-current="true"],
.section-row[aria-current="true"] {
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
/* Stays in reach while a long entry is read. In em, so that where enlarged text makes it tall it scrolls away. */
@media (min-height: 30em) and (min-width: 20em) {
  .step-entries {
    position: sticky;
    top: var(--head-room, 0px);
    z-index: 1;
    padding-block: var(--space-2);
    background: var(--paper);
  }
  /* A control that takes the focus stops clear of it, in the page and in the pane of its own. */
  html:has(.step-entries) {
    scroll-padding-top: calc(var(--head-room, 0px) + 5.5rem);
  }
  .detail {
    scroll-padding-top: 5.5rem;
  }
  .detail {
    scroll-padding-bottom: 5.5rem;
  }
}
/* In em, so that enlarged text folds them too. */
@media (width < 60em) {
  .filters.folded {
    display: none;
  }
}
@media (min-width: 60em) {
  .filters-toggle {
    display: none;
  }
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
    top: calc(var(--head-room, 0px) + var(--space-4));
    max-height: calc(100dvh - var(--head-room, 0px) - 2 * var(--space-4));
    overflow: auto;
  }
  /* The pane scrolls by itself here, so the header is not above its own bar. */
  .detail:not(:has(.save-bar)) .step-entries {
    top: 0;
  }
  /* While a form is open the page scrolls it, so that its save bar stays at the foot of the window. */
  .detail:has(.save-bar) {
    position: static;
    max-height: none;
    overflow: visible;
  }
  .detail-back,
  .all-checked {
    display: none;
  }
}
@media (forced-colors: active) {
  .entry-row,
  .section-row {
    border-color: Canvas;
  }
  .entry-row[aria-current="true"],
  .section-row[aria-current="true"] {
    border-color: Highlight;
  }
}
</style>
