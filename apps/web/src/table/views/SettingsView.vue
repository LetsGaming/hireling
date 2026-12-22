<script setup lang="ts">
import { computed, ref, useId } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import SourceLink from "../../components/SourceLink.vue";
import TableScreen from "../TableScreen.vue";
import { reasonOf, tableApi, words } from "../api";
import { canKeepAwake, device } from "../device";
import { TOUCH_ONLY, useMedia } from "../media";
import { useSession } from "../session";

const PIN_LENGTH = 6;
const store = useSession();

const gm = computed(() => store.view?.me.kind === "gm");
const mine = computed(() => store.view?.characters.find((c) => c.mine));
const hasPin = computed(() => store.lobby?.characters.find((c) => c.mine)?.pin ?? false);
const introShown = computed(() => mine.value?.sharing?.["intro"] !== "owner");
const secure = window.isSecureContext;
const touch = useMedia(TOUCH_ONLY);
const someOnly = computed(() => Array.isArray(mine.value?.sharing?.["intro"]));

const current = ref("");
const pin = ref("");
const again = ref("");
const message = ref("");
/** What is wrong, and the field it is wrong in. */
const problem = ref<{ at: "current" | "pin" | "again"; text: string }>();
const wrongId = useId();
const hints = { awake: useId(), intro: useId(), keys: useId() };
const wrong = (at: "current" | "pin" | "again") => ({
  "aria-invalid": problem.value?.at === at ? true : undefined,
  "aria-describedby": problem.value?.at === at ? wrongId : undefined,
});
const shown = ref(false);
const busy = ref(false);

function showIntro(on: boolean) {
  store.send(
    { type: "share.set", section: "intro", audience: on ? "party" : "owner" },
    { done: on ? "Introduction shown" : "Introduction hidden", short: "Introduction" },
  );
}

async function setPin() {
  message.value = "";
  problem.value =
    pin.value.length < PIN_LENGTH
      ? { at: "pin", text: `Use at least ${PIN_LENGTH} characters.` }
      : pin.value === again.value
        ? undefined
        : { at: "again", text: "The two PINs do not match." };
  if (problem.value) return;
  busy.value = true;
  try {
    await tableApi.setPin(pin.value, current.value);
    current.value = pin.value = again.value = "";
    message.value = "PIN set.";
    store.reload();
  } catch (error) {
    problem.value = {
      at: hasPin.value ? "current" : "pin",
      text:
        reasonOf(error) === "not-allowed"
          ? "Only the phone that first took this character can set its PIN. The GM or the admin can reset that."
          : words(error),
    };
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <TableScreen
    panel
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
      <span><b>Keep the screen on</b><br><span
        :id="hints.awake"
        class="sub"
        aria-hidden="true"
      >So reminders are seen.</span></span>
      <input
        v-model="device.keepAwake"
        :aria-describedby="hints.awake"
        type="checkbox"
        class="tick"
      >
    </label>
    <label
      v-if="mine"
      class="setting"
    >
      <span><b>Show my introduction</b><br><span
        :id="hints.intro"
        class="sub"
        aria-hidden="true"
      >{{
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
        :aria-describedby="hints.intro"
        @change="showIntro(($event.target as HTMLInputElement).checked)"
      >
    </label>
    <p
      v-if="!secure"
      class="sub"
    >
      This page is open over plain HTTP, so it cannot work offline or be installed. Open it over HTTPS for that.
    </p>
    <label
      v-if="gm && !touch"
      class="setting"
    >
      <span><b>Keyboard shortcuts</b><br><span
        :id="hints.keys"
        class="sub"
        aria-hidden="true"
      >Single keys on the table and in the book review.</span></span>
      <input
        v-model="device.keys"
        :aria-describedby="hints.keys"
        type="checkbox"
        class="tick"
      >
    </label>
    <label class="field gap">
      Colours
      <select v-model="device.theme">
        <option value="system">Follow this phone</option>
        <option value="dark">Tavern night</option>
        <option value="light">Tavern day</option>
      </select>
    </label>

    <!-- The GM seat has no PIN: the campaign's GM password guards it. -->
    <section
      v-if="!gm"
      class="section"
      aria-labelledby="pin-title"
    >
      <h2 id="pin-title">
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
            name="pin-current"
            :type="shown ? 'text' : 'password'"
            maxlength="20"
            autocomplete="current-password"
            v-bind="wrong('current')"
          >
        </label>
        <p
          v-if="problem?.at === 'current'"
          :id="wrongId"
          class="field-problem"
          role="alert"
        >
          {{ problem.text }}
        </p>
        <label class="field">
          New PIN, {{ PIN_LENGTH }} characters or more
          <input
            v-model="pin"
            name="pin-new"
            :type="shown ? 'text' : 'password'"
            maxlength="20"
            autocomplete="new-password"
            v-bind="wrong('pin')"
          >
        </label>
        <p
          v-if="problem?.at === 'pin'"
          :id="wrongId"
          class="field-problem"
          role="alert"
        >
          {{ problem.text }}
        </p>
        <label class="field">
          New PIN again
          <input
            v-model="again"
            name="pin-again"
            :type="shown ? 'text' : 'password'"
            maxlength="20"
            autocomplete="new-password"
            v-bind="wrong('again')"
          >
        </label>
        <p
          v-if="problem?.at === 'again'"
          :id="wrongId"
          class="field-problem"
          role="alert"
        >
          {{ problem.text }}
        </p>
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
          v-if="!store.online"
          class="sub"
        >
          Changing the PIN needs a connection.
        </p>
        <p role="status">
          {{ message }}
        </p>
        <p class="sub">
          {{ hasPin ? "A PIN is set." : "No PIN set." }} The admin can reset a forgotten one.
        </p>
      </form>
    </section>

    <section
      class="section leave"
      aria-labelledby="leave-title"
    >
      <h2 id="leave-title">
        Your seat
      </h2>
      <RouterLink
        class="btn destructive"
        to="/leave"
      >
        Leave
      </RouterLink>
    </section>
    <SourceLink />
  </TableScreen>
</template>

<style>
.gap {
  margin-top: var(--space-4);
}
.leave {
  margin-block: var(--space-8) var(--space-4);
}
</style>
