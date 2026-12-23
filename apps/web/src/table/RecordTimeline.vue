<script setup lang="ts">
import type { ShareAudience } from "@hireling/shared";
import { computed, nextTick, ref, useTemplateRef } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../components/AppIcon.vue";
import AudiencePicker from "./AudiencePicker.vue";
import { tableApi, words } from "./api";
import { type Line, type Note, timeOf } from "./journal";
import { useSession } from "./session";
import { audienceName, noteReaders } from "./sheet";

const { lines, editable = false } = defineProps<{
  lines: Line[];
  /** One's own notes can be shared or removed here. */
  editable?: boolean;
}>();

const store = useSession();
const others = computed(() => noteReaders(store.view));

/** How a note is signed: by whom, and who else reads it. */
function signature(note: Note) {
  const to: ShareAudience = note.audience ?? "owner";
  const author = store.view?.characters.find((c) => c.seat === note.author)?.name ?? "GM";
  return {
    note,
    to,
    meta: note.mine ? (note.waiting ? "Your note, waiting to be sent" : "Your note") : `${author}'s note`,
    tag: note.mine ? audienceName(to, others.value) : "Shared with you",
    icon: !note.mine || to === "party" ? ("party" as const) : to === "owner" ? ("lock" as const) : ("people" as const),
  };
}
const rows = computed(() => lines.map((line) => ({ ...line, signed: line.note && signature(line.note) })));

/** The line whose undo is being asked about: there is no way to redo it. */
const undoing = ref("");

async function askUndo(key: string) {
  undoing.value = key;
  await nextTick();
  list.value?.querySelector<HTMLElement>("[data-keep]")?.focus();
}

/** One event can fill several lines, and they all go together. */
const together = (event: string) =>
  lines.flatMap((line) => [line, ...(line.steps ?? [])]).filter((line) => line.undo === event);

function undo(event: string) {
  undoing.value = "";
  store.send({ type: "undo", event }, { done: "Undone.", short: "Undo" });
}

const SAVED = "Saved to use again.";
/** What became of each save, by enemy. After a failure the button stays for another try. */
const saved = ref<Record<string, string>>({});

async function save(npc: string) {
  try {
    await tableApi.saveAsset({ npc });
    saved.value = { ...saved.value, [npc]: SAVED };
  } catch (error) {
    saved.value = { ...saved.value, [npc]: words(error) };
  }
}

function share(note: Note, to: ShareAudience) {
  store.send(
    { type: "note.share", note: note.id, audience: to },
    { done: `Note: ${audienceName(to, others.value)}`, short: "Sharing a note" },
  );
}

/** The note whose removal is being asked about: removal cannot be taken back. */
const removing = ref("");
const list = useTemplateRef<HTMLElement>("list");

/** The buttons swap places, so the focus is put on the harmless one. */
async function ask(id: string) {
  removing.value = id;
  await nextTick();
  list.value?.querySelector<HTMLElement>("[data-keep]")?.focus();
}

function remove(note: Note) {
  removing.value = "";
  store.send({ type: "note.remove", note: note.id }, { done: "Note deleted", short: "Deleting a note" });
}
</script>

<template>
  <ul
    ref="list"
    class="entries"
  >
    <li
      v-for="row in rows"
      :key="row.key"
      :class="{ 'note-entry': row.signed }"
    >
      <div class="entry">
        <span
          v-if="row.at"
          class="sub entry-time"
        >{{ timeOf(row.at) }}</span>
        <div>
          <p>{{ row.text }}</p>
          <p
            v-if="row.signed"
            class="sub"
          >
            {{ row.signed.meta }}
          </p>
        </div>
        <span
          v-if="row.signed"
          class="tag"
          :class="row.signed.icon === 'party' ? 'tone-party' : 'tone-plain'"
        ><AppIcon
          :name="row.signed.icon"
          :size="16"
        />{{ row.signed.tag }}</span>
        <button
          v-if="row.undo !== undefined && undoing !== row.key"
          type="button"
          class="link entry-undo"
          :disabled="!store.online"
          data-undo
          :aria-label="`Undo: ${row.text}`"
          @click="askUndo(row.key)"
        >
          Undo
        </button>
      </div>
      <details
        v-if="row.steps"
        class="details"
      >
        <summary>{{ row.setup ? "What was picked" : `${row.steps.length} changes` }}</summary>
        <ul class="steps">
          <li
            v-for="step in row.steps"
            :key="step.id"
          >
            <div class="entry">
              <span class="sub entry-time">{{ timeOf(step.at) }}</span>
              <div>
                <p>{{ step.text }}</p>
              </div>
              <button
                v-if="step.undo !== undefined && undoing !== step.id"
                type="button"
                class="link entry-undo"
                :disabled="!store.online"
                data-undo
                :aria-label="`Undo: ${step.text}`"
                @click="askUndo(step.id)"
              >
                Undo
              </button>
            </div>
            <div
              v-if="step.undo !== undefined && undoing === step.id"
              class="confirm"
              role="group"
              aria-label="Undo this?"
            >
              <p>Undo {{ step.text }}? This cannot be redone.</p>
              <button
                type="button"
                class="btn destructive"
                :disabled="!store.online"
                data-undo-yes
                @click="undo(step.undo)"
              >
                Undo it
              </button>
              <button
                type="button"
                class="btn line"
                data-keep
                @click="undoing = ''"
              >
                Keep it
              </button>
            </div>
          </li>
        </ul>
      </details>
      <template v-if="row.npc">
        <p
          v-if="saved[row.npc]"
          class="sub"
          role="status"
        >
          {{ saved[row.npc] }}
        </p>
        <button
          v-if="saved[row.npc] !== SAVED"
          type="button"
          class="link"
          :disabled="!store.online"
          :aria-label="`Save to use again: ${row.text}`"
          @click="save(row.npc)"
        >
          Save to use again
        </button>
      </template>
      <template v-if="row.undo !== undefined">
        <div
          v-if="undoing === row.key"
          class="confirm"
          role="group"
          aria-label="Undo this?"
        >
          <p>Undo {{ together(row.undo).map((line) => line.text).join("; ") }}? This cannot be redone.</p>
          <button
            type="button"
            class="btn destructive"
            :disabled="!store.online"
            data-undo-yes
            @click="undo(row.undo)"
          >
            Undo it
          </button>
          <button
            type="button"
            class="btn line"
            data-keep
            @click="undoing = ''"
          >
            Keep it
          </button>
        </div>
      </template>
      <RouterLink
        v-if="row.signed && !row.signed.note.waiting"
        class="link"
        :to="{ path: '/saved', query: { from: row.signed.note.id } }"
      >
        Save a name from this note
      </RouterLink>
      <details
        v-if="editable && row.signed?.note.mine && !row.signed.note.waiting"
        class="details"
      >
        <summary>Share or delete</summary>
        <AudiencePicker
          :model-value="row.signed.to"
          :people="others"
          legend="Who can see this note?"
          @update:model-value="(to) => share(row.signed!.note, to)"
        />
        <div
          v-if="removing === row.signed.note.id"
          class="confirm"
          role="group"
          aria-label="Delete this note?"
        >
          <p>Delete this note? This cannot be undone.</p>
          <button
            type="button"
            class="btn destructive"
            @click="remove(row.signed.note)"
          >
            Delete
          </button>
          <button
            type="button"
            class="btn line"
            data-keep
            @click="removing = ''"
          >
            Keep it
          </button>
        </div>
        <button
          v-else
          type="button"
          class="link note-remove"
          @click="ask(row.signed.note.id)"
        >
          Delete note
        </button>
      </details>
    </li>
  </ul>
</template>

<style>
.tone-party {
  color: var(--party);
}
.entries > li {
  padding: var(--space-3) 0;
  border-bottom: 1px solid var(--rule);
  overflow-wrap: anywhere;
}
.entry {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-2) var(--space-3);
}
.entry > div {
  flex: 1 1 10rem;
  min-width: 0;
}
.entries .steps {
  padding-left: var(--space-4);
  border-left: 2px solid var(--rule);
}
.entries .steps > li {
  padding-block: var(--space-2);
}
.entry-time,
.entry-undo {
  flex: none;
}
.entries .details > :not(summary) {
  margin-bottom: var(--space-2);
}
.entries .details > .note-remove {
  margin-top: var(--space-6);
  color: var(--harm);
}
.confirm {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.confirm p {
  flex: 1 1 100%;
}
</style>
