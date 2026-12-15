<script setup lang="ts">
import { computed, ref } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import SourceLink from "../../components/SourceLink.vue";
import TableScreen from "../TableScreen.vue";
import { reasonOf, tableApi, words } from "../api";
import { canKeepAwake, device } from "../device";
import { useSession } from "../session";

const PIN_LENGTH = 6;
const store = useSession();

const gm = computed(() => store.view?.me.kind === "gm");
const mine = computed(() => store.view?.characters.find((c) => c.mine));
const hasPin = computed(() =>
  gm.value ? (store.lobby?.gmPin ?? false) : (store.lobby?.characters.find((c) => c.mine)?.pin ?? false),
);
const introShown = computed(() => mine.value?.sharing?.["intro"] !== "owner");
const secure = window.isSecureContext;
const someOnly = computed(() => Array.isArray(mine.value?.sharing?.["intro"]));

const current = ref("");
const pin = ref("");
const again = ref("");
const message = ref("");
const failed = ref(false);
const shown = ref(false);
const busy = ref(false);

function showIntro(on: boolean) {
  store.send(
    { type: "share.set", section: "intro", audience: on ? "party" : "owner" },
    { done: on ? "Introduction shown" : "Introduction hidden", short: "Introduction" },
  );
}

async function setPin() {
  message.value =
    pin.value.length < PIN_LENGTH
      ? `Use at least ${PIN_LENGTH} characters.`
      : pin.value === again.value
        ? ""
        : "The two PINs do not match.";
  failed.value = Boolean(message.value);
  if (message.value) return;
  busy.value = true;
  try {
    await tableApi.setPin(pin.value, current.value);
    current.value = pin.value = again.value = "";
    message.value = "PIN set.";
    failed.value = false;
    store.reload();
  } catch (error) {
    failed.value = true;
    message.value =
      reasonOf(error) === "not-allowed"
        ? "Only the phone that first took this character can set its PIN. The GM or the admin can reset that."
        : words(error);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <TableScreen
    title="Settings"
    :subtitle="mine ? `This phone, ${mine.name}` : 'This phone'"
    :anchor-bottom="false"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        :to="gm ? '/gm' : '/play'"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">{{ gm ? "Back to the table" : "Back to sheet" }}</span>
      </RouterLink>
    </template>

    <label
      v-if="canKeepAwake()"
      class="setting"
    >
      <span><b>Keep the screen on</b><br><span class="sub">So reminders are seen.</span></span>
      <input
        v-model="device.keepAwake"
        type="checkbox"
        class="tick"
      >
    </label>
    <label
      v-if="mine"
      class="setting"
    >
      <span><b>Show my introduction</b><br><span class="sub">{{
        !store.online
          ? "Changing this needs a connection."
          : someOnly
            ? "Only chosen players see it now. Ticking this box off and on shares it with everyone."
            : "Others see it on your character card."
      }}</span></span>
      <input
        type="checkbox"
        class="tick"
        :checked="introShown"
        :disabled="!store.online"
        @change="showIntro(($event.target as HTMLInputElement).checked)"
      >
    </label>
    <p
      v-if="!secure"
      class="sub"
    >
      This page is open over plain HTTP, so it cannot work offline or be installed. Open it over HTTPS for that.
    </p>
    <label class="field gap">
      Colours
      <select v-model="device.theme">
        <option value="system">Follow this phone</option>
        <option value="dark">Tavern night</option>
        <option value="light">Tavern day</option>
      </select>
    </label>

    <h2 class="gap">
      PIN
    </h2>
    <form
      class="form"
      novalidate
      @submit.prevent="setPin"
    >
      <label
        v-if="hasPin"
        class="field"
      >
        Current PIN
        <input
          v-model="current"
          :type="shown ? 'text' : 'password'"
          maxlength="20"
          autocomplete="current-password"
        >
      </label>
      <label class="field">
        New PIN, {{ PIN_LENGTH }} characters or more
        <input
          v-model="pin"
          :type="shown ? 'text' : 'password'"
          maxlength="20"
          autocomplete="new-password"
        >
      </label>
      <label class="field">
        New PIN again
        <input
          v-model="again"
          :type="shown ? 'text' : 'password'"
          maxlength="20"
          autocomplete="new-password"
        >
      </label>
      <label class="check">
        <input
          v-model="shown"
          type="checkbox"
          class="tick"
        >Show PIN
      </label>
      <button
        type="submit"
        class="btn line"
        :disabled="busy || !store.online"
      >
        {{ hasPin ? "Change PIN" : "Set PIN" }}
      </button>
      <p
        v-if="failed"
        class="field-problem"
        role="alert"
      >
        {{ message }}
      </p>
      <p
        v-else
        role="status"
      >
        {{ message }}
      </p>
      <p class="sub">
        {{ hasPin ? "A PIN is set." : "No PIN set." }} The admin can reset a forgotten one.
      </p>
    </form>

    <RouterLink
      class="btn destructive leave"
      to="/leave"
    >
      Leave
    </RouterLink>
    <SourceLink />
  </TableScreen>
</template>

<style>
.setting {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
  min-height: 4rem;
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
  overflow-wrap: anywhere;
}
.setting > span {
  min-width: 0;
}
.gap {
  margin-top: var(--space-4);
}
.leave {
  margin-block: var(--space-8) var(--space-4);
}
</style>
