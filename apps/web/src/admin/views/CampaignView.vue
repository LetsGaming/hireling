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
import { useAskWhileFilled } from "../sending";
import UpdateRulebook from "../UpdateRulebook.vue";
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
    await nextTick();
    if (route.hash) document.querySelector(route.hash)?.scrollIntoView();
    // The checklist's button asks for the code itself. Asked once: a reload must not replace it.
    if (route.query["gm"] === "code") {
      await router.replace({ query: {}, hash: route.hash });
      await makeGmCode();
    }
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

useAskWhileFilled(() => asking.value && newName.value.trim() !== campaign.value?.name);

/** The parts of the page, in their order, for the index at its head. */
const PARTS = [
  ["room-code", "Room code"],
  ["rulebook", "Rulebook"],
  ["players", "Players"],
  ["adventure", "Adventure"],
  ["documents", "Books and variants"],
  ["more", "Rename and invite"],
  ["delete", "Delete"],
] as const;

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

const makeGmCode = () =>
  act(async () => {
    gmCode.value = (await adminApi.gmCode(id)).code;
  }).then(() => (gmCode.value ? focusOn("[data-gm-code]") : undefined));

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
    gmCode.value = "";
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
    <nav
      v-if="campaign"
      class="part-index"
      aria-label="On this page"
    >
      <a
        v-for="[part, label] in PARTS"
        :key="part"
        class="link"
        :href="`#${part}`"
        @click.prevent="jump(part)"
      >{{ label }}</a>
    </nav>
    <div
      v-if="campaign"
      class="campaign-sections"
    >
      <section
        id="room-code"
        data-part="room-code"
        class="part"
      >
        <h2>Room code</h2>
        <JoinCode
          :code="campaign.roomCode"
          folded
        />
        <JoinSteps />
      </section>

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
          This rulebook marks no setting chapter. If your book has one, import the rulebook again.
        </p>
      </section>

      <section
        id="players"
        data-part="players"
        class="part"
      >
        <h2>Characters and players</h2>
        <p v-if="gm">
          GM: {{ gm.player }}{{ gm.held ? "" : ", on no device now" }}
        </p>
        <p v-else>
          No GM. A GM is optional.
        </p>
        <div
          v-if="gmCode"
          data-gm-code
          class="part"
          role="status"
          tabindex="-1"
        >
          <p>
            Works once, for 30 minutes. Make it when the GM is with you. On the GM's phone: join with the room code, pick
            "Take the GM seat with a code" and type <b class="gm-code">{{ gmCode }}</b>.
          </p>
          <p v-if="gm?.held">
            Using the code moves the GM seat to the phone that uses it, and the GM's phone now loses the seat. No PIN is
            asked. Until then nothing changes. "Free the GM seat" instead takes it from the GM's phone at once and leaves
            it empty.
          </p>
          <p v-else>
            Using the code gives the GM seat to the phone that uses it. No PIN is asked.
          </p>
          <CopyButton
            :text="gmCode"
            label="Copy the code"
          />
        </div>
        <div
          v-if="freeing === 'gm'"
          class="part ask"
        >
          <p id="free-warning">
            Free the GM seat? The GM's device is signed out of this campaign. What only the GM may see stays hidden.
            Make a GM code to take the seat again.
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
        <div class="actions">
          <button
            type="button"
            class="btn line"
            :disabled="busy"
            @click="makeGmCode"
          >
            {{ gm ? "Move the GM seat to another phone" : "Make a GM code" }}
          </button>
          <button
            v-if="gm?.held && freeing !== 'gm'"
            type="button"
            class="btn line"
            data-free="gm"
            @click="askFree('gm')"
          >
            Free the GM seat
          </button>
        </div>
        <p v-if="!roster.length">
          No characters yet.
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

      <AdventurePart :campaign="id" />

      <DocumentsPart :campaign="id" />

      <section
        id="more"
        data-part="more"
        class="part"
      >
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

      <section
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
