<script setup lang="ts">
import FileField from "../components/FileField.vue";
import { STALLED, useAskWhileFilled, useAskWhileSending, useStalled } from "../admin/sending";
import { computed, onMounted, onUnmounted, ref, useId } from "vue";
import AppIcon from "../components/AppIcon.vue";
import ProblemNote from "../admin/ProblemNote.vue";
import { adminApi, ApiError, fileRefused, MAX_BOOK_BYTES, type ReferenceDocument, type ReferenceKind, type ReferenceProfile } from "../admin/api";
import { plural } from "../admin/entries";
import { NOT_MANAGING, useExplain } from "../admin/explain";
import { focusOn } from "../admin/focus";
import { size } from "../admin/format";
import { atMost } from "./patience";
import UnlockLink from "./UnlockLink.vue";

const hintId1 = useId();
const hintId2 = useId();
const hintId3 = useId();

const TOO_LARGE = "The file is too large. The limit is 150 MB.";
const KINDS: Record<ReferenceKind, { noun: string; readers: string; gone: string }> = {
  setting: { noun: "Setting book", readers: "only the GM reads it", gone: "The GM can no longer open its entries." },
  variant: { noun: "Rule variant", readers: "players read it", gone: "Its changes to the rules stop applying." },
};

const { campaign } = defineProps<{ campaign: string }>();
const emit = defineEmits<{ read: [] }>();
const explain = useExplain();
/** Undefined while that is not known. */
const documents = ref<ReferenceDocument[]>();
const profiles = ref<ReferenceProfile[]>([]);
const profile = ref("");
/** False while the importer has not answered. */
const answered = ref(false);
const name = ref("");
const file = ref<File | null>(null);
const problem = ref("");
const notice = ref("");
/** The form that is open, or the question being asked. */
const asking = ref<{ what: "add" | "replace" | "delete"; document?: ReferenceDocument }>();
const sending = ref<AbortController | null>(null);
const deleting = ref(false);
const percent = ref(0);
const stalled = useStalled(
  () => sending.value !== null,
  () => percent.value,
);
/** What is wrong with the chosen file, said at its field. */
const fileProblem = ref("");
const fileProblemId = useId();

/** A replacement has to be of the same kind. */
const offered = computed(() => {
  const kind = asking.value?.document?.kind;
  return kind ? profiles.value.filter((p) => p.kind === kind) : profiles.value;
});

async function load() {
  problem.value = "";
  try {
    // What is stored is listed and can be deleted even while the importer, which has the profiles, is down.
    documents.value = await adminApi.documents(campaign);
    const listed = adminApi.referenceProfiles().then(
      (found) => {
        answered.value = true;
        profiles.value = found;
        // A form opened meanwhile gets its first choice.
        if (asking.value && !profile.value) profile.value = offered.value[0]?.id ?? "";
      },
      (error: unknown) => {
        answered.value = true;
        problem.value = explain(error);
      },
    );
    await atMost(listed);
  } catch (error) {
    problem.value = explain(error);
  }
  emit("read");
}

function choose(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null;
  problem.value = fileProblem.value = "";
}

async function ask(next: typeof asking.value) {
  const was = asking.value;
  asking.value = next;
  name.value = next?.document?.name ?? "";
  profile.value = offered.value[0]?.id ?? "";
  file.value = null;
  problem.value = fileProblem.value = "";
  notice.value = "";
  const back = was?.document ? `[data-document="${was.what}-${was.document.id}"]` : '[data-document="add"]';
  await focusOn(next ? "[data-keep-documents]" : back);
}

async function submit() {
  if (sending.value) return;
  const book = file.value;
  notice.value = "";
  problem.value = name.value.trim() ? "" : "Give it a name.";
  if (problem.value) return focusOn(".documents .problem");
  fileProblem.value = !book ? "Choose a PDF file first." : book.size > MAX_BOOK_BYTES ? TOO_LARGE : "";
  if (!book || fileProblem.value) return focusOn(".documents input[type=file]");
  const controller = new AbortController();
  sending.value = controller;
  percent.value = 0;
  void focusOn("[data-cancel-document]");
  try {
    const stored = await adminApi.uploadDocument(
      campaign,
      { profile: profile.value, name: name.value.trim(), file: book, replaced: asking.value?.document?.id },
      controller.signal,
      (share) => (percent.value = Math.floor(share * 100)),
    );
    notice.value = `${stored.name} is stored: ${plural(stored.sections, "section")}.`;
    asking.value = undefined;
    documents.value = await adminApi.documents(campaign);
  } catch (error) {
    if (!controller.signal.aborted) {
      const text = error instanceof ApiError && error.status === 413 ? TOO_LARGE : explain(error);
      if (fileRefused(error)) fileProblem.value = text;
      else problem.value = text;
    }
  } finally {
    if (sending.value === controller) sending.value = null;
  }
  await focusOn(problem.value ? ".documents .problem" : notice.value ? ".documents-notice" : ".documents input[type=file]");
}

async function remove(gone: ReferenceDocument) {
  deleting.value = true;
  problem.value = "";
  try {
    await adminApi.removeDocument(campaign, gone.id);
    documents.value = documents.value?.filter((d) => d.id !== gone.id);
    asking.value = undefined;
    notice.value = `${gone.name} is deleted.`;
  } catch (error) {
    problem.value = explain(error);
  } finally {
    deleting.value = false;
  }
  await focusOn(problem.value ? ".documents .problem" : ".documents-notice");
}

function cancel() {
  sending.value?.abort();
  sending.value = null;
}

useAskWhileSending(() => sending.value !== null);
useAskWhileFilled(() => {
  const form = asking.value;
  if (!form || form.what === "delete") return false;
  return file.value !== null || name.value.trim() !== (form.document?.name ?? "");
});
onMounted(load);
onUnmounted(cancel);
</script>

<template>
  <section
    id="documents"
    class="part documents"
  >
    <h2>Setting books and rule variants</h2>
    <p>
      A setting book adds entries that only the GM can open. A rule variant changes the wording of rules for everybody.
    </p>
    <p
      class="documents-notice"
      role="status"
      tabindex="-1"
    >
      <template v-if="notice">
        <AppIcon name="ok" /> {{ notice }}
      </template>
    </p>
    <ProblemNote v-if="problem">
      <p>{{ problem }}</p>
      <UnlockLink
        v-if="problem === NOT_MANAGING"
        :campaign="campaign"
      />
      <button
        v-else-if="documents === undefined"
        type="button"
        class="btn line"
        @click="load"
      >
        Try again
      </button>
    </ProblemNote>
    <p v-if="documents === undefined && !problem">
      Loading.
    </p>
    <ul
      v-if="documents?.length"
      class="document-list"
    >
      <li
        v-for="item in documents"
        :key="item.id"
      >
        <p>
          <b>{{ item.name }}</b>
          <span>{{ KINDS[item.kind].noun }}, {{ plural(item.sections, "section") }}, {{ KINDS[item.kind].readers }}.</span>
        </p>
        <div
          v-if="asking?.what === 'delete' && asking.document?.id === item.id"
          class="actions"
        >
          <p>Delete {{ item.name }}? {{ KINDS[item.kind].gone }} This cannot be undone. You can upload the file again.</p>
          <button
            type="button"
            class="btn destructive"
            :disabled="deleting"
            @click="remove(item)"
          >
            <AppIcon name="no" />Delete document
          </button>
          <button
            type="button"
            class="btn line"
            data-keep-documents
            @click="ask(undefined)"
          >
            Keep it
          </button>
        </div>
        <div
          v-else-if="!asking"
          class="actions"
        >
          <button
            type="button"
            class="btn line"
            :data-document="`replace-${item.id}`"
            @click="ask({ what: 'replace', document: item })"
          >
            Replace<span class="sr">{{ ` ${item.name}` }}</span>
          </button>
          <button
            type="button"
            class="link harm"
            :data-document="`delete-${item.id}`"
            @click="ask({ what: 'delete', document: item })"
          >
            <AppIcon name="no" />Delete<span class="sr">{{ ` ${item.name}` }}</span>
          </button>
        </div>
      </li>
    </ul>

    <template v-if="documents !== undefined">
      <form
        v-if="asking && asking.what !== 'delete'"
        class="form documents-form"
        novalidate
        @submit.prevent="submit"
      >
        <p v-if="asking.document">
          The new file takes the place of {{ asking.document.name }}.
        </p>
        <p v-if="!offered.length">
          {{ answered ? "The importer has no profile for this. Add one to the importer, then reload this page." : "Waiting for the importer." }}
        </p>
        <label class="field">
          Document profile
          <select
            v-model="profile"
            name="document-profile"
            :disabled="!!sending"
            :aria-describedby="hintId1"
          >
            <option
              v-for="item in offered"
              :key="item.id"
              :value="item.id"
            >{{ item.name }} ({{ KINDS[item.kind].readers }})</option>
          </select>
          <span
            :id="hintId1"
            class="hint"
            aria-hidden="true"
          >Only the documents listed here are supported.</span>
          <!-- A phone's select cuts a long name. -->
          <span
            class="hint chosen-full"
            aria-hidden="true"
          >{{ offered.find((item) => item.id === profile)?.name }}</span>
        </label>
        <label class="field">
          Name
          <input
            v-model="name"
            name="document-name"
            maxlength="60"
            :disabled="!!sending"
            :aria-describedby="hintId2"
          >
          <span
            :id="hintId2"
            class="hint"
            aria-hidden="true"
          >Shown with the entries it brings or changes.</span>
        </label>
        <label class="field">
          Document file
          <FileField
            name="document"
            accept="application/pdf,.pdf"
            :disabled="!!sending"
            :chosen="file ? `${file.name}, ${size(file.size)}` : ''"
            :aria-invalid="fileProblem ? true : undefined"
            :aria-describedby="fileProblem ? `${fileProblemId} ${hintId3}` : hintId3"
            @change="choose"
          />
          <span
            :id="hintId3"
            class="hint"
            aria-hidden="true"
          >A PDF of at most 150 MB. The file is read, then deleted from the server.</span>
        </label>
        <p
          v-if="fileProblem"
          :id="fileProblemId"
          class="field-problem"
          role="alert"
        >
          {{ fileProblem }}
        </p>
        <template v-if="sending">
          <p role="status">
            <AppIcon name="clock" /> {{ percent < 100 ? "Sending the file." : "Sent. The server is reading it." }}
            Keep this page open.
          </p>
          <progress
            :value="percent"
            max="100"
            aria-label="Document upload"
          />
          <p
            v-if="stalled"
            class="field-problem"
            role="alert"
          >
            {{ STALLED }}
          </p>
          <div class="actions">
            <button
              type="button"
              class="btn line"
              data-cancel-document
              @click="cancel"
            >
              Cancel upload
            </button>
            <span>{{ percent }}%</span>
          </div>
        </template>
        <div
          v-else
          class="actions"
        >
          <button
            type="submit"
            class="btn primary"
            :disabled="!offered.length"
          >
            {{ asking.document ? "Replace it" : "Upload the document" }}
          </button>
          <button
            type="button"
            class="btn line"
            data-keep-documents
            @click="ask(undefined)"
          >
            Cancel
          </button>
        </div>
      </form>
      <div
        v-else-if="!asking"
        class="actions"
      >
        <button
          type="button"
          class="btn line"
          data-document="add"
          @click="ask({ what: 'add' })"
        >
          Add a document
        </button>
      </div>
    </template>
  </section>
</template>

<style>
.document-list {
  width: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
}
.document-list li {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
  overflow-wrap: anywhere;
}
.document-list li > p {
  display: flex;
  flex-direction: column;
}
.document-list .actions > p {
  flex-basis: 100%;
}
.documents-form {
  width: 100%;
}
.documents-notice:empty {
  position: absolute;
}
</style>
