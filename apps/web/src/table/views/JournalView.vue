<script setup lang="ts">
import type { ShareAudience } from "@hireling/shared";
import { computed, ref } from "vue";
import AppIcon from "../../components/AppIcon.vue";
import AudiencePicker from "../AudiencePicker.vue";
import TableScreen from "../TableScreen.vue";
import { useSession } from "../session";
import { audienceName, people } from "../sheet";
import type { ShownView } from "../store";

const store = useSession();
const others = computed(() => people(store.view));
const text = ref("");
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

function remove(note: ShownView["notes"][number]) {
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
    <ul class="entries">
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
          <button
            type="button"
            class="btn destructive"
            @click="remove(note)"
          >
            Remove note
          </button>
        </details>
      </li>
    </ul>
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
.compose {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-top: var(--space-4);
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
