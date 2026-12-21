<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId, useTemplateRef, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import ProblemNote from "../../admin/ProblemNote.vue";
import { adminApi } from "../../admin/api";
import AppIcon from "../../components/AppIcon.vue";
import LicenceNotice from "../../components/LicenceNotice.vue";
import PasswordField from "../../components/PasswordField.vue";
import AppScreen from "../../components/AppScreen.vue";
import ScreenDock from "../../components/ScreenDock.vue";
import { reasonOf, tableApi, words } from "../api";
import { createCampaign } from "../campaigns";

const hintId = useId();
const MIN_PASSWORD = 10;

const router = useRouter();
const route = useRoute();
const fromAdmin = route.query["from"] === "admin";
const systems = ref<{ id: string; name: string; attribution?: string }[] | null>(null);
const signedIn = ref(false);
const name = ref("");
const system = ref("");
const password = ref("");
const notice = computed(() => systems.value?.find((item) => item.id === system.value)?.attribution);
/** An invite arrives as a link that carries its code. */
const invite = ref(typeof route.query["invite"] === "string" ? route.query["invite"] : "");
const problem = ref("");
const busy = ref(false);
type Field = "invite" | "campaign" | "gm-password";
/** What is wrong with one field, said beside it. */
const wrong = ref<{ field: Field; text: string } | null>(null);
const wrongId = useId();
const form = useTemplateRef<HTMLElement>("form");
const problemOf = (field: Field) => (wrong.value?.field === field ? wrong.value.text : undefined);
watch([name, invite, password], () => (wrong.value = null));

async function refuse(field: Field, text: string) {
  wrong.value = { field, text };
  await nextTick();
  form.value?.querySelector<HTMLElement>(`[name="${field}"]`)?.focus({ preventScroll: true });
}

async function load() {
  problem.value = "";
  try {
    const [list, admin] = await Promise.all([tableApi.systems(), adminApi.state()]);
    signedIn.value = admin.signedIn;
    systems.value = list;
    // A book's own page asks for that book.
    system.value = (list.find((item) => item.id === route.query["system"]) ?? list[0])?.id ?? "";
  } catch (error) {
    problem.value = words(error);
  }
}
onMounted(load);

async function create() {
  problem.value = "";
  // In the order of the fields, so that the first one left empty is the one named.
  if (!signedIn.value && !invite.value.trim()) return refuse("invite", "Enter your invite code.");
  if (!name.value.trim()) return refuse("campaign", "Name the campaign.");
  if (password.value.length < MIN_PASSWORD) return refuse("gm-password", `Use at least ${MIN_PASSWORD} characters.`);
  busy.value = true;
  try {
    const made = await createCampaign({
      name: name.value.trim(),
      systemId: system.value,
      password: password.value,
      ...(signedIn.value ? {} : { invite: invite.value.trim() }),
    });
    // Replaced, so that Back does not return to a form that would start a second campaign.
    await router.replace({ name: fromAdmin && signedIn.value ? "campaign" : "manage", params: { id: made.id } });
  } catch (error) {
    if (reasonOf(error) === "not-allowed") void refuse("invite", "The invite code is wrong or already used.");
    else problem.value = words(error);
    busy.value = false;
  }
}
</script>

<template>
  <AppScreen
    title="Start a campaign"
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
      <ProblemNote v-if="!systems && problem">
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
        <PasswordField
          v-model="password"
          name="gm-password"
          label="GM password"
          autocomplete="new-password"
          hint="10 characters or more. Whoever has it can prepare and run the campaign."
          :problem="problemOf('gm-password')"
        />
        <p class="sub">
          A GM is optional and can join later.
        </p>
        <ProblemNote v-if="problem">
          <p>{{ problem }}</p>
        </ProblemNote>
      </form>
    </div>

    <template
      v-if="systems?.length"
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
.created {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
</style>
