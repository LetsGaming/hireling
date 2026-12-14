<script setup lang="ts">
import type { ShareAudience } from "@hireling/shared";
import { computed, nextTick, ref, useTemplateRef } from "vue";
import { useRoute } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import AudiencePicker from "../AudiencePicker.vue";
import TableScreen from "../TableScreen.vue";
import { useSession } from "../session";
import { audienceName, people } from "../sheet";
import type { ShownView } from "../store";

const store = useSession();
const others = computed(() => people(store.view));
const route = useRoute();
/** A question carried over from a search that found nothing. */
const text = ref(String(route.query["note"] ?? ""));
const audience = ref<ShareAudience>("owner");

const notes = computed(() =>
  (store.view?.notes ?? []).map((note) => {
    const to: ShareAudience = note.audience ?? "owner";
    const author = store.view?.characters.find((c) => c.seat === note.author)?.name ?? "GM";
    return {
      ...note,
      to,
      meta: note.mine ? (note.waiting ? "Your note, waiting to be sent" : "Your note") : author,
      tag: note.mine ? audienceName(to, others.value) : "Shared with you",
      icon: !note.mine || to === "party" ? ("party" as const) : to === "owner" ? ("lock" as const) : ("people" as const),
    };
  }),
);

function add() {
  const value = text.value.trim();
  if (!value) return;
  const sent = store.send(
    { type: "note.add", text: value, audience: audience.value },
    { done: "Note added", short: "Note" },
  );
  if (!sent) return;
  text.value = "";
  audience.value = "owner";
}

function share(note: ShownView["notes"][number], to: ShareAudience) {
  store.send(
    { type: "note.share", note: note.id, audience: to },
    { done: `Note: ${audienceName(to, others.value)}`, short: "Sharing a note" },
  );
}

/** The note whose removal is being asked about: removal cannot be taken back. */
const removing = ref("");
const entries = useTemplateRef<HTMLElement>("entries");

/** The buttons swap places, so the focus is put on the harmless one. */
async function ask(id: string) {
  removing.value = id;
  await nextTick();
  entries.value?.querySelector<HTMLElement>("[data-keep]")?.focus();
}

function remove(note: ShownView["notes"][number]) {
  removing.value = "";
  store.send({ type: "note.remove", note: note.id }, { done: "Note removed", short: "Removing a note" });
}
</script>

<template>
  <TableScreen
    title="Journal"
    :subtitle="store.lobby?.campaign.name"
    current="journal"
  >
    <p
      v-if="!notes.length"
      class="table-notice sub"
    >
      No notes yet. A new note is only yours until you share it.
    </p>
    <ul
      ref="entries"
      class="entries"
    >
      <li
        v-for="note in notes"
        :key="note.id"
      >
        <div class="entry">
          <div>
            <p>{{ note.text }}</p>
            <p class="sub">
              {{ note.meta }}
            </p>
          </div>
          <span
            class="tag"
            :class="note.icon === 'party' ? 'tone-party' : 'tone-plain'"
          ><AppIcon
            :name="note.icon"
            :size="16"
          />{{ note.tag }}</span>
        </div>
        <details
          v-if="note.mine && !note.waiting"
          class="details"
        >
          <summary>Change or remove</summary>
          <AudiencePicker
            :model-value="note.to"
            :people="others"
            legend="Who can see this note?"
            @update:model-value="(to) => share(note, to)"
          />
          <div
            v-if="removing === note.id"
            class="confirm"
            role="group"
            aria-label="Remove this note?"
          >
            <p>Remove this note? It cannot be brought back.</p>
            <button
              type="button"
              class="btn destructive"
              @click="remove(note)"
            >
              Remove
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
            class="btn destructive"
            @click="ask(note.id)"
          >
            Remove note
          </button>
        </details>
      </li>
    </ul>

    <template #action>
      <form
        class="compose"
        @submit.prevent="add"
      >
        <AudiencePicker
          v-model="audience"
          :people="others"
          legend="Who can see the new note?"
        />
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
  flex: 1 1 12rem;
  min-width: 0;
}
.entries .details > :not(summary) {
  margin-bottom: var(--space-2);
}
.confirm {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.confirm p {
  flex: 1 1 100%;
}
.compose {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}
html:has(.compose) {
  scroll-padding-bottom: 22rem;
}
/* The composer is tall: on a short screen or with enlarged text it goes back into the page. */
@media (max-height: 37em) {
  .screen-foot:has(.compose) {
    position: static;
  }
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
