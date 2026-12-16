<script setup lang="ts">
import type { Lobby } from "@hireling/shared";
import { computed, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import AppScreen from "../../components/AppScreen.vue";
import ChoiceLink from "../../components/ChoiceLink.vue";
import SourceLink from "../../components/SourceLink.vue";
import { tableApi } from "../api";

const route = useRoute();
const lost = computed(() => route.query["missing"] === "1");
const lobby = ref<Lobby | null>(null);
/** No network, but this phone holds a copy of a sheet. */
const cached = ref(false);
/** A server without a single rulebook has nothing to join or start yet. */
const empty = ref(false);

onMounted(async () => {
  const [found, systems] = await Promise.all([
    tableApi.lobby().catch(() => null),
    tableApi.systems().catch(() => null),
  ]);
  lobby.value = found;
  cached.value = !found && systems === null && Boolean(localStorage.getItem("hireling.cache"));
  empty.value = !found && systems?.length === 0;
});

const resume = computed(() => {
  const table = lobby.value;
  if (cached.value) return { to: "/play", label: "Open your sheet", hint: "The copy kept on this phone" };
  if (!table) return null;
  const campaign = table.campaign.name;
  if (!table.mine) return { to: "/claim", label: "Continue: choose your character", hint: campaign };
  const character = table.characters.find((item) => item.mine);
  return character
    ? { to: "/play", label: "Continue", hint: `${character.name} in ${campaign}` }
    : { to: "/gm", label: "Continue", hint: `Run ${campaign}` };
});
</script>

<template>
  <AppScreen
    title="Hireling"
    :subtitle="empty ? 'Nothing is set up yet' : undefined"
  >
    <div class="start">
      <p
        v-if="lost"
        role="status"
        class="sub"
      >
        There is no page at that address. Start here.
      </p>
      <template v-if="empty">
        <p>No rulebook and no campaign yet. The person who runs this server does the setup once.</p>
        <ChoiceLink
          to="/admin"
          label="Set up this server"
          hint="Admin: add a rulebook or try without a book"
          next
        />
        <ChoiceLink
          to="/join"
          label="Join a table"
          hint="Works once a campaign exists"
        />
      </template>
      <template v-else>
        <p>Hireling tracks your character, reminds you of your abilities and looks up rules. It never rolls dice.</p>
        <ChoiceLink
          v-if="resume"
          v-bind="resume"
          next
        />
        <ChoiceLink
          to="/join"
          label="Join a table"
          hint="Someone gave you a room code or QR"
        />
        <ChoiceLink
          to="/campaigns/new"
          label="Start a campaign"
          hint="A new campaign, alone or with others. Needs an invite code"
        />
        <ChoiceLink
          to="/admin"
          label="Admin"
          hint="Whoever runs this server: rulebook and invite codes"
        />
        <p
          v-if="!resume"
          class="sub"
        >
          First time on a new server? Choose Admin. It lists what to do in order.
        </p>
      </template>
      <SourceLink />
    </div>
  </AppScreen>
</template>

<style>
.start {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding-block: var(--space-4);
}
</style>
