<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import ProblemNote from "../../admin/ProblemNote.vue";
import { adminApi } from "../../admin/api";
import AppScreen from "../../components/AppScreen.vue";
import JoinCode from "../JoinCode.vue";
import { reasonOf, tableApi, words } from "../api";
import { resetSession } from "../session";

const router = useRouter();
const systems = ref<{ id: string; name: string }[] | null>(null);
const signedIn = ref(false);
const name = ref("");
const system = ref("");
const invite = ref("");
const problem = ref("");
const busy = ref(false);
/** Set once the campaign exists. */
const roomCode = ref("");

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

async function create() {
  problem.value = !name.value.trim()
    ? "Name the campaign."
    : !signedIn.value && !invite.value.trim()
      ? "Enter your invite code."
      : "";
  if (problem.value) return;
  busy.value = true;
  try {
    const created = await tableApi.createCampaign({
      name: name.value.trim(),
      systemId: system.value,
      ...(signedIn.value ? {} : { invite: invite.value.trim() }),
    });
    resetSession();
    roomCode.value = created.roomCode;
  } catch (error) {
    problem.value = reasonOf(error) === "not-allowed" ? "The invite code is wrong or already used." : words(error);
    busy.value = false;
  }
}
</script>

<template>
  <AppScreen
    title="Start a campaign"
    subtitle="This phone becomes the one that can take the GM seat."
    :anchor-bottom="false"
  >
    <div class="create">
      <div
        v-if="roomCode"
        class="created"
      >
        <h2>The campaign is ready</h2>
        <p>Players join with this code. It is also on the GM screen.</p>
        <JoinCode :code="roomCode" />
        <button
          type="button"
          class="btn primary"
          @click="router.push('/claim')"
        >
          Choose your seat
        </button>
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
        Reading the systems.
      </p>
      <p v-else-if="!systems.length">
        No rule system is installed yet. The admin imports a rulebook first.
      </p>
      <form
        v-else
        class="form"
        novalidate
        @submit.prevent="create"
      >
        <label class="field">
          Campaign name
          <input
            v-model="name"
            maxlength="60"
          >
        </label>
        <label class="field">
          Rule system
          <select v-model="system">
            <option
              v-for="item in systems"
              :key="item.id"
              :value="item.id"
            >{{ item.name }}</option>
          </select>
        </label>
        <label
          v-if="!signedIn"
          class="field"
        >
          Invite code
          <input
            v-model="invite"
            maxlength="40"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
          >
          <span class="hint">The admin of this instance gives them out. Each works once.</span>
        </label>
        <ProblemNote v-if="problem">
          <p>{{ problem }}</p>
        </ProblemNote>
        <button
          type="submit"
          class="btn primary"
          :disabled="busy"
        >
          Start the campaign
        </button>
      </form>
    </div>
  </AppScreen>
</template>

<style>
.create {
  padding-block: var(--space-4);
  overflow-wrap: anywhere;
}
.created {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
</style>
