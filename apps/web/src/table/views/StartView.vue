<script setup lang="ts">
import { onMounted, ref } from "vue";
import { RouterLink } from "vue-router";
import AppScreen from "../../components/AppScreen.vue";
import { tableApi } from "../api";

const seat = ref<"sheet" | "gm" | null>(null);
/** This phone belongs to a campaign but has not chosen who it is yet. */
const unseated = ref(false);

onMounted(async () => {
  const lobby = await tableApi.lobby().catch(() => null);
  if (lobby) {
    seat.value = lobby.mine ? (lobby.characters.some((c) => c.mine) ? "sheet" : "gm") : null;
    unseated.value = !lobby.mine;
  } else if (localStorage.getItem("hireling.cache")) {
    // No network: the copy on this phone can still be read.
    seat.value = "sheet";
  }
});
</script>

<template>
  <AppScreen title="Hireling">
    <div class="start">
      <p>Hireling keeps track, reminds and looks things up at your table. The dice stay in your hands.</p>
      <RouterLink
        v-if="seat"
        class="btn primary"
        :to="seat === 'gm' ? '/gm' : '/play'"
      >
        {{ seat === "gm" ? "Back to the table" : "Open your sheet" }}
      </RouterLink>
      <RouterLink
        v-if="unseated"
        class="btn primary"
        to="/claim"
      >
        Continue: choose your seat
      </RouterLink>
      <RouterLink
        class="btn"
        :class="seat || unseated ? 'line' : 'primary'"
        to="/join"
      >
        Join a table
      </RouterLink>
      <RouterLink
        class="btn line"
        to="/campaigns/new"
      >
        Start a campaign
      </RouterLink>
      <RouterLink
        class="link"
        to="/admin"
      >
        Instance admin
      </RouterLink>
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
