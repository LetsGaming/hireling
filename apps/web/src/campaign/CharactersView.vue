<script setup lang="ts">
import FileField from "../components/FileField.vue";
import { STALLED, useAskWhileSending, useAskWhileUnadded, useStalled } from "../admin/sending";
import { computed, onMounted, onUnmounted, ref, useId } from "vue";
import { RouterLink, useRoute } from "vue-router";
import AdminScreen from "../admin/AdminScreen.vue";
import ProblemNote from "../admin/ProblemNote.vue";
import { adminApi, ApiError, fileRefused, MAX_SHEET_BYTES, type Campaign, type Profile, type SheetImport } from "../admin/api";
import { NOT_MANAGING, useExplain } from "../admin/explain";
import { focusOn } from "../admin/focus";
import UnlockLink from "./UnlockLink.vue";

const hintId = useId();
/** The campaign of a password holder, who may not list all of them. */
const { fixed = undefined } = defineProps<{ fixed?: string }>();

const LIMIT_MB = MAX_SHEET_BYTES / 1024 / 1024;
const TOO_LARGE = `The file is too large. The limit is ${LIMIT_MB} MB.`;

const explain = useExplain();
const route = useRoute();
const campaigns = ref<Campaign[] | null>(null);
const profiles = ref<Profile[]>([]);
const campaign = ref("");
const profile = ref("");
const file = ref<File | null>(null);
const problem = ref("");
const busy = ref(false);
/** Read, and waiting for the choices below. */
const read = ref<SheetImport | null>(null);
/** The match picked for an unmatched name, by "character-kind-index"; empty keeps it as free text. */
const picked = ref<Record<string, string>>({});
const skipped = ref<number[]>([]);
const added = ref<string[] | null>(null);
const controller = new AbortController();
const percent = ref(0);
const stalled = useStalled(
  () => busy.value && !read.value,
  () => percent.value,
);
/** What is wrong with the chosen file, said at its field. */
const fileProblem = ref("");
const fileProblemId = useId();

async function load() {
  problem.value = "";
  try {
    const list = fixed
      ? adminApi.campaign(fixed).then(({ name, roomCode }) => [{ id: fixed, name, roomCode }])
      : adminApi.campaigns();
    [campaigns.value, profiles.value] = await Promise.all([list, adminApi.sheetProfiles()]);
    const from = campaigns.value.find((item) => item.id === route.query["campaign"]);
    campaign.value = (from ?? campaigns.value[0])?.id ?? "";
    profile.value = profiles.value[0]?.id ?? "";
  } catch (error) {
    // The routes exist only where an importer is configured.
    problem.value =
      error instanceof ApiError && error.status === 404 ? "This server has no importer." : explain(error);
  }
}
useAskWhileSending(() => busy.value);
useAskWhileUnadded(() => read.value !== null);
onMounted(load);
onUnmounted(() => {
  controller.abort();
  if (read.value) void adminApi.dropSheets(read.value.id).catch(() => undefined);
});

type Character = SheetImport["characters"][number];
type Warning = Character["warnings"][number];
const unmatched = (character: Character) => character.matches.filter((match) => !match.id);
/** Gear the book does not list and offers nothing for: a blanket, a letter. Nothing to decide. */
const plain = (character: Character) =>
  unmatched(character).filter((match) => match.kind === "item" && !match.suggestions.length);
const toDecide = (character: Character) => unmatched(character).filter((match) => !plain(character).includes(match));

const same = (a: Warning, b: Warning) => a.field === b.field && a.message === b.message;
/** What every sheet lacks is how the sheet is laid out, so it is said once. */
const onEvery = computed(() => {
  const all = read.value?.characters ?? [];
  if (all.length < 2) return [];
  return (all[0]?.warnings ?? []).filter((warning) => all.every((c) => c.warnings.some((other) => same(warning, other))));
});
const ownWarnings = (character: Character) =>
  character.warnings.filter((warning) => !onEvery.value.some((shared) => same(shared, warning)));
const matched = (character: Character) => character.matches.length - unmatched(character).length;
const key = (character: number, match: { kind: string; index: number }) => `${character}-${match.kind}-${match.index}`;

function choose(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null;
  problem.value = fileProblem.value = "";
}

async function upload() {
  if (busy.value) return;
  const sheets = file.value;
  problem.value = "";
  fileProblem.value = !sheets ? "Choose a PDF file first." : sheets.size > MAX_SHEET_BYTES ? TOO_LARGE : "";
  if (!sheets || fileProblem.value) return focusOn("input[name=file]");
  percent.value = 0;
  busy.value = true;
  added.value = null;
  try {
    read.value = await adminApi.readSheets(campaign.value, profile.value, sheets, controller.signal, (share) => {
      percent.value = Math.floor(share * 100);
    });
    picked.value = {};
    skipped.value = [];
  } catch (error) {
    if (!controller.signal.aborted) {
      const text = error instanceof ApiError && error.status === 413 ? TOO_LARGE : explain(error);
      if (fileRefused(error)) fileProblem.value = text;
      else problem.value = text;
    }
  } finally {
    busy.value = false;
  }
  await focusOn(fileProblem.value ? "input[name=file]" : problem.value ? ".problem" : "[data-found]");
}

/** The picker comes back empty, so the file read before must not stay chosen behind it. */
async function startOver() {
  // The reading is not kept on the server for another try.
  if (read.value) void adminApi.dropSheets(read.value.id).catch(() => undefined);
  read.value = null;
  file.value = null;
  await focusOn("input[name=file]");
}

async function commit() {
  const current = read.value;
  if (!current || busy.value) return;
  busy.value = true;
  problem.value = "";
  const choices = current.characters.flatMap((character) =>
    skipped.value.includes(character.index)
      ? []
      : unmatched(character).flatMap((match) => {
          const id = picked.value[key(character.index, match)];
          return id ? [{ character: character.index, kind: match.kind, index: match.index, id }] : [];
        }),
  );
  try {
    added.value = (await adminApi.commitSheets(current.id, choices, skipped.value)).added;
    read.value = null;
    file.value = null;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      read.value = null;
      problem.value = "This reading is gone. Upload the file again.";
    } else problem.value = explain(error);
  } finally {
    busy.value = false;
  }
  await focusOn(problem.value ? ".problem" : "[data-added]");
}

/** A key such as "pools.some-pool" shown as words. */
function fieldName(field: string): string {
  const words = (field.split(".").at(-1) ?? field).replace(/[-_]+/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const warningText = (message: string): string =>
  message === "No maximum on the sheet." ? "the sheet shows no maximum, so it is tracked without boxes." : message;
</script>

<template>
  <AdminScreen
    title="Import character sheets"
    subtitle="From filled-in sheets"
    :back="
      fixed
        ? { to: { name: 'manage', params: { id: fixed } }, label: 'Back to the campaign' }
        : { to: '/admin', label: 'Back to the checklist' }
    "
    :sign-out="!fixed"
  >
    <ProblemNote v-if="problem">
      <p>{{ problem }}</p>
      <UnlockLink
        v-if="problem === NOT_MANAGING && fixed"
        :campaign="fixed"
      />
      <button
        v-else-if="!campaigns"
        type="button"
        class="btn line"
        @click="load"
      >
        Try again
      </button>
    </ProblemNote>
    <div
      v-if="added"
      class="form"
    >
      <p
        tabindex="-1"
        data-added
      >
        {{ added.length ? `Added: ${added.join(", ")}. Each player can now claim their character.` : "Nobody was added." }}
      </p>
      <RouterLink
        class="btn primary"
        :to="{ name: fixed ? 'manage' : 'campaign', params: { id: campaign } }"
      >
        View the campaign
      </RouterLink>
      <button
        type="button"
        class="btn line"
        @click="added = null"
      >
        Import more sheets
      </button>
    </div>

    <p
      v-if="!campaigns && !problem"
      role="status"
    >
      Loading.
    </p>
    <div
      v-else-if="campaigns && !campaigns.length"
      class="form"
    >
      <p>There is no campaign yet. Start one, then import its sheets.</p>
      <RouterLink
        class="btn primary"
        to="/campaigns/new?from=admin"
      >
        Start a campaign
      </RouterLink>
    </div>
    <p v-else-if="campaigns && !profiles.length">
      The importer has no sheet layout. Add one to the importer, then reload this page.
    </p>
    <form
      v-else-if="campaigns && !read && !added"
      class="form"
      novalidate
      @submit.prevent="upload"
    >
      <label
        v-if="!fixed"
        class="field"
      >
        Campaign
        <select
          v-model="campaign"
          name="campaign"
        >
          <option
            v-for="item in campaigns"
            :key="item.id"
            :value="item.id"
          >{{ item.name }}, {{ item.roomCode }}</option>
        </select>
        <!-- A phone's select cuts a long name. -->
        <span
          class="hint chosen-full"
          aria-hidden="true"
        >{{ campaigns.find((item) => item.id === campaign)?.name }}</span>
      </label>
      <label class="field">
        Sheet layout
        <select
          v-model="profile"
          name="profile"
        >
          <option
            v-for="item in profiles"
            :key="item.id"
            :value="item.id"
          >{{ item.name }}</option>
        </select>
      </label>
      <label class="field">
        Sheets
        <FileField
          name="file"
          accept="application/pdf,.pdf"
          :chosen="file?.name"
          :aria-invalid="fileProblem ? true : undefined"
          :aria-describedby="fileProblem ? `${fileProblemId} ${hintId}` : hintId"
          @change="choose"
        />
        <span
          :id="hintId"
          class="hint"
          aria-hidden="true"
        >A PDF of at most {{ LIMIT_MB }} MB. It is deleted once it has been read. Only names are shown here.</span>
      </label>
      <p
        v-if="fileProblem"
        :id="fileProblemId"
        class="field-problem"
        role="alert"
      >
        {{ fileProblem }}
      </p>
      <p
        v-if="busy"
        role="status"
      >
        Reading the sheets. Keep this page open.
      </p>
      <p
        v-if="stalled"
        class="field-problem"
        role="alert"
      >
        {{ STALLED }}
      </p>
      <button
        type="submit"
        class="btn primary"
        :disabled="busy"
      >
        Read the sheets
      </button>
    </form>

    <form
      v-else-if="read"
      class="form resolve"
      novalidate
      @submit.prevent="commit"
    >
      <p
        tabindex="-1"
        data-found
      >
        {{ read.characters.length }} {{ read.characters.length === 1 ? "character" : "characters" }} found. Nothing is
        added until you press "Add to the campaign" at the bottom.
      </p>
      <p class="sub">
        Names the book knows are linked to its rules. A name it does not know stays plain text on the character, which
        suits things like a blanket. Where a list is offered, you can pick the rule entry that fits.
      </p>
      <details v-if="onEvery.length">
        <summary>Not on any of these sheets ({{ onEvery.length }})</summary>
        <ul>
          <li
            v-for="(warning, at) in onEvery"
            :key="at"
          >
            {{ fieldName(warning.field) }}: {{ warningText(warning.message) }}
          </li>
        </ul>
      </details>
      <fieldset
        v-for="character in read.characters"
        :key="character.index"
        class="sheet"
      >
        <legend>{{ character.name }}</legend>
        <p v-if="character.exists">
          A character of this name is in the campaign already.
        </p>
        <template v-if="!skipped.includes(character.index)">
          <ul v-if="ownWarnings(character).length">
            <li
              v-for="(warning, at) in ownWarnings(character)"
              :key="at"
            >
              {{ fieldName(warning.field) }}: {{ warningText(warning.message) }}
            </li>
          </ul>
          <p
            v-if="matched(character)"
            class="sub"
          >
            {{ matched(character) }} {{ matched(character) === 1 ? "name" : "names" }} matched the rules.
          </p>
          <component
            :is="match.suggestions.length ? 'label' : 'p'"
            v-for="match in toDecide(character)"
            :key="key(character.index, match)"
            class="field"
          >
            {{ match.label }} ({{ match.kind }}): not found in the book{{ match.suggestions.length ? ". Link it to a rule entry?" : ", kept as plain text" }}
            <select
              v-if="match.suggestions.length"
              :name="`match-${key(character.index, match)}`"
              :value="picked[key(character.index, match)] ?? ''"
              @change="picked[key(character.index, match)] = ($event.target as HTMLSelectElement).value"
            >
              <option value="">
                No, keep as plain text
              </option>
              <option
                v-for="suggestion in match.suggestions"
                :key="suggestion.id"
                :value="suggestion.id"
              >
                {{ suggestion.label }}
              </option>
            </select>
          </component>
          <details v-if="plain(character).length">
            <summary>
              {{ plain(character).length }} {{ plain(character).length === 1 ? "item" : "items" }} kept as plain text
            </summary>
            <ul>
              <li
                v-for="match in plain(character)"
                :key="key(character.index, match)"
              >
                {{ match.label }}
              </li>
            </ul>
          </details>
        </template>
        <label class="check">
          <input
            v-model="skipped"
            type="checkbox"
            class="tick"
            :name="`skip-${character.index}`"
            :value="character.index"
          >Skip this character
        </label>
      </fieldset>
      <p class="sub">
        They join {{ campaigns?.find((item) => item.id === campaign)?.name }}.
      </p>
      <button
        type="submit"
        class="btn primary"
        :disabled="busy || skipped.length === read.characters.length"
      >
        Add to the campaign
      </button>
      <button
        type="button"
        class="btn line"
        :disabled="busy"
        @click="startOver"
      >
        Start over
      </button>
    </form>
  </AdminScreen>
</template>

<style>
.resolve summary {
  padding-block: var(--space-3);
  cursor: pointer;
}
.sheet {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  margin: 0;
  padding: var(--space-3);
  border: 1px solid var(--rule);
  border-radius: var(--radius-sheet);
}
.sheet legend {
  padding: 0 var(--space-1);
  font: 700 1.25rem/1.3 var(--font-serif);
}
</style>
