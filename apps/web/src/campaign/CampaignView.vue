<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { type RouteLocationRaw, RouterLink, useRoute, useRouter } from "vue-router";
import AdminScreen from "../admin/AdminScreen.vue";
import ProblemNote from "../admin/ProblemNote.vue";
import { mayGiveUp, stayed, useAskWhileFilled } from "../admin/sending";
import UpdateRulebook from "../admin/UpdateRulebook.vue";
import { adminApi, ApiError, type CampaignDetail } from "../admin/api";
import { NOT_MANAGING, useExplain } from "../admin/explain";
import { focusOn } from "../admin/focus";
import AppIcon from "../components/AppIcon.vue";
import CopyButton from "../components/CopyButton.vue";
import LicenceNotice from "../components/LicenceNotice.vue";
import PasswordField from "../components/PasswordField.vue";
import JoinCode from "../table/JoinCode.vue";
import { words } from "../table/api";
import { closeGmPeek, openGmPeek } from "../table/gmPeek";
import { loopback } from "../table/reach";
import { added } from "../table/add/draft";
import { onCampaign } from "../table/campaigns";
import AdventurePart from "./AdventurePart.vue";
import DocumentsPart from "./DocumentsPart.vue";
import UnlockLink from "./UnlockLink.vue";

const MIN_PASSWORD = 10;

const { id, admin } = defineProps<{
  id: string;
  /** False for whoever holds the campaign's GM password, who is shown no admin parts. */
  admin: boolean;
}>();
const explain = useExplain();
const router = useRouter();
const route = useRoute();
const campaign = ref<CampaignDetail | null>(null);
/** These parts read for themselves, and what stands below them would move as they arrive. */
const adventureRead = ref(false);
const documentsRead = ref(false);
const loaded = computed(
  () => missing.value || Boolean(problem.value) || Boolean(campaign.value && adventureRead.value && documentsRead.value),
);
const missing = ref(false);
const problem = ref("");
const notice = ref("");
const busy = ref(false);
/** The seat about to be freed: a character's, or "gm". */
const freeing = ref<string | null>(null);
/** The character whose PIN is about to be reset. */
const resetting = ref<string | null>(null);
const deleting = ref(false);
const asking = ref(false);
const typed = ref("");
/** The character about to be deleted. */
const erasing = ref<string | null>(null);
const typedName = ref("");

const players = computed(() => campaign.value?.seats.filter((seat) => seat.kind === "player") ?? []);
const gm = computed(() => campaign.value?.seats.find((seat) => seat.kind === "gm"));
/** One row for each character, with who plays it, and one for each player whose character is not listed. */
const roster = computed(() => {
  const listed = (campaign.value?.characters ?? []).map((character) => ({
    key: character.id,
    id: character.id as string | null,
    name: character.name as string | undefined,
    seat: players.value.find((seat) => seat.character === character.id),
  }));
  const known = new Set(listed.map((row) => row.id));
  const others = players.value
    .filter((seat) => !known.has(seat.character ?? ""))
    .map((seat) => ({ key: seat.character ?? seat.player, id: seat.character, name: undefined, seat }));
  return [...listed, ...others];
});
const characterName = (id: string | null) => campaign.value?.characters.find((item) => item.id === id)?.name;
/** The player, with the character where its name is known. */
/** The player who sits on a character, whose seat goes with it. */
const playerOf = (character: string) => players.value.find((seat) => seat.character === character)?.player;
const who = (seat: { character: string | null; player: string }) => {
  const character = characterName(seat.character);
  return character ? `${seat.player} (${character})` : seat.player;
};
const confirmed = computed(() => typed.value.trim() === campaign.value?.name.trim());

async function load() {
  problem.value = "";
  try {
    campaign.value = await adminApi.campaign(id);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) missing.value = true;
    else problem.value = explain(error);
  }
}
onMounted(load);
// Only what is shown can be scrolled to or take the focus.
const stopWaiting = watch(loaded, async (now) => {
  // A load that failed shows nothing to scroll to yet; "Try again" may still.
  if (!now || !campaign.value) return;
  stopWaiting();
  await nextTick();
  if (route.hash) document.querySelector(route.hash)?.scrollIntoView();
  if (!added.name) return;
  notice.value = `${added.name} is added. A player can pick it.`;
  added.name = "";
  await focusOn(".notice");
});

async function act(work: () => Promise<void>) {
  busy.value = true;
  problem.value = "";
  notice.value = "";
  try {
    await work();
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      campaign.value = null;
      missing.value = true;
    } else problem.value = explain(error);
  } finally {
    busy.value = false;
  }
  await focusOn(problem.value || missing.value ? ".problem" : ".notice");
}

const newName = ref("");

async function renaming(value: boolean) {
  newName.value = value ? (campaign.value?.name ?? "") : "";
  asking.value = value;
  await focusOn(value ? "input[name=campaign-name]" : "[data-rename]");
}

useAskWhileFilled(() => asking.value && newName.value.trim() !== campaign.value?.name);

/** What a campaign is prepared with, in the order it is best done. Each step can be left for later. */
const checklist = computed(() => [
  { part: "adventure", label: "Adventure", optional: true, done: campaign.value?.adventure ?? false },
  { part: "characters", label: "Pre-made characters", optional: true, done: Boolean(campaign.value?.characters.some((item) => item.premade)) },
  { part: "invite", label: "Invite players", optional: false, done: Boolean(players.value.length) },
]);
const after = computed(() => [
  ["play", "GM seat"],
  ["gm-material", "GM material"],
  ["name", "Settings"],
  ...(admin ? [["delete", "Delete"]] : []),
] as const);
async function jump(part: string) {
  const heading = document.querySelector<HTMLElement>(`#${part} h2`);
  heading?.setAttribute("tabindex", "-1");
  heading?.focus({ preventScroll: true });
  document.getElementById(part)?.scrollIntoView();
}

const rename = () =>
  act(async () => {
    const name = newName.value.trim();
    if (!name) throw new Error("Give the campaign a name.");
    await adminApi.renameCampaign(id, name);
    campaign.value = await adminApi.campaign(id);
    asking.value = false;
    notice.value = "The campaign is renamed.";
  });

const password = ref("");
const passwordProblem = ref("");
const changing = ref(false);
/** A first password has its field at once; a later one is asked for. */
const passwordShown = computed(() => changing.value || campaign.value?.hasPassword === false);
watch(password, () => (passwordProblem.value = ""));
useAskWhileFilled(() => password.value !== "");

async function changingPassword(value: boolean) {
  changing.value = value;
  password.value = "";
  await focusOn(value ? "input[name=gm-password]" : "[data-password]");
}

async function savePassword() {
  if (password.value.length < MIN_PASSWORD) {
    passwordProblem.value = `Use at least ${MIN_PASSWORD} characters.`;
    return focusOn("input[name=gm-password]");
  }
  const first = !campaign.value?.hasPassword;
  await act(async () => {
    await adminApi.setGmPassword(id, password.value);
    password.value = "";
    changing.value = false;
    campaign.value = await adminApi.campaign(id);
    notice.value = first
      ? "The GM password is set."
      : "The GM password is changed. Every other phone has to enter the new one.";
  });
}

const link = computed(() => `${location.origin}/join?code=${campaign.value?.roomCode ?? ""}`);
const unreachable = loopback();

/** The screens of the table answer for the campaign this phone is on, which may be another one. */
async function toTable(to: RouteLocationRaw, first?: () => Promise<void>) {
  // Asked before the phone changes campaigns, which staying on the page could not take back.
  if (!mayGiveUp()) return;
  busy.value = true;
  problem.value = "";
  try {
    await onCampaign(id, campaign.value?.roomCode);
    await first?.();
    await router.push(to);
  } catch (error) {
    closeGmPeek();
    stayed();
    problem.value = words(error);
    await focusOn(".problem");
  } finally {
    busy.value = false;
  }
}

/** The warning before the GM material, asked for every time. */
const warning = ref(false);
async function warn(value: boolean) {
  warning.value = value;
  await focusOn(value ? "[data-keep-hidden]" : "[data-gm-material]");
}
const openGmMaterial = (to: string) => toTable(to, () => openGmPeek(id, route.path));

const update = () =>
  act(async () => {
    await adminApi.updateCampaign(id);
    campaign.value = await adminApi.campaign(id);
    notice.value = "The campaign now uses the newest version of the rulebook.";
  });

const openSetting = (open: boolean) =>
  act(async () => {
    await adminApi.openSetting(id, open);
    campaign.value = await adminApi.campaign(id);
    notice.value = open ? "Players can read the setting chapter." : "The setting chapter is closed to players.";
  });

const reset = (character: string, player: string) =>
  act(async () => {
    await adminApi.resetPin(id, character);
    resetting.value = null;
    campaign.value = await adminApi.campaign(id);
    notice.value = `${player} has no PIN now. They can set a new one in Settings.`;
  });

async function askReset(character: string | null) {
  const was = resetting.value;
  resetting.value = character;
  await focusOn(character ? "[data-safe]" : `[data-reset="${was}"]`);
}

async function askFree(seat: string | null) {
  const was = freeing.value;
  freeing.value = seat;
  await focusOn(seat ? "[data-keep-seat]" : `[data-free="${was}"]`);
}

const free = (seat: { character: string } | { gm: true }, said: string) =>
  act(async () => {
    await adminApi.freeSeat(id, seat);
    freeing.value = null;
    campaign.value = await adminApi.campaign(id);
    notice.value = said;
  });

async function askDelete(value: boolean) {
  deleting.value = value;
  typed.value = "";
  await focusOn(value ? "[data-keep]" : "[data-delete]");
}

async function askErase(character: string | null) {
  const was = erasing.value;
  erasing.value = character;
  typedName.value = "";
  await focusOn(character ? "[data-keep-character]" : `[data-erase="${was}"]`);
}

const sameName = (name: string) => typedName.value.trim() === name.trim();

async function erase(character: { id: string; name: string }) {
  if (!sameName(character.name)) return;
  await act(async () => {
    await adminApi.removeCharacter(id, character.id);
    erasing.value = null;
    campaign.value = await adminApi.campaign(id);
    notice.value = `${character.name} is deleted.`;
  });
}

async function remove() {
  if (!confirmed.value) return;
  await act(async () => {
    await adminApi.removeCampaign(id);
    // Takes the forms off the page first: nothing typed into them is worth asking about now.
    campaign.value = null;
    await nextTick();
    await router.push({ name: "admin" });
  });
}
</script>

<template>
  <AdminScreen
    :title="campaign?.name ?? 'Campaign'"
    :subtitle="campaign ? `Rulebook: ${campaign.system}` : undefined"
    wide
    :back="admin ? { to: '/admin', label: 'Back to the checklist' } : { to: '/claim', label: 'Back to the characters' }"
    :sign-out="admin"
    :loaded="loaded"
    long-title
  >
    <p
      class="notice"
      role="status"
      tabindex="-1"
    >
      <template v-if="notice">
        <AppIcon name="ok" /> {{ notice }}
      </template>
    </p>
    <ProblemNote v-if="missing">
      <p>There is no such campaign. It may have been deleted.</p>
    </ProblemNote>
    <ProblemNote v-if="problem">
      <p>{{ problem }}</p>
      <UnlockLink
        v-if="problem === NOT_MANAGING"
        :campaign="id"
      />
      <button
        v-else-if="!campaign"
        type="button"
        class="btn line"
        @click="load"
      >
        Try again
      </button>
    </ProblemNote>
    <nav
      v-if="campaign"
      class="checklist"
      aria-label="Checklist"
    >
      <ul>
        <li
          v-for="step in checklist"
          :key="step.part"
          :class="{ 'is-done': step.done }"
        >
          <span
            class="mark"
            aria-hidden="true"
          ><AppIcon
            v-if="step.done"
            name="ok"
            :size="16"
          /></span>
          <a
            class="link"
            :href="`#${step.part}`"
            @click.prevent="jump(step.part)"
          >{{ step.label }}</a>
          <span class="sr">{{ step.done ? "Done." : "Not done yet." }}</span>
          <span
            v-if="step.optional"
            class="sub"
          >optional</span>
        </li>
      </ul>
      <p class="part-index">
        <a
          v-for="[part, label] in after"
          :key="part"
          class="link"
          :href="`#${part}`"
          @click.prevent="jump(part)"
        >{{ label }}</a>
      </p>
    </nav>
    <div
      v-if="campaign"
      class="campaign-sections"
    >
      <AdventurePart
        :campaign="id"
        @stored="campaign && (campaign.adventure = $event)"
        @read="adventureRead = true"
      />

      <section
        id="characters"
        data-part="characters"
        class="part"
      >
        <h2>Pre-made characters</h2>
        <p>
          Import filled-in character sheets (PDF) and players pick one when they join. They can also create their own.
        </p>
        <p v-if="campaign.characters.length">
          {{ campaign.characters.length }} {{ campaign.characters.length === 1 ? "character" : "characters" }} in the
          campaign.
        </p>
        <RouterLink
          class="btn line"
          :to="admin ? { name: 'characters', query: { campaign: id } } : { name: 'campaign-characters', params: { id } }"
        >
          Import character sheets
        </RouterLink>
        <RouterLink
          class="btn line"
          :to="{ name: admin ? 'admin-campaign-add' : 'campaign-add', params: { id } }"
        >
          Add a character by hand
        </RouterLink>
      </section>

      <section
        id="invite"
        data-part="room-code"
        class="part"
      >
        <h2>Invite players</h2>
        <template v-if="!unreachable">
          <p>Send players this link, or let them scan the QR code.</p>
          <p class="invite-link">
            {{ link }}
          </p>
          <CopyButton
            :text="link"
            label="Copy the link"
          />
        </template>
        <JoinCode
          :code="campaign.roomCode"
          folded
        />
      </section>

      <section
        id="play"
        data-part="play"
        class="part"
      >
        <h2>GM seat or character</h2>
        <p v-if="gm">
          GM: {{ gm.player }}{{ gm.held ? "" : ", on no device now" }}
        </p>
        <p v-else>
          No GM. A GM is optional.
        </p>
        <div class="actions">
          <button
            type="button"
            class="btn line"
            :disabled="busy"
            @click="toTable({ path: '/claim', query: { step: 'gm' } })"
          >
            Take the GM seat
          </button>
          <button
            type="button"
            class="btn line"
            :disabled="busy"
            @click="toTable('/claim')"
          >
            Play a character
          </button>
        </div>
        <div
          v-if="freeing === 'gm'"
          class="part ask"
        >
          <p id="free-warning">
            Free the GM seat? Another phone holding it is signed out of this campaign. What only the GM may see stays
            hidden. Whoever has the GM password can take the seat again.
          </p>
          <div class="actions">
            <button
              type="button"
              class="btn destructive"
              :disabled="busy"
              @click="free({ gm: true }, 'The GM seat is free.')"
            >
              Free the GM seat
            </button>
            <button
              type="button"
              class="btn line"
              data-keep-seat
              aria-describedby="free-warning"
              @click="askFree(null)"
            >
              Keep it
            </button>
          </div>
        </div>
        <button
          v-if="gm?.held && freeing !== 'gm'"
          type="button"
          class="btn line"
          data-free="gm"
          @click="askFree('gm')"
        >
          Free the GM seat
        </button>
      </section>

      <section
        id="gm-material"
        data-part="gm-material"
        class="part"
      >
        <h2>GM material</h2>
        <p>The adventure, its scenes and the rules for the GM, to read and to edit without taking the GM seat.</p>
        <div
          v-if="warning"
          class="part ask"
        >
          <p id="gm-warning">
            This shows what only the GM should know. If you play in this campaign, it spoils the game for you.
          </p>
          <div class="actions">
            <button
              v-if="campaign.adventure"
              type="button"
              class="btn destructive"
              :disabled="busy"
              @click="openGmMaterial('/adventure')"
            >
              Show the adventure
            </button>
            <button
              type="button"
              class="btn destructive"
              :disabled="busy"
              @click="openGmMaterial('/rules')"
            >
              Show the rules
            </button>
            <button
              type="button"
              class="btn line"
              data-keep-hidden
              aria-describedby="gm-warning"
              @click="warn(false)"
            >
              Keep it hidden
            </button>
          </div>
        </div>
        <button
          v-else
          type="button"
          class="btn line"
          data-gm-material
          @click="warn(true)"
        >
          Open GM material
        </button>
      </section>

      <section
        id="name"
        data-part="name"
        class="part"
      >
        <h2>Name</h2>
        <form
          v-if="asking"
          class="form"
          novalidate
          @submit.prevent="rename"
        >
          <label class="field">
            New name
            <input
              v-model="newName"
              name="campaign-name"
              maxlength="60"
              autocomplete="off"
            >
          </label>
          <div class="actions">
            <button
              type="submit"
              class="btn primary"
              :disabled="busy"
            >
              Save the name
            </button>
            <button
              type="button"
              class="btn line"
              @click="renaming(false)"
            >
              Keep the old name
            </button>
          </div>
        </form>
        <button
          v-else
          type="button"
          class="btn line"
          data-rename
          @click="renaming(true)"
        >
          Rename this campaign
        </button>
      </section>

      <section
        id="password"
        data-part="password"
        class="part"
      >
        <h2>GM password</h2>
        <p v-if="!campaign.hasPassword">
          No GM password is set. Until there is one, only the admin manages this campaign and nobody else can take an
          empty GM seat.
        </p>
        <p v-else>
          Whoever has it can prepare and run this campaign on any phone.
        </p>
        <form
          v-if="passwordShown"
          class="form password-form"
          novalidate
          @submit.prevent="savePassword"
        >
          <p v-if="campaign.hasPassword">
            Every other phone loses the right to manage this campaign, and the GM seat.
          </p>
          <PasswordField
            v-model="password"
            name="gm-password"
            label="New GM password"
            autocomplete="new-password"
            hint="10 characters or more."
            :problem="passwordProblem"
          />
          <div class="actions">
            <button
              type="submit"
              class="btn line"
              :disabled="busy"
            >
              {{ campaign.hasPassword ? "Change the password" : "Set the password" }}
            </button>
            <button
              v-if="campaign.hasPassword"
              type="button"
              class="btn line"
              @click="changingPassword(false)"
            >
              Keep the old one
            </button>
          </div>
        </form>
        <button
          v-else
          type="button"
          class="btn line"
          data-password
          @click="changingPassword(true)"
        >
          {{ admin ? "Change or reset the password" : "Change the password" }}
        </button>
      </section>

      <DocumentsPart
        :campaign="id"
        @read="documentsRead = true"
      />

      <section
        id="rulebook"
        data-part="rulebook"
        class="part"
      >
        <h2>Rulebook</h2>
        <template v-if="campaign.version < campaign.latest">
          <p>A newer version of {{ campaign.system }} is saved. This campaign still uses the older one.</p>
          <UpdateRulebook
            :busy="busy"
            @update="update"
          />
        </template>
        <p v-else>
          Uses the newest saved version of {{ campaign.system }}.
        </p>
        <LicenceNotice :text="campaign.attribution ?? undefined" />
        <template v-if="!campaign.setting.open">
          <p>
            The setting chapter is closed to players. The GM still reads it.
          </p>
          <p v-if="!campaign.setting.book">
            Players have no book to open while it is closed.
          </p>
          <button
            type="button"
            class="btn line"
            :disabled="busy"
            @click="openSetting(true)"
          >
            Let players read the setting chapter
          </button>
        </template>
        <template v-else-if="campaign.setting.known">
          <p>Players can read the setting chapter.</p>
          <p v-if="!campaign.setting.book">
            Closing it also takes the whole book from them.
          </p>
          <button
            type="button"
            class="btn line"
            :disabled="busy"
            @click="openSetting(false)"
          >
            Close the setting chapter to players
          </button>
        </template>
        <p v-else>
          This rulebook marks no setting chapter. If your book has one, {{ admin ? "import" : "ask the admin to import" }}
          the rulebook again.
        </p>
      </section>

      <section
        id="players"
        data-part="players"
        class="part"
      >
        <h2>Characters and players</h2>
        <p v-if="!roster.length">
          No characters yet. Add them above, or let each player add a sheet of their own after joining.
        </p>
        <ul class="players">
          <li
            v-for="row in roster"
            :key="row.key"
          >
            <span class="player">
              <b>{{ row.name ?? row.seat?.player }}</b>
              <span v-if="row.name && row.seat">played by {{ row.seat.player }}</span>
              <span class="tag"><AppIcon
                :name="row.seat?.held ? 'ok' : 'paper'"
                :size="16"
              />{{ row.seat?.held ? "Taken" : "Free to take" }}</span>
              <span
                v-if="row.seat?.pin"
                class="tag"
              ><AppIcon
                name="lock"
                :size="16"
              />Has a PIN</span>
            </span>
            <div
              v-if="row.id && resetting === row.id && row.seat"
              class="part ask"
            >
              <p id="reset-warning">
                Reset the PIN of {{ who(row.seat) }}? Anyone with the room code can then take the character.
              </p>
              <div class="actions">
                <button
                  type="button"
                  class="btn destructive"
                  :disabled="busy"
                  @click="reset(row.id, row.seat.player)"
                >
                  Reset PIN
                </button>
                <button
                  type="button"
                  class="btn line"
                  data-safe
                  aria-describedby="reset-warning"
                  @click="askReset(null)"
                >
                  Keep the PIN
                </button>
              </div>
            </div>
            <div
              v-else-if="row.id && freeing === row.id && row.seat"
              class="part ask"
            >
              <p id="free-warning">
                Free the seat of {{ row.name ?? row.seat.player }}? The device it is played on is signed out of this campaign, and the PIN is
                deleted. The character and its sheet stay. Whoever takes it next reads its notes, also the private ones.
              </p>
              <div class="actions">
                <button
                  type="button"
                  class="btn destructive"
                  :disabled="busy"
                  @click="free({ character: row.id }, `${row.name ?? row.seat.player} is free to take.`)"
                >
                  Free the seat
                </button>
                <button
                  type="button"
                  class="btn line"
                  data-keep-seat
                  aria-describedby="free-warning"
                  @click="askFree(null)"
                >
                  Keep it
                </button>
              </div>
            </div>
            <div
              v-else-if="row.id && erasing === row.id && row.name"
              class="part erase"
            >
              <p id="erase-warning">
                {{ row.name }} is deleted with the sheet and what the record of play says about it.
                <template v-if="playerOf(row.id)">
                  {{ playerOf(row.id) }} loses the seat and the notes only they could read.
                </template>
                This cannot be undone.
              </p>
              <label class="field">
                Type {{ row.name }} to confirm
                <input
                  v-model="typedName"
                  name="confirm-character"
                  autocomplete="off"
                  autocapitalize="off"
                  spellcheck="false"
                >
              </label>
              <div class="actions">
                <button
                  type="button"
                  class="btn destructive"
                  :disabled="busy || !sameName(row.name)"
                  @click="erase({ id: row.id, name: row.name })"
                >
                  <AppIcon name="no" />Delete {{ row.name }}
                </button>
                <button
                  type="button"
                  class="btn line"
                  data-keep-character
                  aria-describedby="erase-warning"
                  @click="askErase(null)"
                >
                  Keep it
                </button>
              </div>
            </div>
            <div
              v-else-if="row.id"
              class="actions"
            >
              <button
                v-if="row.seat?.held"
                type="button"
                class="link"
                :data-free="row.id"
                @click="askFree(row.id)"
              >
                Free the seat<span class="sr">{{ ` of ${who(row.seat)}` }}</span>
              </button>
              <button
                v-if="row.seat?.pin"
                type="button"
                class="link"
                :data-reset="row.id"
                @click="askReset(row.id)"
              >
                Reset PIN<span class="sr">{{ ` of ${who(row.seat)}` }}</span>
              </button>
              <button
                v-if="row.name"
                type="button"
                class="link harm"
                :data-erase="row.id"
                @click="askErase(row.id)"
              >
                <AppIcon name="no" />Delete<span class="sr">{{ ` ${row.name}` }}</span>
              </button>
            </div>
          </li>
        </ul>
      </section>

      <section
        v-if="admin"
        id="more"
        data-part="more"
        class="part"
      >
        <h2>More</h2>
        <RouterLink
          class="btn line"
          :to="{ name: 'invite' }"
        >
          Invite someone to start their own campaign
        </RouterLink>
      </section>

      <section
        v-if="admin"
        id="delete"
        data-part="delete"
        class="part danger"
      >
        <h2>Delete</h2>
        <div
          v-if="deleting"
          class="part"
        >
          <p id="delete-warning">
            "{{ campaign.name }}" is deleted with all its characters, sessions and notes. The rulebook stays.
            This cannot be undone.
          </p>
          <label class="field">
            Type {{ campaign.name }} to confirm
            <input
              v-model="typed"
              name="confirm"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
            >
          </label>
          <div class="actions">
            <button
              type="button"
              class="btn destructive"
              :disabled="busy || !confirmed"
              @click="remove"
            >
              <AppIcon name="no" />Delete {{ campaign.name }}
            </button>
            <button
              type="button"
              class="btn line"
              data-keep
              aria-describedby="delete-warning"
              @click="askDelete(false)"
            >
              Keep it
            </button>
          </div>
        </div>
        <button
          v-else
          type="button"
          class="btn destructive"
          data-delete
          @click="askDelete(true)"
        >
          Delete this campaign
        </button>
      </section>
    </div>
  </AdminScreen>
</template>

<style>
.checklist ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.checklist li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: var(--space-2);
  border-bottom: 1px solid var(--rule);
}
.checklist .mark {
  display: grid;
  flex: none;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  border: 2px solid var(--rule-strong);
  border-radius: 50%;
}
.checklist .is-done .mark {
  color: var(--ok);
  border-color: var(--ok);
}
.invite-link {
  user-select: all;
  overflow-wrap: anywhere;
}
.password-form {
  width: 100%;
}
.part {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-3);
  min-width: 0;
}
.part-index {
  display: flex;
  flex-wrap: wrap;
  column-gap: var(--space-2);
  font-size: 1rem;
}
.part-index .link {
  padding: 0;
}
.campaign-sections {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}
.campaign-sections > .part {
  padding-top: var(--space-4);
  border-top: 1px solid var(--rule);
}
.campaign-sections > .danger {
  border-top-color: var(--harm);
}
@media (min-width: 60em) {
  .campaign-sections > .danger {
    grid-column: 1 / -1;
  }
}
/* In em, so that enlarged text falls back to one column. */
@media (min-width: 60em) {
  .campaign-sections {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
    gap: var(--space-6) var(--space-6);
  }
}
.players {
  width: 100%;
}
.players li {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
  min-height: 3.75rem;
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
.erase,
.ask {
  width: 100%;
}
.player {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}
/* Stays in the tree so a later message is announced, without leaving a gap. */
.notice:empty {
  position: absolute;
}
</style>
