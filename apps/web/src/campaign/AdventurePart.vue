<script setup lang="ts">
import FileField from "../components/FileField.vue";
import { STALLED, useAskWhileFilled, useAskWhileSending, useStalled } from "../admin/sending";
import { onMounted, onUnmounted, ref, useId } from "vue";
import AppIcon from "../components/AppIcon.vue";
import ProblemNote from "../admin/ProblemNote.vue";
import { type AdventureCounts, adminApi, ApiError, fileRefused, MAX_BOOK_BYTES, type Profile } from "../admin/api";
import { NOT_MANAGING, useExplain } from "../admin/explain";
import { focusOn } from "../admin/focus";
import { size } from "../admin/format";
import { atMost } from "./patience";
import UnlockLink from "./UnlockLink.vue";

const hintId1 = useId();
const hintId2 = useId();

const TOO_LARGE = "The file is too large. The limit is 150 MB.";

const { campaign } = defineProps<{ campaign: string }>();
/** Whether one is stored now. */
const emit = defineEmits<{ stored: [has: boolean]; read: [] }>();
const explain = useExplain();
/** Null when there is none, undefined while that is not known. */
const counts = ref<AdventureCounts | null>();
const profiles = ref<Profile[]>([]);
const profile = ref("");
/** False while the importer has not answered. */
const answered = ref(false);
const file = ref<File | null>(null);
const problem = ref("");
const notice = ref("");
const asking = ref<"replace" | "delete" | null>(null);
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

async function load() {
  problem.value = "";
  try {
    // What is stored is shown and can be deleted even while the importer, which has the profiles, is down.
    counts.value = (await adminApi.adventure(campaign)) ?? null;
    const listed = adminApi.adventureProfiles().then(
      (found) => {
        answered.value = true;
        profiles.value = found;
        profile.value = found[0]?.id ?? "";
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

async function ask(what: typeof asking.value) {
  const was = asking.value;
  asking.value = what;
  file.value = null;
  problem.value = fileProblem.value = "";
  notice.value = "";
  await focusOn(what ? "[data-keep-adventure]" : `[data-adventure="${was}"]`);
}

async function submit() {
  if (sending.value) return;
  const book = file.value;
  notice.value = "";
  problem.value = "";
  fileProblem.value = !book ? "Choose a PDF file first." : book.size > MAX_BOOK_BYTES ? TOO_LARGE : "";
  if (!book || fileProblem.value) return focusOn(".adventure input[name=adventure]");
  const controller = new AbortController();
  sending.value = controller;
  percent.value = 0;
  void focusOn("[data-cancel-adventure]");
  try {
    counts.value = await adminApi.uploadAdventure(campaign, profile.value, book, controller.signal, (share) => {
      percent.value = Math.floor(share * 100);
    });
    emit("stored", true);
    notice.value = "The adventure is stored. The GM finds it on the table screen.";
    asking.value = null;
    file.value = null;
  } catch (error) {
    if (!controller.signal.aborted) {
      const text = error instanceof ApiError && error.status === 413 ? TOO_LARGE : explain(error);
      if (fileRefused(error)) fileProblem.value = text;
      else problem.value = text;
    }
  } finally {
    if (sending.value === controller) sending.value = null;
  }
  await focusOn(problem.value ? ".adventure .problem" : notice.value ? ".adventure-notice" : ".adventure input[name=adventure]");
}

async function remove() {
  deleting.value = true;
  problem.value = "";
  try {
    await adminApi.removeAdventure(campaign);
    counts.value = null;
    emit("stored", false);
    asking.value = null;
    notice.value = "The adventure is deleted.";
  } catch (error) {
    problem.value = explain(error);
  } finally {
    deleting.value = false;
  }
  await focusOn(problem.value ? ".adventure .problem" : ".adventure-notice");
}

function cancel() {
  sending.value?.abort();
  sending.value = null;
}

useAskWhileSending(() => sending.value !== null);
useAskWhileFilled(() => file.value !== null && (counts.value === null || asking.value === "replace"));
onMounted(load);
onUnmounted(cancel);
</script>

<template>
  <section
    id="adventure"
    class="part adventure"
  >
    <h2>Adventure</h2>
    <p>
      Only counts are shown here, never a name or a line of the text.
    </p>
    <p class="adventure-warning">
      <AppIcon name="warn" />
      <span>If you play in this adventure, do not open the GM screens of this campaign: they show all of it.</span>
    </p>
    <p
      class="adventure-notice"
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
        v-else-if="counts === undefined"
        type="button"
        class="btn line"
        @click="load"
      >
        Try again
      </button>
    </ProblemNote>
    <p v-if="counts === undefined && !problem">
      Loading.
    </p>
    <dl
      v-if="counts"
      class="adventure-counts"
    >
      <div><dt>Scenes</dt><dd>{{ counts.scenes }}</dd></div>
      <div><dt>Threats</dt><dd>{{ counts.threats }}</dd></div>
      <div><dt>Tests</dt><dd>{{ counts.tests }}</dd></div>
      <div><dt>Passages</dt><dd>{{ counts.facts }}</dd></div>
    </dl>

    <template v-if="counts !== undefined">
      <div v-if="(counts === null || asking === 'replace') && !profiles.length">
        <p v-if="answered">
          The importer has no adventure profile. Add one to the importer, then reload this page.
        </p>
        <p v-else>
          Waiting for the importer.
        </p>
        <button
          v-if="counts"
          type="button"
          class="btn line"
          data-keep-adventure
          @click="ask(null)"
        >
          Keep the current one
        </button>
      </div>
      <form
        v-else-if="counts === null || asking === 'replace'"
        class="form adventure-form"
        novalidate
        @submit.prevent="submit"
      >
        <p v-if="counts">
          The new file takes the place of the stored adventure. Scenes already set up at the table stay.
        </p>
        <label class="field">
          Adventure profile
          <select
            v-model="profile"
            name="adventure-profile"
            :disabled="!!sending"
            :aria-describedby="hintId1"
          >
            <option
              v-for="item in profiles"
              :key="item.id"
              :value="item.id"
            >{{ item.name }}</option>
          </select>
          <span
            :id="hintId1"
            class="hint"
            aria-hidden="true"
          >Only the adventures listed here are supported.</span>
        </label>
        <label class="field">
          Adventure file
          <FileField
            name="adventure"
            accept="application/pdf,.pdf"
            :disabled="!!sending"
            :chosen="file ? `${file.name}, ${size(file.size)}` : ''"
            :aria-invalid="fileProblem ? true : undefined"
            :aria-describedby="fileProblem ? `${fileProblemId} ${hintId2}` : hintId2"
            @change="choose"
          />
          <span
            :id="hintId2"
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
            aria-label="Adventure upload"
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
              data-cancel-adventure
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
            class="btn"
            :class="counts ? 'primary' : 'line'"
          >
            {{ counts ? "Replace it" : "Upload the adventure" }}
          </button>
          <button
            v-if="counts"
            type="button"
            class="btn line"
            data-keep-adventure
            @click="ask(null)"
          >
            Keep the current one
          </button>
        </div>
      </form>
      <div
        v-else-if="asking === 'delete'"
        class="part"
      >
        <p>Delete the adventure? Scenes already set up at the table stay. This cannot be undone.</p>
        <div class="actions">
          <button
            type="button"
            class="btn destructive"
            :disabled="deleting"
            @click="remove"
          >
            <AppIcon name="no" />Delete adventure
          </button>
          <button
            type="button"
            class="btn line"
            data-keep-adventure
            @click="ask(null)"
          >
            Keep it
          </button>
        </div>
      </div>
      <div
        v-else
        class="actions"
      >
        <button
          type="button"
          class="btn line"
          data-adventure="replace"
          @click="ask('replace')"
        >
          Replace the adventure
        </button>
        <button
          type="button"
          class="btn destructive"
          data-adventure="delete"
          @click="ask('delete')"
        >
          Delete the adventure
        </button>
      </div>
    </template>
  </section>
</template>

<style>
.adventure-warning {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  font-weight: 700;
}
.adventure-counts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-4);
  margin: 0;
}
.adventure-counts dd {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 700;
}
.adventure-form {
  width: 100%;
}
.adventure-notice:empty {
  position: absolute;
}
</style>
