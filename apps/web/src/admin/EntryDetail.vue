<script setup lang="ts">
import { plainText } from "@hireling/shared";
import { computed, inject, ref, useId } from "vue";
import AppIcon from "../components/AppIcon.vue";
import BookLink from "./BookLink.vue";
import {
  describe,
  entryTitle,
  type Field,
  fieldLabel,
  fromFields,
  type NameOf,
  POOL_HINTS,
  PROSE_KEYS,
  type ReviewEntry,
  toFields,
  wordsOf,
} from "./entries";
import { TARGETS } from "./shapes";
import EntryMeta from "./EntryMeta.vue";
import EntryPictures from "./EntryPictures.vue";
import { focusOn } from "./focus";
import { type Links, prose } from "./links";
import ProblemNote from "./ProblemNote.vue";
import RowsEditor from "./RowsEditor.vue";

const hintId = useId();

/** Already shown in the heading and the line under it, or the importer's own mark. */
const HEADED = new Set(["id", "title", "label", "audience", "setting"]);
/** Shown as links to the sections they name. */
const LINKED = new Set(["parent", "ruleEntry"]);

const { jobId, entry, busy, problem, lapsed, gmPending, playerEdition, save, entries, links, openHere, keys, removePicture } = defineProps<{
  /** Whether single keys act, so that the buttons name theirs. */
  keys: boolean;
  entries: ReviewEntry[];
  links: Links;
  /** How many entries of this section and below it are still pending. */
  openHere: number;
  jobId: string;
  playerEdition: boolean;
  /** With its body only if the reviewer may see it. */
  entry: ReviewEntry;
  busy: boolean;
  problem: string;
  lapsed: boolean;
  /** How many GM-only entries of the whole draft are still pending. */
  gmPending: number;
  save: (body: Record<string, unknown>) => Promise<boolean>;
  removePicture: (picture: string) => Promise<boolean>;
}>();
const emit = defineEmits<{
  open: [];
  acceptUnopened: [];
  leave: [];
  accept: [];
  skip: [];
  pending: [];
  back: [];
  go: [index: number];
  acceptSection: [];
}>();

const root = ref<HTMLElement>();
const fields = ref<Field[] | null>(null);
/** The fields as editing began, to tell whether anything was changed. */
const before = ref("");
const invalid = ref<{ at: string; problem: string } | null>(null);
const asking = ref(false);
const shown = computed(() =>
  Object.entries(entry.body ?? {}).filter(([key]) => !HEADED.has(key) && !LINKED.has(key)),
);
const titleAt = (index: number) => entryTitle(entries[index] as ReviewEntry);
const nameOf: NameOf = (lists, id) => {
  const found = entries.find((other) => other.id === id && lists.includes(other.list));
  return found ? entryTitle(found) : wordsOf(id);
};
const targets = inject(TARGETS, () => []);
/** What a naming field offers, keeping a current value that is not among them so it is never lost. */
function namesFor(field: Field) {
  const offered = targets(field.lists ?? []);
  const known = !field.value || offered.some(([id]) => id === field.value);
  return known ? offered : [[field.value, wordsOf(field.value)] as const, ...offered];
}
/** A rule's text is read as its words here; the form below holds it with its marks. */
const valueText = (key: string, value: unknown): string =>
  entry.list === "ruleEntries" && key === "text" && typeof value === "string"
    ? plainText(value)
    : describe(value, nameOf, key);
const explanation = computed(() => (links.linked === null ? [] : prose(entries[links.linked] as ReviewEntry)));
const lists = computed(() =>
  [
    { heading: "Sub-sections", indexes: links.sections },
    { heading: "Listed in this section", indexes: links.listed },
  ].filter((list) => list.indexes.length),
);

const FIRST_CONTROL = "form :is(input, select, textarea, [data-add])";

async function edit() {
  fields.value = toFields(entry.body ?? {});
  before.value = JSON.stringify(fields.value);
  invalid.value = null;
  await focusOn(FIRST_CONTROL, root.value);
}

async function close(focus: string) {
  fields.value = null;
  await focusOn(focus, root.value);
}

async function submit() {
  const parsed = fromFields(entry.body ?? {}, fields.value ?? []);
  invalid.value = "problem" in parsed ? parsed : null;
  if ("at" in parsed) await focusOn(`[name="${parsed.at}"]`, root.value);
  else if (await save(parsed.body)) await close("h2");
}

async function ask(value: boolean) {
  asking.value = value;
  await focusOn(value ? "[data-safe]" : "[data-ask]", root.value);
}

defineExpose({
  edit,
  isEditing: () => fields.value !== null,
  isDirty: () => !!fields.value && JSON.stringify(fields.value) !== before.value,
  discard: () => (fields.value = null),
  focusForm: () => focusOn(FIRST_CONTROL, root.value),
});

const hintFor = (key: string): string => (entry.list === "pools" && Object.hasOwn(POOL_HINTS, key) ? (POOL_HINTS[key] ?? "") : "");
</script>

<template>
  <article
    ref="root"
    class="detail-entry"
  >
    <button
      type="button"
      class="link detail-back"
      @click="emit('back')"
    >
      <AppIcon
        name="back"
        :size="18"
      />Back to the list
    </button>
    <header class="detail-head">
      <h2 tabindex="-1">
        {{ entryTitle(entry) }}
      </h2>
      <EntryMeta :entry="entry" />
      <p
        v-if="links.parent !== null"
        class="crumb"
      >
        Part of
        <button
          type="button"
          class="link"
          @click="emit('go', links.parent)"
        >
          {{ titleAt(links.parent) }}
        </button>
      </p>
    </header>

    <ProblemNote v-if="problem">
      <p>{{ problem }}</p>
      <a
        v-if="lapsed"
        class="link"
        href="/admin/sign-in"
        target="_blank"
      >Sign in in a new tab</a>
    </ProblemNote>

    <div
      v-if="!entry.body"
      class="fold"
    >
      <p>This entry is for the GM. Opening it shows content that a player must not see.</p>
      <p v-if="gmPending">
        Accept unopened takes in every pending GM-only entry ({{ gmPending }}) without showing any.
      </p>
      <div
        v-if="asking"
        class="actions"
      >
        <button
          type="button"
          class="btn primary"
          :disabled="busy"
          @click="emit('acceptUnopened')"
        >
          Accept {{ gmPending }} unopened
        </button>
        <button
          type="button"
          class="btn line"
          data-safe
          @click="ask(false)"
        >
          Keep reviewing
        </button>
      </div>
      <div
        v-else
        class="actions"
      >
        <button
          type="button"
          class="btn primary"
          :disabled="busy"
          @click="emit('leave')"
        >
          Leave for the GM
        </button>
        <button
          type="button"
          class="btn line"
          :disabled="busy"
          @click="emit('open')"
        >
          Open anyway
        </button>
        <button
          type="button"
          class="btn line"
          :disabled="busy || !gmPending"
          data-ask
          @click="ask(true)"
        >
          Accept unopened
        </button>
      </div>
    </div>

    <template v-else>
      <div
        v-if="!fields"
        class="actions"
      >
        <button
          type="button"
          class="btn primary"
          :data-shortcut="keys ? 'A' : undefined"
          :aria-keyshortcuts="keys ? 'a' : undefined"
          :disabled="busy || entry.status === 'accepted'"
          @click="emit('accept')"
        >
          Accept
        </button>
        <button
          type="button"
          class="btn line"
          :data-shortcut="keys ? 'S' : undefined"
          :aria-keyshortcuts="keys ? 's' : undefined"
          :disabled="busy || entry.status === 'skipped'"
          @click="emit('skip')"
        >
          Skip
        </button>
        <button
          v-if="entry.status !== 'pending'"
          type="button"
          class="btn line"
          :disabled="busy"
          @click="emit('pending')"
        >
          Back to pending
        </button>
        <button
          type="button"
          class="btn line"
          :disabled="busy"
          data-edit
          :data-shortcut="keys ? 'E' : undefined"
          :aria-keyshortcuts="keys ? 'e' : undefined"
          @click="edit"
        >
          Edit
        </button>
      </div>
      <p v-if="entry.reason">
        Reason: {{ entry.reason }}
      </p>
      <p
        v-if="entry.list === 'pools'"
        class="sub"
      >
        The book gives the name. The settings below come from the book profile, so check them against how your table
        uses this pool.
      </p>
      <p
        v-else-if="entry.page"
        class="sub"
      >
        Accept if the text matches the book page.
      </p>
      <BookLink
        v-if="entry.page"
        :job-id="jobId"
        :page="entry.page"
        :gm="entry.audience === 'gm'"
        :player-edition="playerEdition"
      />

      <form
        v-if="fields"
        class="form"
        novalidate
        @submit.prevent="submit"
      >
        <template
          v-for="field in fields"
          :key="field.key"
        >
          <div
            v-if="field.shape && field.rows"
            class="field-rows"
          >
            <p
              v-if="hintFor(field.key)"
              class="hint"
            >
              {{ hintFor(field.key) }}
            </p>
            <RowsEditor
              v-model:rows="field.rows"
              :field-key="field.key"
              :label="field.label"
              :shape="field.shape"
              :invalid="invalid"
            />
          </div>
          <label
            v-else
            class="field"
          >
            {{ field.label }}
            <span
              v-if="hintFor(field.key)"
              class="hint"
            >{{ hintFor(field.key) }}</span>
            <textarea
              v-if="field.kind === 'long' || field.kind === 'json'"
              v-model="field.value"
              :name="field.key"
              :rows="field.kind === 'long' ? 6 : 4"
              :spellcheck="field.kind === 'long'"
              :aria-invalid="invalid?.at === field.key || undefined"
              :aria-describedby="field.example ? `${hintId}-${field.key}` : undefined"
            />
            <select
              v-else-if="field.kind === 'audience'"
              v-model="field.value"
              :name="field.key"
              :aria-describedby="field.example ? `${hintId}-${field.key}` : undefined"
            >
              <option value="player">Players</option>
              <option value="gm">GM only</option>
            </select>
            <select
              v-else-if="field.kind === 'ref' || field.kind === 'choice'"
              v-model="field.value"
              :name="field.key"
              :aria-invalid="invalid?.at === field.key || undefined"
            >
              <option
                v-if="field.kind === 'ref'"
                value=""
              >
                {{ field.optional ? "None" : "Choose one" }}
              </option>
              <option
                v-for="[value, text] in field.kind === 'ref' ? namesFor(field) : field.choices"
                :key="value"
                :value="value"
              >
                {{ text }}
              </option>
            </select>
            <select
              v-else-if="field.kind === 'boolean'"
              v-model="field.value"
              :name="field.key"
              :aria-describedby="field.example ? `${hintId}-${field.key}` : undefined"
            >
              <option value="true">Yes</option>
              <option value="false">No</option>
            </select>
            <input
              v-else
              v-model="field.value"
              :name="field.key"
              :inputmode="field.kind === 'number' ? 'numeric' : undefined"
              :aria-invalid="invalid?.at === field.key || undefined"
              :aria-describedby="field.example ? `${hintId}-${field.key}` : undefined"
            >
            <span
              v-if="field.example"
              :id="`${hintId}-${field.key}`"
              class="hint"
              aria-hidden="true"
            >Written as JSON. Example: {{ field.example }}</span>
            <span
              v-if="invalid?.at === field.key"
              class="field-problem"
              role="alert"
            >{{ invalid.problem }}</span>
          </label>
        </template>
        <div class="actions save-bar">
          <button
            type="submit"
            class="btn primary"
            :disabled="busy"
          >
            Save and accept
          </button>
          <button
            type="button"
            class="btn line"
            @click="close('[data-edit]')"
          >
            Discard changes
          </button>
        </div>
      </form>
      <dl
        v-else
        class="values"
      >
        <template
          v-for="[key, value] in shown"
          :key="key"
        >
          <dt>{{ fieldLabel(key) }}</dt>
          <dd :class="{ 'rule-text': PROSE_KEYS.has(key) }">
            {{ valueText(key, value) }}
          </dd>
        </template>
      </dl>
      <template v-if="!fields">
        <EntryPictures
          v-if="entry.pictures?.length"
          :job-id="jobId"
          :entry="entry"
          :busy="busy"
          :remove="removePicture"
        />
        <section
          v-if="links.linked !== null"
          class="related"
        >
          <h3>Its text in the book</h3>
          <p class="crumb">
            From
            <button
              type="button"
              class="link"
              @click="emit('go', links.linked)"
            >
              {{ titleAt(links.linked) }}
            </button>
          </p>
          <p
            v-for="(text, at) in explanation"
            :key="at"
            class="rule-text"
          >
            {{ text }}
          </p>
        </section>
        <section
          v-for="list in lists"
          :key="list.heading"
          class="related"
        >
          <h3>{{ list.heading }}</h3>
          <ul>
            <li
              v-for="index in list.indexes"
              :key="index"
            >
              <button
                type="button"
                class="related-row"
                @click="emit('go', index)"
              >
                <b>{{ titleAt(index) }}</b>
                <EntryMeta :entry="entries[index] as ReviewEntry" />
              </button>
            </li>
          </ul>
        </section>
        <button
          v-if="lists.length && openHere"
          type="button"
          class="btn line"
          :disabled="busy"
          @click="emit('acceptSection')"
        >
          Accept the {{ openHere }} open in this section
        </button>
      </template>
    </template>
  </article>
</template>

<style>
.detail-entry {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding-block: var(--space-4);
  border-top: 1px solid var(--rule);
}
/* Stays in reach however long the form is. */
.save-bar {
  padding-block: var(--space-2);
  background: var(--paper-raised);
  border-top: 1px solid var(--rule);
}
@media (min-height: 30em) {
  .save-bar {
    position: sticky;
    bottom: 0;
    z-index: 1;
  }
}
.detail-back {
  align-self: flex-start;
}
.detail-head {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.field-rows {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.detail-entry textarea {
  field-sizing: content;
  min-height: 3lh;
}
.detail-entry [aria-invalid="true"] {
  border-color: var(--ink);
  border-style: dashed;
}
.fold {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-3);
}
.values {
  margin: 0;
}
.crumb {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: var(--space-2);
}
.related {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}
.related .rule-text {
  max-width: 70ch;
  white-space: pre-line;
}
.related-row {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-1);
  width: 100%;
  min-height: 3.75rem;
  padding: var(--space-2) 0;
  text-align: left;
  background: none;
  border: 0;
  border-bottom: 1px solid var(--rule);
}
.values dt {
  color: var(--soot);
  font-weight: 500;
  margin-top: var(--space-3);
}
.values dd {
  margin: 0;
  max-width: 70ch;
  white-space: pre-line;
}
</style>
