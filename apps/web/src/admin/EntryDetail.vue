<script setup lang="ts">
import { computed, ref } from "vue";
import AppIcon from "../components/AppIcon.vue";
import { adminApi } from "./api";
import {
  describe,
  entryTitle,
  type Field,
  fieldLabel,
  fromFields,
  PROSE_KEYS,
  type ReviewEntry,
  toFields,
} from "./entries";
import EntryMeta from "./EntryMeta.vue";
import ProblemNote from "./ProblemNote.vue";

/** Already shown in the heading and the line under it. */
const HEADED = new Set(["id", "title", "label", "audience"]);

const { jobId, entry, busy, problem, gmPending, save } = defineProps<{
  jobId: string;
  /** With its body only if the reviewer may see it. */
  entry: ReviewEntry;
  busy: boolean;
  problem: string;
  /** How many GM-only entries of the whole draft are still pending. */
  gmPending: number;
  save: (body: Record<string, unknown>) => Promise<boolean>;
}>();
const emit = defineEmits<{ open: []; acceptUnopened: []; leave: []; accept: []; skip: []; back: [] }>();

const fields = ref<Field[] | null>(null);
const unreadable = ref("");
const asking = ref(false);
const shown = computed(() => Object.entries(entry.body ?? {}).filter(([key]) => !HEADED.has(key)));

function edit() {
  fields.value = toFields(entry.body ?? {});
  unreadable.value = "";
}

async function submit() {
  const parsed = fromFields(entry.body ?? {}, fields.value ?? []);
  unreadable.value = "problem" in parsed ? parsed.problem : "";
  if ("body" in parsed && (await save(parsed.body))) fields.value = null;
}
</script>

<template>
  <article class="detail-entry">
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
    </header>

    <ProblemNote v-if="problem">
      <p>{{ problem }}</p>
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
          Yes, accept {{ gmPending }} unopened
        </button>
        <button
          type="button"
          class="btn line"
          @click="asking = false"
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
          @click="asking = true"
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
          :disabled="busy || entry.status === 'accepted'"
          @click="emit('accept')"
        >
          Accept
        </button>
        <button
          type="button"
          class="btn line"
          :disabled="busy || entry.status === 'skipped'"
          @click="emit('skip')"
        >
          Skip
        </button>
        <button
          type="button"
          class="btn line"
          :disabled="busy"
          @click="edit"
        >
          Edit
        </button>
      </div>
      <p v-if="entry.reason">
        Why to check: {{ entry.reason }}
      </p>
      <div
        v-if="entry.page"
        class="actions"
      >
        <a
          class="link"
          :href="adminApi.bookUrl(jobId, entry.page)"
          target="_blank"
          rel="noopener"
        ><AppIcon
          name="external"
          :size="18"
        />Open PDF page {{ entry.page }} in the book (new tab)</a>
      </div>

      <form
        v-if="fields"
        class="form"
        novalidate
        @submit.prevent="submit"
      >
        <label
          v-for="field in fields"
          :key="field.key"
          class="field"
        >
          {{ field.label }}
          <textarea
            v-if="field.kind === 'long' || field.kind === 'json'"
            v-model="field.value"
            :name="field.key"
            :rows="field.kind === 'long' ? 6 : 4"
            :spellcheck="field.kind === 'long'"
          />
          <select
            v-else-if="field.kind === 'audience'"
            v-model="field.value"
            :name="field.key"
          >
            <option value="player">Players</option>
            <option value="gm">GM only</option>
          </select>
          <select
            v-else-if="field.kind === 'boolean'"
            v-model="field.value"
            :name="field.key"
          >
            <option value="true">Yes</option>
            <option value="false">No</option>
          </select>
          <input
            v-else
            v-model="field.value"
            :name="field.key"
            :inputmode="field.kind === 'number' ? 'numeric' : undefined"
          >
        </label>
        <ProblemNote v-if="unreadable">
          <p>{{ unreadable }}</p>
        </ProblemNote>
        <div class="actions">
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
            @click="fields = null"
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
            {{ describe(value) }}
          </dd>
        </template>
      </dl>
    </template>
  </article>
</template>

<style>
.detail-entry {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: var(--space-4);
  background: var(--paper-raised);
  border: 1px solid var(--rule);
  border-radius: var(--radius-sheet);
}
.detail-back {
  align-self: flex-start;
}
.detail-head {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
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
