<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import LicenceNotice from "../../components/LicenceNotice.vue";
import JoinCode from "../../table/JoinCode.vue";
import JoinSteps from "../../table/JoinSteps.vue";
import AdminScreen from "../AdminScreen.vue";
import CopyButton from "../../components/CopyButton.vue";
import AdventurePart from "../AdventurePart.vue";
import DocumentsPart from "../DocumentsPart.vue";
import ProblemNote from "../ProblemNote.vue";
import { adminApi, ApiError, type CampaignDetail } from "../api";
import { useExplain } from "../explain";
import { focusOn } from "../focus";

const { id } = defineProps<{ id: string }>();
const explain = useExplain();
const router = useRouter();
const route = useRoute();
const campaign = ref<CampaignDetail | null>(null);
const missing = ref(false);
const problem = ref("");
const notice = ref("");
const busy = ref(false);
/** A code for another phone to take the GM seat, once asked for. */
const gmCode = ref("");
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
    await nextTick();
    if (route.hash) document.querySelector(route.hash)?.scrollIntoView();
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) missing.value = true;
    else problem.value = explain(error);
  }
}
onMounted(load);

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

const rename = () =>
  act(async () => {
    const name = newName.value.trim();
    if (!name) throw new Error("Give the campaign a name.");
    await adminApi.renameCampaign(id, name);
    campaign.value = await adminApi.campaign(id);
    asking.value = false;
    notice.value = "The campaign is renamed.";
  });

const makeGmCode = () =>
  act(async () => {
    gmCode.value = (await adminApi.gmCode(id)).code;
  }).then(() => (gmCode.value ? focusOn("[data-gm-code]") : undefined));

const updating = ref(false);
async function askUpdate(value: boolean) {
  updating.value = value;
  await focusOn(value ? "[data-keep-version]" : "[data-update]");
}

const update = () =>
  act(async () => {
    await adminApi.updateCampaign(id);
    updating.value = false;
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
    await router.push({ name: "admin" });
  });
}
</script>

<template>
  <AdminScreen
    :title="campaign?.name ?? 'Campaign'"
    :subtitle="campaign ? `Rulebook: ${campaign.system}` : undefined"
    wide
    sign-out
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
      <button
        v-if="!campaign"
        type="button"
        class="btn line"
        @click="load"
      >
        Try again
      </button>
    </ProblemNote>
    <p v-if="!campaign && !missing && !problem">
      Loading.
    </p>
    <div
      v-if="campaign"
      class="campaign-sections"
    >
      <section class="part">
        <h2>Room code</h2>
        <JoinCode :code="campaign.roomCode" />
        <JoinSteps />
      </section>

      <section class="part">
        <h2>Rulebook</h2>
        <template v-if="campaign.version < campaign.latest">
          <p>A newer version of {{ campaign.system }} is saved. This campaign still uses the older one.</p>
          <template v-if="updating">
            <p id="update-warning">
              The table changes to the newest rulebook at once, also in the middle of a game. There is no way back.
            </p>
            <div class="actions">
              <button
                type="button"
                class="btn primary"
                :disabled="busy"
                @click="update"
              >
                Yes, update
              </button>
              <button
                type="button"
                class="btn line"
                data-keep-version
                aria-describedby="update-warning"
                @click="askUpdate(false)"
              >
                Keep the current one
              </button>
            </div>
          </template>
          <button
            v-else
            type="button"
            class="btn primary"
            data-update
            :disabled="busy"
            @click="askUpdate(true)"
          >
            Update to the new version
          </button>
        </template>
        <p v-else>
          Uses the newest saved version of {{ campaign.system }}.
        </p>
        <LicenceNotice :text="campaign.attribution ?? undefined" />
        <p v-if="!campaign.setting.open || campaign.setting.known">
          The setting chapter is the part of the book about the world and its story.
        </p>
        <template v-if="!campaign.setting.open">
          <p>
            The setting chapter is closed to players: they cannot search, open or follow links to it. The GM still reads
            it.
          </p>
          <p v-if="!campaign.setting.book">
            Players have no book to open while it is closed, because there is no copy without those pages.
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
            Closing it also takes the whole book from them: there is no copy without those pages.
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
          This rulebook does not mark a setting chapter, so there is nothing to close. If your book has one, import the
          rulebook again.
        </p>
      </section>

      <section
        id="players"
        class="part"
      >
        <h2>Players</h2>
        <p v-if="gm">
          GM: {{ gm.player }}
        </p>
        <p v-else>
          No GM. A GM is optional.
        </p>
        <p
          v-if="gmCode"
          data-gm-code
          role="status"
          tabindex="-1"
        >
          Works once, for 30 minutes. Make it when the GM is with you. On the GM's phone: join with the room code, pick
          "Take the GM seat with a code" and type <b class="gm-code">{{ gmCode }}</b>.
        </p>
        <CopyButton
          v-if="gmCode"
          :text="gmCode"
          label="Copy the code"
        />
        <button
          type="button"
          class="btn line"
          :disabled="busy"
          @click="makeGmCode"
        >
          {{ gm ? "Move the GM seat to another phone" : "Make a GM code" }}
        </button>
        <p v-if="!players.length">
          No player has picked a character yet.
        </p>
        <ul class="players">
          <li
            v-for="seat in players"
            :key="seat.character ?? seat.player"
          >
            <span class="player">
              <b>{{ seat.player }}</b>
              <span v-if="characterName(seat.character)">plays {{ characterName(seat.character) }}</span>
              <span class="tag"><AppIcon
                :name="seat.pin ? 'lock' : 'dot'"
                :size="16"
              />{{ seat.pin ? "Has a PIN" : "No PIN" }}</span>
            </span>
            <template v-if="seat.pin && seat.character">
              <div
                v-if="resetting === seat.character"
                class="part"
              >
                <p id="reset-warning">
                  Reset the PIN of {{ who(seat) }}? Anyone with the room code can then take the character.
                </p>
                <div class="actions">
                  <button
                    type="button"
                    class="btn destructive"
                    :disabled="busy"
                    @click="reset(seat.character, seat.player)"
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
              <button
                v-else
                type="button"
                class="btn line"
                :data-reset="seat.character"
                @click="askReset(seat.character)"
              >
                Reset PIN<span class="sr"> of {{ who(seat) }}</span>
              </button>
            </template>
          </li>
        </ul>
      </section>

      <section
        v-if="campaign.characters.length"
        class="part"
      >
        <h2>Characters</h2>
        <ul class="players">
          <li
            v-for="character in campaign.characters"
            :key="character.id"
          >
            <span class="player">
              <b>{{ character.name }}</b>
              <span class="tag"><AppIcon
                :name="character.claimed ? 'ok' : 'paper'"
                :size="16"
              />{{ character.claimed ? "Taken" : "Nobody has taken it" }}</span>
            </span>
            <div
              v-if="erasing === character.id"
              class="part erase"
            >
              <p id="erase-warning">
                {{ character.name }} is deleted with the sheet and what the record of play says about it.
                <template v-if="playerOf(character.id)">
                  {{ playerOf(character.id) }} loses the seat and the notes only they could read.
                </template>
                This cannot be undone.
              </p>
              <label class="field">
                Type {{ character.name }} to confirm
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
                  :disabled="busy || !sameName(character.name)"
                  @click="erase(character)"
                >
                  <AppIcon name="no" />Delete {{ character.name }}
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
            <button
              v-else
              type="button"
              class="link harm"
              :data-erase="character.id"
              @click="askErase(character.id)"
            >
              <AppIcon name="no" />Delete<span class="sr">{{ ` ${character.name}` }}</span>
            </button>
          </li>
        </ul>
      </section>

      <AdventurePart :campaign="id" />

      <DocumentsPart :campaign="id" />

      <section class="part">
        <h2>More</h2>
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
        <RouterLink
          class="btn line"
          :to="{ name: 'characters', query: { campaign: id } }"
        >
          Import character sheets
        </RouterLink>
        <RouterLink
          class="btn line"
          :to="{ name: 'invite' }"
        >
          Invite someone to start their own campaign
        </RouterLink>
      </section>

      <section class="part danger">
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
.gm-code {
  font-size: 1.25rem;
  letter-spacing: 0.08em;
  user-select: all;
}
.part {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-3);
  min-width: 0;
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
.erase {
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
