<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { RouterLink, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import JoinCode from "../../table/JoinCode.vue";
import JoinSteps from "../../table/JoinSteps.vue";
import AdminScreen from "../AdminScreen.vue";
import ProblemNote from "../ProblemNote.vue";
import { adminApi, ApiError, type CampaignDetail } from "../api";
import { useExplain } from "../explain";
import { focusOn } from "../focus";

const { id } = defineProps<{ id: string }>();
const explain = useExplain();
const router = useRouter();
const campaign = ref<CampaignDetail | null>(null);
const missing = ref(false);
const problem = ref("");
const notice = ref("");
const busy = ref(false);
/** The character whose PIN is about to be reset. */
const resetting = ref<string | null>(null);
const deleting = ref(false);
const typed = ref("");

const players = computed(() => campaign.value?.seats.filter((seat) => seat.kind === "player") ?? []);
const gm = computed(() => campaign.value?.seats.find((seat) => seat.kind === "gm"));
const free = computed(() => campaign.value?.characters.filter((character) => !character.claimed) ?? []);
const characterName = (id: string | null) => campaign.value?.characters.find((item) => item.id === id)?.name;
/** The player, with the character where its name is known. */
const who = (seat: { character: string | null; player: string }) => {
  const character = characterName(seat.character);
  return character ? `${seat.player} (${character})` : seat.player;
};
const confirmed = computed(() => typed.value.trim() === campaign.value?.name.trim());

async function load() {
  try {
    campaign.value = await adminApi.campaign(id);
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
    problem.value = explain(error);
  } finally {
    busy.value = false;
  }
  await focusOn(problem.value ? ".problem" : ".notice");
}

const update = () =>
  act(async () => {
    await adminApi.updateCampaign(id);
    campaign.value = await adminApi.campaign(id);
    notice.value = "The campaign now uses the newest version of the rulebook.";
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
      <p>There is no such campaign.</p>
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
      Reading the campaign.
    </p>
    <template v-if="campaign">
      <section class="part">
        <h2>Room code</h2>
        <JoinCode :code="campaign.roomCode" />
        <JoinSteps />
      </section>

      <section class="part">
        <h2>Rulebook</h2>
        <template v-if="campaign.version < campaign.latest">
          <p>A newer version of {{ campaign.system }} is saved. This campaign still uses the older one.</p>
          <button
            type="button"
            class="btn primary"
            :disabled="busy"
            @click="update"
          >
            Take the new version
          </button>
        </template>
        <p v-else>
          Uses the newest saved version of {{ campaign.system }}.
        </p>
      </section>

      <section class="part">
        <h2>Players</h2>
        <p v-if="gm">
          GM: {{ gm.player }}
        </p>
        <p v-else>
          No GM. A GM is optional.
        </p>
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
              <span v-if="characterName(seat.character)">{{ characterName(seat.character) }}</span>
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
                <p>Reset the PIN of {{ who(seat) }}? Anyone with the room code can then take the character.</p>
                <div class="actions">
                  <button
                    type="button"
                    class="btn destructive"
                    :disabled="busy"
                    @click="reset(seat.character, seat.player)"
                  >
                    Yes, reset it
                  </button>
                  <button
                    type="button"
                    class="btn line"
                    data-safe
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
        <template v-if="free.length">
          <h3>Characters nobody has taken</h3>
          <ul>
            <li
              v-for="character in free"
              :key="character.id"
            >
              {{ character.name }}
            </li>
          </ul>
        </template>
      </section>

      <section class="part">
        <h2>More</h2>
        <RouterLink
          class="btn line"
          :to="{ name: 'characters' }"
        >
          Import character sheets
        </RouterLink>
        <RouterLink
          class="btn line"
          :to="{ name: 'invite' }"
        >
          Invite someone to start their own campaign
        </RouterLink>
        <div
          v-if="deleting"
          class="part"
        >
          <p>
            "{{ campaign.name }}" is removed with all its characters, sessions and notes. The rulebook stays.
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
    </template>
  </AdminScreen>
</template>

<style>
.part {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-3);
  min-width: 0;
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
