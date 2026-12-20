<script setup lang="ts">
import type { Command } from "@hireling/shared";
import { computed, nextTick } from "vue";
import { useRouter } from "vue-router";
import ChoiceList from "../components/ChoiceList.vue";
import type { Choice } from "../components/types";
import { focusNextScreen } from "./focus";
import { homeOf, mayRun, peek, peekKey } from "./running";
import { useSession } from "./session";

const { onHome = false } = defineProps<{
  /** Shown in place of the sheet or table, which can still be opened behind it. */
  onHome?: boolean;
}>();

const store = useSession();
const router = useRouter();

const session = computed(() => store.view?.session ?? { number: 1, status: "open" as const });
const may = computed(() => Boolean(store.view && mayRun(store.view)));
const gm = computed(() => store.view?.me.kind === "gm");

const choices = computed<Choice[]>(() => {
  const { status } = session.value;
  const run = (id: string, label: string, hint: string, primary = false): Choice[] =>
    may.value ? [{ id, label, primary, hint: store.online ? hint : "Needs a connection", disabled: !store.online }] : [];
  const end = run("end", "End session", "Done for today. You see a summary first");
  const read: Choice = { id: "journal", label: "Read the journal", hint: "What happened so far" };
  const look: Choice[] = onHome
    ? [{ id: "look", label: gm.value ? "Open the table" : "Open the sheet", hint: "Look things up. The session stays as it is" }]
    : [];
  const start: Choice = { id: "home", label: "Start page", hint: "Leave this screen. Your seat is kept" };
  if (status === "paused") {
    return [...run("resume", "Resume session", "Carry on where you stopped", true), ...end, ...look, read, start];
  }
  // Starting the next one is in the dock.
  if (status === "ended") return [read, ...look, start];
  return [...run("pause", "Pause session", "A break. Nothing is reset, and you can still make changes"), ...end];
});

/** What a person who cannot change it reads about the session. */
const state = computed(() => {
  const { number, status } = session.value;
  if (status === "paused") return `Session ${number} is paused. The GM resumes it.`;
  if (status === "ended") return `Session ${number} has ended. The GM starts the next one.`;
  return `Session ${number} is running. The GM pauses or ends it.`;
});

function send(command: Command, done: string) {
  if (!store.send(command, { done, short: done })) return;
  if (!onHome) focusNextScreen(router);
  void router.push(homeOf(store.view));
}

function choose(id: string) {
  const { number } = session.value;
  if (id === "pause") send({ type: "session.pause" }, `Session ${number} paused`);
  else if (id === "resume") send({ type: "session.resume" }, `Session ${number} resumed`);
  else if (id === "look") {
    peek.key = peekKey(session.value);
    void nextTick(() => document.querySelector<HTMLElement>("h1")?.focus());
  } else {
    const to = { end: "/session/end", journal: "/journal", home: "/" }[id];
    if (!to) return;
    focusNextScreen(router);
    void router.push(to);
  }
}
</script>

<template>
  <div class="session-choices">
    <p
      v-if="!may"
      class="session-state"
    >
      {{ state }}
    </p>
    <p v-if="session.status === 'paused'">
      Sheets, scene and journal are kept. You can still make changes, read the rules and write notes.
    </p>
    <template v-else-if="session.status === 'ended'">
      <p v-if="session.note">
        "{{ session.note }}"
      </p>
      <p>Everything is kept for next time.</p>
    </template>
    <ChoiceList
      :choices="choices"
      @choose="choose"
    />
    <p
      v-if="may && !store.view?.hasGm"
      class="sub"
    >
      This table has no GM, so any player can do this.
    </p>
  </div>
</template>

<style>
.session-state {
  font-weight: 700;
}
.session-choices {
  display: flex;
  flex-direction: column;
  max-width: 28rem;
  gap: var(--space-3);
  padding-block: var(--space-3);
  overflow-wrap: anywhere;
}
</style>
