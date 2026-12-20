<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId, useTemplateRef, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import ProblemNote from "../../admin/ProblemNote.vue";
import { adminApi } from "../../admin/api";
import AppIcon from "../../components/AppIcon.vue";
import LicenceNotice from "../../components/LicenceNotice.vue";
import AppScreen from "../../components/AppScreen.vue";
import ScreenDock from "../../components/ScreenDock.vue";
import JoinCode from "../JoinCode.vue";
import JoinSteps from "../JoinSteps.vue";
import { reasonOf, tableApi, words } from "../api";
import { resetSession } from "../session";

const hintId = useId();

const WAYS = [
  { id: "alone", label: "Alone" },
  { id: "group", label: "Group, no GM" },
  { id: "gm", label: "Group with GM" },
] as const;

const router = useRouter();
const route = useRoute();
const fromAdmin = route.query["from"] === "admin";
/** Only decides what is offered first; a campaign can gain or lose a GM at any time. */
const way = ref<(typeof WAYS)[number]["id"] | "">("");
const systems = ref<{ id: string; name: string; attribution?: string }[] | null>(null);
const signedIn = ref(false);
const name = ref("");
const system = ref("");
const notice = computed(() => systems.value?.find((item) => item.id === system.value)?.attribution);
const invite = ref("");
const problem = ref("");
const busy = ref(false);
/** What is wrong with one field, said beside it. */
const wrong = ref<{ field: "invite" | "campaign"; text: string } | null>(null);
const wrongId = useId();
const form = useTemplateRef<HTMLElement>("form");
const problemOf = (field: "invite" | "campaign") => (wrong.value?.field === field ? wrong.value.text : undefined);
watch([name, invite], () => (wrong.value = null));

async function refuse(field: "invite" | "campaign", text: string) {
  wrong.value = { field, text };
  await nextTick();
  form.value?.querySelector<HTMLElement>(`[name="${field}"]`)?.focus({ preventScroll: true });
}

/** Set once the campaign exists. */
const roomCode = ref("");
const created = ref("");
// The form is replaced by the result: the heading says so to a screen reader and starts the new part.
watch(roomCode, async (code) => {
  if (!code) return;
  await nextTick();
  document.querySelector<HTMLElement>(".created h2")?.focus();
});

async function load() {
  problem.value = "";
  try {
    const [list, admin] = await Promise.all([tableApi.systems(), adminApi.state()]);
    signedIn.value = admin.signedIn;
    systems.value = list;
    system.value = list[0]?.id ?? "";
  } catch (error) {
    problem.value = words(error);
  }
}
onMounted(load);

/** This phone can hold one seat: a new campaign takes the old one's place. */
const held = ref(false);
onMounted(async () => {
  const lobby = await tableApi.lobby().catch(() => null);
  held.value = lobby !== null;
  // The ready screen has an address, so Back and a reload come to it again while this phone is at that table.
  const ready = route.query["ready"];
  if (typeof ready === "string" && lobby?.campaign.roomCode === ready) {
    created.value = lobby.campaign.name;
    roomCode.value = ready;
  }
});

const seats = computed(() => {
  const character = { label: "Create a character", to: "/claim?step=new" };
  const gm = { label: "I am the GM, open the table", to: "/claim?as=gm" };
  return way.value === "gm" ? [gm, character] : [character, gm];
});

async function create() {
  problem.value = "";
  // In the order of the fields, so that the first one left empty is the one named.
  if (!signedIn.value && !invite.value.trim()) return refuse("invite", "Enter your invite code.");
  if (!name.value.trim()) return refuse("campaign", "Name the campaign.");
  busy.value = true;
  try {
    const made = await tableApi.createCampaign({
      name: name.value.trim(),
      systemId: system.value,
      ...(signedIn.value ? {} : { invite: invite.value.trim() }),
    });
    resetSession();
    created.value = name.value.trim();
    roomCode.value = made.roomCode;
    await router.replace({ query: { ...route.query, ready: made.roomCode } });
  } catch (error) {
    if (reasonOf(error) === "not-allowed") void refuse("invite", "The invite code is wrong or already used.");
    else problem.value = words(error);
    busy.value = false;
  }
}
</script>

<template>
  <AppScreen
    :title="roomCode ? 'Campaign created' : 'Start a campaign'"
    :anchor-bottom="false"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        :to="fromAdmin ? '/admin' : '/'"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">{{ fromAdmin ? "Back to the checklist" : "Back to the start page" }}</span>
      </RouterLink>
    </template>
    <div class="create">
      <div
        v-if="roomCode"
        class="created"
      >
        <h2
          class="created-title"
          tabindex="-1"
        >
          {{ created }} is ready
        </h2>
        <h3>Your character</h3>
        <button
          v-for="(seat, at) in seats"
          :key="seat.to"
          type="button"
          class="btn"
          :class="at ? 'line' : 'primary'"
          @click="router.push(seat.to)"
        >
          {{ seat.label }}
        </button>
        <h3>Invite players</h3>
        <p>They join with this room code.</p>
        <JoinCode :code="roomCode" />
        <JoinSteps />
        <RouterLink
          v-if="fromAdmin"
          class="link"
          to="/admin"
        >
          Back to the checklist
        </RouterLink>
      </div>
      <ProblemNote v-else-if="!systems && problem">
        <p>{{ problem }}</p>
        <button
          type="button"
          class="btn line"
          @click="load"
        >
          Try again
        </button>
      </ProblemNote>
      <p
        v-else-if="!systems"
        role="status"
      >
        Loading the rulebooks.
      </p>
      <div
        v-else-if="!systems.length"
        class="created"
      >
        <p>No rulebook is saved yet. Whoever runs this server adds one first.</p>
        <RouterLink
          class="btn line"
          to="/admin"
        >
          Admin
        </RouterLink>
      </div>
      <form
        v-else
        id="campaign-form"
        ref="form"
        class="form"
        novalidate
        @submit.prevent="create"
      >
        <p>This device becomes the one that can take the GM seat.</p>
        <p
          v-if="held"
          class="held"
        >
          This device is already at a table. Starting a new campaign gives that seat up, and with it
          the right to take its GM seat.
        </p>
        <label
          v-if="!signedIn"
          class="field"
        >
          Invite code
          <input
            v-model="invite"
            name="invite"
            maxlength="40"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            :aria-invalid="problemOf('invite') ? true : undefined"
            :aria-describedby="[problemOf('invite') ? `${wrongId}-invite` : undefined, hintId].filter(Boolean).join(' ')"
          >
          <span
            :id="hintId"
            class="hint"
            aria-hidden="true"
          >From whoever runs this server. Each works once.</span>
        </label>
        <p
          v-if="problemOf('invite')"
          :id="`${wrongId}-invite`"
          class="field-problem"
          role="alert"
        >
          {{ problemOf("invite") }}
        </p>
        <label class="field">
          Campaign name
          <input
            v-model="name"
            name="campaign"
            maxlength="60"
            :aria-invalid="problemOf('campaign') ? true : undefined"
            :aria-describedby="problemOf('campaign') ? `${wrongId}-campaign` : undefined"
          >
        </label>
        <p
          v-if="problemOf('campaign')"
          :id="`${wrongId}-campaign`"
          class="field-problem"
          role="alert"
        >
          {{ problemOf("campaign") }}
        </p>
        <label class="field">
          Rulebook
          <select v-model="system">
            <option
              v-for="item in systems"
              :key="item.id"
              :value="item.id"
            >{{ item.name }}</option>
          </select>
        </label>
        <LicenceNotice :text="notice" />
        <fieldset class="ways">
          <legend>How will you play?</legend>
          <label
            v-for="item in WAYS"
            :key="item.id"
          >
            <input
              v-model="way"
              type="radio"
              name="way"
              :value="item.id"
            >
            <span>{{ item.label }}</span>
          </label>
        </fieldset>
        <p class="sub">
          A GM is optional. A GM adds scenes, enemies and hidden notes, and can join later.
        </p>
        <ProblemNote v-if="problem">
          <p>{{ problem }}</p>
        </ProblemNote>
      </form>
    </div>

    <template
      v-if="!roomCode && systems?.length"
      #dock
    >
      <ScreenDock>
        <button
          type="submit"
          form="campaign-form"
          class="btn primary"
          :disabled="busy"
        >
          Start the campaign
        </button>
      </ScreenDock>
    </template>
  </AppScreen>
</template>

<style>
.create {
  padding-block: var(--space-4);
  overflow-wrap: anywhere;
}
.created-title {
  font: var(--text-title);
}
.created {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.ways {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(6.5rem, 100%), 1fr));
  gap: var(--space-2);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.ways legend {
  font-weight: 500;
}
.ways label {
  display: flex;
  position: relative;
  min-width: 0;
}
/* The radio covers its button, so the whole button is the target. */
.ways input {
  position: absolute;
  inset: 0;
  height: 100%;
  margin: 0;
  opacity: 0;
}
.ways span {
  display: flex;
  flex: 1;
  justify-content: center;
  align-items: center;
  min-height: 3rem;
  padding: var(--space-1) var(--space-2);
  overflow-wrap: anywhere;
  text-align: center;
  line-height: 1.3;
  border: 2px solid var(--rule-strong);
  border-radius: var(--radius-control);
}
.ways input:checked + span {
  color: var(--paper);
  font-weight: 700;
  background: var(--ink);
  border-color: var(--ink);
}
.ways input:focus-visible + span {
  outline: 3px solid var(--lantern-ink);
  outline-offset: 2px;
}
@media (forced-colors: active) {
  .ways input:checked + span {
    forced-color-adjust: none;
    color: HighlightText;
    background: Highlight;
    border-color: Highlight;
  }
}
</style>
