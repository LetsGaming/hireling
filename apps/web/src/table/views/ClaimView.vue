<script setup lang="ts">
import type { Lobby, PublicDefinition } from "@hireling/shared";
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { adminApi } from "../../admin/api";
import ProblemNote from "../../admin/ProblemNote.vue";
import AppIcon from "../../components/AppIcon.vue";
import AppScreen from "../../components/AppScreen.vue";
import PasswordField from "../../components/PasswordField.vue";
import ScreenDock from "../../components/ScreenDock.vue";
import CharacterCard from "../CharacterCard.vue";
import NameField from "../NameField.vue";
import { focusOn } from "../../admin/focus";
import PinField from "../PinField.vue";
import { type Claim, reasonOf, tableApi, words } from "../api";
import { device } from "../device";
import { resetSession } from "../session";

const NEW = "new";
/** The GM seat: its step, and its take over. */
const GM = "gm";

type Field = "player" | "name" | "pin" | "password";

const route = useRoute();
const router = useRouter();
const lobby = ref<Lobby | null>(null);
const definition = ref<PublicDefinition | null>(null);
const picked = ref("");
const player = ref(device.playerName);
const problem = ref("");
const busy = ref(false);
const pin = ref("");
const name = ref("");
const password = ref("");
/** The admin of the server takes the GM seat without the campaign's password. */
const admin = ref(false);
/** The ready-made start of a new character, or none. */
const preset = ref("");
/** What is wrong with one field. It is said beside that field, which may be far above the button. */
const wrong = ref<{ field: Field; text: string } | null>(null);
const content = useTemplateRef<HTMLElement>("content");
const problemOf = (field: Field) => (wrong.value?.field === field ? wrong.value.text : undefined);

async function refuse(field: Field, text: string) {
  wrong.value = { field, text };
  await nextTick();
  const input = content.value?.querySelector<HTMLElement>(`[data-field="${field}"]`);
  input?.focus({ preventScroll: true });
  input?.scrollIntoView({ block: "center" });
}
watch([player, name, pin, password], () => (wrong.value = null));

/** "list", "new", "pin", "takeover" or "gm", from the address so that Back works. */
const step = computed(() => (typeof route.query["step"] === "string" ? route.query["step"] : "list"));
const subject = computed(() => String(route.query["c"] ?? ""));
const character = computed(() => lobby.value?.characters.find((c) => c.id === subject.value));

async function load() {
  problem.value = "";
  try {
    const [table, system, server] = await Promise.all([
      tableApi.lobby(),
      tableApi.definition(),
      adminApi.state().catch(() => null),
    ]);
    admin.value = server?.signedIn ?? false;
    definition.value = system;
    lobby.value = table;
  } catch (error) {
    if (reasonOf(error) === "Join with a room code first.") await router.replace("/join");
    else problem.value = words(error);
  }
}
/** May take the GM seat: this phone gave the campaign's GM password, or is the server admin's. */
const runs = computed(() => Boolean(lobby.value?.manages) || admin.value);
/** A phone with a seat and no character of its own holds the GM seat. */
const holdsGm = computed(() => Boolean(lobby.value?.mine) && !lobby.value?.characters.some((c) => c.mine));
const campaignPage = computed(() => ({
  name: admin.value ? "campaign" : "manage",
  params: { id: lobby.value?.campaign.id ?? "" },
}));
onMounted(load);
/** An address naming a step or a character that does not exist leads back to the list. */
watch([lobby, step, subject], () => {
  if (!lobby.value || ["list", "new", GM].includes(step.value)) return;
  if (subject.value === GM && step.value === "takeover") {
    if (!runs.value) void router.replace({ query: { step: GM } });
    return;
  }
  const known = lobby.value.characters.some((c) => c.id === subject.value);
  if (!known || (step.value !== "pin" && step.value !== "takeover")) void router.replace("/claim");
});
watch(step, () => {
  problem.value = "";
  wrong.value = null;
  pin.value = "";
  password.value = "";
});
watch([picked, step], () => (switching.value = null));
watch(picked, async () => {
  pin.value = "";
  wrong.value = null;
  await nextTick();
  // A PIN field that opens under the dock is not seen.
  content.value?.querySelector(".claim-pin")?.scrollIntoView({ block: "nearest" });
});

const SHORT_PIN = "A PIN has 6 characters or more.";
/** Nobody holds it, nobody has played it and no PIN locks it, so whoever takes it may set one. */
const unclaimed = (item: Lobby["characters"][number]) => !item.mine && !item.heldBy && !item.pin && !item.played;

const stateOf = (item: Lobby["characters"][number]) => {
  if (item.mine) return "On this phone";
  if (item.heldBy) return `Taken by ${item.heldBy}`;
  return item.pin ? "PIN needed" : "Free";
};

const chosen = computed(() => {
  if (picked.value === NEW) return "Create a character";
  const found = lobby.value?.characters.find((c) => c.id === picked.value);
  if (!found) return "Pick a character first";
  if (found.mine) return `Open ${found.name}`;
  return found.heldBy ? `Take over ${found.name}` : `Play ${found.name}`;
});

/** A claim that gives up the character this phone holds, waiting to be confirmed. */
const switching = ref<{ claim: Omit<Claim, "playerName">; warning: string } | null>(null);

function unsent(): number {
  try {
    const kept = JSON.parse(localStorage.getItem("hireling.unsent") ?? "null") as { queue?: []; failed?: [] } | null;
    return (kept?.queue?.length ?? 0) + (kept?.failed?.length ?? 0);
  } catch {
    return 0;
  }
}

/** What would be lost or opened by leaving the character held now; nothing when there is none. */
function cost(what: Omit<Claim, "playerName">): string {
  const held = lobby.value?.mine ? lobby.value.characters.find((c) => c.mine) : undefined;
  const gmSeat = holdsGm.value;
  if ((!held && !gmSeat) || (held && what.character === held.id) || (gmSeat && what.gm)) return "";
  const lost = unsent();
  return [
    held ? `This phone holds ${held.name} and gives that character up.` : "This phone holds the GM seat and gives it up.",
    lost ? `${lost} unsent ${lost === 1 ? "change is" : "changes are"} lost.` : "",
    what.gm && !lobby.value?.hasGm ? "As GM it shows the enemies, the GM's rules and the adventure." : "",
  ]
    .filter(Boolean)
    .join(" ");
}

async function claim(what: Omit<Claim, "playerName">, agreed = false) {
  if (!player.value.trim()) return refuse("player", "Enter your name.");
  const warning = agreed ? "" : cost(what);
  if (warning) {
    switching.value = { claim: what, warning };
    await focusOn("[data-switch]");
    return;
  }
  switching.value = null;
  busy.value = true;
  problem.value = "";
  try {
    await tableApi.claim({ playerName: player.value.trim(), ...what });
    device.playerName = player.value.trim();
    resetSession();
    await router.push(what.gm ? "/gm" : what.newCharacter ? "/edit?step=card" : "/play");
  } catch (error) {
    // Someone was faster: ask before taking it from them.
    if (reasonOf(error) === "taken" && !what.takeOver) {
      await router.push({ query: { step: "takeover", c: what.gm ? GM : (what.character ?? "") } });
      await load();
    } else if (reasonOf(error) === "invalid" && what.pin && what.character) {
      void refuse("pin", "A PIN cannot be set here for this character. Empty the PIN field, then set one in Settings.");
    } else {
      // The card may have changed since the list was read: somebody took it, or gave it a PIN.
      await load();
      if ((reasonOf(error) === "wrong-pin" || reasonOf(error) === "locked") && what.pin) void refuse("pin", words(error));
      else problem.value = words(error);
    }
  } finally {
    busy.value = false;
  }
}

async function choose() {
  if (picked.value === NEW) return router.push({ query: { step: NEW } });
  const found = lobby.value?.characters.find((c) => c.id === picked.value);
  if (!found) return (problem.value = "Pick a character first.");
  if (found.mine) return router.push("/play");
  if (found.heldBy) return router.push({ query: { step: "takeover", c: found.id } });
  if (pin.value && pin.value.length < 6) return refuse("pin", SHORT_PIN);
  return claim({ character: found.id, ...(pin.value ? { pin: pin.value } : {}) });
}

async function unlock() {
  if (!password.value) return refuse("password", "Enter the GM password.");
  busy.value = true;
  problem.value = "";
  try {
    await tableApi.unlock(password.value);
    password.value = "";
    await load();
    await focusOn("[data-runs]");
  } catch (error) {
    const reason = reasonOf(error);
    if (reason === "wrong-password" || reason === "locked") void refuse("password", words(error));
    else problem.value = words(error);
  } finally {
    busy.value = false;
  }
}

function create() {
  if (!player.value.trim()) return refuse("player", "Enter your name.");
  if (!name.value.trim()) return refuse("name", "Give the character a name.");
  if (pin.value && pin.value.length < 6) return refuse("pin", SHORT_PIN);
  return claim({
    // Maximums are set on the sheet's own steps, which follow.
    newCharacter: { name: name.value.trim(), pools: {}, ...(preset.value ? { preset: preset.value } : {}) },
    ...(pin.value ? { pin: pin.value } : {}),
  });
}

const takeOver = () =>
  subject.value === GM ? claim({ gm: true, takeOver: true }) : claim({ character: subject.value, takeOver: true });

function withPin() {
  if (!pin.value) return refuse("pin", "Enter the PIN.");
  return claim({ character: subject.value, pin: pin.value, takeOver: true });
}

const title = computed(() => {
  if (step.value === "new") return "New character";
  if (step.value === GM) return "I run this game";
  if (step.value === "pin") return character.value?.name ?? "Enter the PIN";
  if (step.value === "takeover") return `Take over ${subject.value === GM ? "the GM seat" : (character.value?.name ?? "")}?`;
  return "Who are you playing?";
});
const subtitle = computed(() => {
  if (step.value === "pin" || step.value === "takeover") {
    return character.value?.heldBy ? `Taken by ${character.value.heldBy}` : undefined;
  }
  const campaign = lobby.value?.campaign;
  return campaign ? `${campaign.name}. Room code ${campaign.roomCode}` : undefined;
});
</script>

<template>
  <AppScreen
    :title="title"
    :subtitle="subtitle"
    :anchor-bottom="step === 'pin' || step === 'takeover'"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        :to="step === 'list' ? '/' : '/claim'"
        aria-current-value="false"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">{{ step === "list" ? "Back to the start page" : "Back to the characters" }}</span>
      </RouterLink>
    </template>

    <div
      ref="content"
      class="claim"
    >
      <ProblemNote v-if="problem">
        <p>{{ problem }}</p>
        <button
          v-if="!lobby"
          type="button"
          class="btn line"
          @click="load"
        >
          Try again
        </button>
      </ProblemNote>
      <p
        v-if="!lobby && !problem"
        role="status"
      >
        Loading the table.
      </p>

      <template v-else-if="lobby && step === 'list'">
        <NameField
          v-model="player"
          label="Your name"
          field="player"
          autocomplete="nickname"
          :problem="problemOf('player')"
        />
        <RouterLink
          class="link to-gm"
          aria-current-value="false"
          :to="{ query: { step: 'gm' } }"
        >
          <AppIcon
            name="gm"
            :size="18"
            class="tone-gm"
          />I run this game
        </RouterLink>
        <fieldset class="choices">
          <legend class="sr">
            Who are you playing?
          </legend>
          <ul class="cards">
            <li
              v-for="item in lobby.characters"
              :key="item.id"
            >
              <CharacterCard
                :name="item.name"
                :fields="item.fields"
                :definition="definition"
                :intro="item.intro"
                :portrait="item.portrait"
                :state="stateOf(item)"
                :icon="item.mine ? 'ok' : item.heldBy || item.pin ? 'lock' : 'dot'"
                :held="!item.mine && item.heldBy !== null"
                :selectable="item.mine || !item.pin"
                :checked="picked === item.id"
                @pick="picked = item.id"
              />
              <PinField
                v-if="picked === item.id && unclaimed(item)"
                v-model="pin"
                class="claim-pin"
                label="PIN, if you want one"
                hint="6 characters or more."
                why="Without a PIN, whoever takes this character later reads your private notes."
                autocomplete="new-password"
                :problem="problemOf('pin')"
              />
              <RouterLink
                v-if="item.pin && !item.mine"
                class="link"
                aria-current-value="false"
                :to="{ query: { step: 'pin', c: item.id } }"
              >
                This is mine, enter PIN<span class="sr">{{ ` for ${item.name}` }}</span>
              </RouterLink>
            </li>
            <li>
              <label
                class="card choice-card"
                :class="{ checked: picked === NEW }"
              >
                <input
                  type="radio"
                  name="character"
                  :checked="picked === NEW"
                  @change="picked = NEW"
                >
                <AppIcon name="plus" />New blank character
              </label>
            </li>
          </ul>
        </fieldset>
      </template>

      <template v-else-if="lobby && step === 'gm'">
        <form
          v-if="!runs && lobby.hasPassword"
          id="gm-form"
          class="form"
          novalidate
          @submit.prevent="unlock"
        >
          <p>Enter the GM password of this campaign to prepare it, or to take the GM seat.</p>
          <PasswordField
            v-model="password"
            name="gm-password"
            label="GM password"
            autocomplete="current-password"
            :problem="problemOf('password')"
          />
        </form>
        <p v-else-if="!runs">
          This campaign has no GM password yet. The admin of this server sets one on the campaign page.
        </p>
        <template v-else>
          <p
            data-runs
            tabindex="-1"
          >
            {{ holdsGm ? "This phone holds the GM seat." : "This phone may take the GM seat, or leave it empty." }}
          </p>
          <NameField
            v-if="!holdsGm"
            v-model="player"
            label="Your name"
            field="player"
            autocomplete="nickname"
            :problem="problemOf('player')"
          />
          <RouterLink
            class="btn line"
            :to="campaignPage"
          >
            Open the campaign page
          </RouterLink>
        </template>
      </template>

      <form
        v-else-if="lobby && step === 'new'"
        id="new-form"
        class="form"
        novalidate
        @submit.prevent="create"
      >
        <NameField
          v-model="player"
          label="Your name"
          field="player"
          autocomplete="nickname"
          :problem="problemOf('player')"
        />
        <NameField
          v-model="name"
          label="Character name"
          field="name"
          :problem="problemOf('name')"
        />
        <label
          v-if="definition?.presets?.length"
          class="field"
        >
          Start from
          <select
            v-model="preset"
            name="preset"
          >
            <option value="">Nothing, fill it in myself</option>
            <option
              v-for="item in definition.presets"
              :key="item.id"
              :value="item.id"
            >{{ item.label }}</option>
          </select>
        </label>
        <PinField
          v-model="pin"
          label="PIN, if you want one"
          hint="6 characters or more."
          why="Without a PIN, whoever takes this character later reads your private notes."
          autocomplete="new-password"
          :problem="problemOf('pin')"
        />
      </form>

      <form
        v-else-if="lobby && step === 'pin'"
        id="pin-form"
        class="form"
        novalidate
        @submit.prevent="withPin"
      >
        <NameField
          v-model="player"
          label="Your name"
          field="player"
          autocomplete="nickname"
          :problem="problemOf('player')"
        />
        <PinField
          v-model="pin"
          label="PIN"
          autocomplete="current-password"
          :problem="problemOf('pin')"
        />
        <p class="sub">
          Entering it moves this character to this phone. Without a PIN, ask the admin.
        </p>
      </form>

      <template v-else-if="lobby && step === 'takeover'">
        <NameField
          v-model="player"
          label="Your name"
          field="player"
          autocomplete="nickname"
          :problem="problemOf('player')"
        />
        <p>The phone that holds it now is signed out of it.</p>
      </template>
    </div>

    <ProblemNote
      v-if="switching"
      data-switch
      tabindex="-1"
    >
      <p>{{ switching.warning }}</p>
      <button
        type="button"
        class="btn destructive"
        :disabled="busy"
        @click="claim(switching.claim, true)"
      >
        {{ "gm" in switching.claim ? "Take the GM seat here" : "Take this character here" }}
      </button>
      <button
        type="button"
        class="btn line"
        @click="switching = null"
      >
        {{ "gm" in switching.claim ? "Keep my seat" : "Keep my character" }}
      </button>
    </ProblemNote>

    <template #dock>
      <ScreenDock v-if="lobby">
        <button
          v-if="step === 'new'"
          type="submit"
          form="new-form"
          class="btn primary"
          :disabled="busy"
        >
          Create a character
        </button>
        <button
          v-else-if="step === 'list'"
          type="button"
          class="btn primary"
          :disabled="busy || !picked"
          @click="choose"
        >
          {{ chosen }}
        </button>
        <button
          v-else-if="step === 'pin'"
          type="submit"
          form="pin-form"
          class="btn primary"
          :disabled="busy"
        >
          Take this character
        </button>
        <button
          v-else-if="step === 'gm' && !runs && lobby.hasPassword"
          type="submit"
          form="gm-form"
          class="btn primary"
          :disabled="busy"
        >
          Continue
        </button>
        <RouterLink
          v-else-if="step === 'gm' && runs && holdsGm"
          class="btn primary"
          to="/gm"
        >
          Open the table
        </RouterLink>
        <button
          v-else-if="step === 'gm' && runs"
          type="button"
          class="btn primary"
          :disabled="busy"
          @click="claim({ gm: true })"
        >
          Take the GM seat
        </button>
        <button
          v-else-if="step === 'takeover'"
          type="button"
          class="btn primary"
          :disabled="busy"
          @click="takeOver"
        >
          {{ subject === GM ? "Take the GM seat over" : "Take this character over" }}
        </button>
      </ScreenDock>
    </template>
  </AppScreen>
</template>

<style>
.claim {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding-block: var(--space-3);
  overflow-wrap: anywhere;
}
.to-gm {
  align-self: flex-start;
}
.choices {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.cards {
  display: grid;
  gap: var(--space-2);
}
.cards li > .link {
  width: 100%;
}
/* The link and Show more belong to the card above them, not to the next one. */
.cards li:has(> .link) {
  padding-bottom: var(--space-3);
}
.claim-pin {
  padding: var(--space-2) 0;
}
.choice-card {
  align-items: center;
  min-height: 4rem;
}
</style>
