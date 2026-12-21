<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import CopyButton from "../../components/CopyButton.vue";
import { loopback, reachAdvice } from "../../table/reach";
import AdminScreen from "../AdminScreen.vue";
import ProblemNote from "../ProblemNote.vue";
import { adminApi, type Invite } from "../api";
import { useExplain } from "../explain";
import { focusOn } from "../focus";

const explain = useExplain();
const invite = ref("");
const problem = ref("");
const busy = ref(false);
/** The codes that still work; undefined until they are read. */
const unused = ref<Invite[]>();
/** The code about to be revoked. */
const revoking = ref<string | null>(null);
const notice = ref("");

const INVITE_DAYS = 7;
const when = (date: Date) => date.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
/** A code is not kept, so the day and time it was made is what tells one from another. */
const rows = computed(() =>
  (unused.value ?? []).map(({ id, expiresAt }) => {
    const until = new Date(expiresAt);
    return { id, made: when(new Date(until.getTime() - INVITE_DAYS * 86_400_000)), until: when(until) };
  }),
);

async function load() {
  try {
    unused.value = await adminApi.invites();
  } catch (error) {
    problem.value = explain(error);
  }
}
onMounted(load);

async function ask(id: string | null) {
  const was = revoking.value;
  revoking.value = id;
  await focusOn(id ? "[data-keep-invite]" : `[data-revoke="${was}"]`);
}

async function revoke(id: string) {
  busy.value = true;
  problem.value = notice.value = "";
  try {
    await adminApi.revokeInvite(id);
    notice.value = "The code is revoked and no longer works.";
    revoking.value = null;
  } catch (error) {
    problem.value = explain(error);
  }
  await load();
  busy.value = false;
  await focusOn(problem.value ? ".problem" : ".notice");
}

const origin = location.origin;
const unreachable = loopback();
// Only secure pages have a clipboard.
const clipboard = Boolean(navigator.clipboard);

/** Fills the code in on the screen that starts a campaign. */
const link = computed(() => `${origin}/campaigns/new?invite=${invite.value}`);

const steps = () => [
  "Open the link on your phone. The invite code is filled in.",
  "Give the campaign a name and a GM password.",
  "Invite your players with the link on the campaign page.",
];
const message = () =>
  [
    "Your invite to start a campaign in Hireling:",
    link.value,
    "",
    ...steps().map((step, at) => `${at + 1}. ${step}`),
  ].join("\n");

async function make() {
  busy.value = true;
  problem.value = "";
  try {
    invite.value = (await adminApi.createInvite()).invite;
    notice.value = "";
    await load();
  } catch (error) {
    problem.value = explain(error);
  } finally {
    busy.value = false;
  }
  await focusOn(problem.value ? ".problem" : "[data-invite]");
}
</script>

<template>
  <AdminScreen
    title="Invite code"
    sign-out
  >
    <p>
      With an invite code, someone starts their own campaign without the admin password. To join a campaign that
      exists, people need its room code instead.
    </p>
    <ProblemNote v-if="problem">
      <p>{{ problem }}</p>
    </ProblemNote>
    <template v-if="invite">
      <p
        class="code"
        tabindex="-1"
        data-invite
      >
        {{ invite }}
      </p>
      <p
        v-if="!unreachable"
        class="invite-link"
      >
        {{ link }}
      </p>
      <p>Works once, for 7 days. It is shown only here.</p>
      <p
        v-if="unreachable"
        class="warning"
      >
        <AppIcon
          name="warn"
          :size="18"
        />{{ reachAdvice() }}
      </p>
      <h2 v-if="!unreachable">
        Send this with it
      </h2>
      <ol
        v-if="!unreachable"
        class="howto send"
      >
        <li
          v-for="step in steps()"
          :key="step"
        >
          {{ step }}
        </li>
      </ol>
      <CopyButton
        v-if="clipboard && unreachable"
        :text="invite"
        label="Copy the code"
      />
      <CopyButton
        v-else-if="clipboard"
        :text="message()"
        label="Copy link and steps"
        primary
      />
      <p
        v-else
        class="hint"
      >
        {{ unreachable ? "Select the code to copy it." : "Select the link and the steps to copy them." }}
      </p>
      <RouterLink
        class="btn line"
        :to="{ name: 'admin' }"
      >
        Done
      </RouterLink>
    </template>
    <button
      v-else
      type="button"
      class="btn primary"
      :disabled="busy"
      @click="make"
    >
      Create invite code
    </button>

    <section
      v-if="unused"
      class="unused"
    >
      <h2>Codes not used yet</h2>
      <p
        class="notice"
        role="status"
        tabindex="-1"
      >
        <template v-if="notice">
          <AppIcon name="ok" /> {{ notice }}
        </template>
      </p>
      <p v-if="!rows.length">
        None.
      </p>
      <template v-else>
        <p class="sub">
          A code cannot be shown again. Revoke one that went to the wrong person, or that you no longer have.
        </p>
        <ul>
          <li
            v-for="row in rows"
            :key="row.id"
          >
            <span>Made {{ row.made }}, works until {{ row.until }}</span>
            <div
              v-if="revoking === row.id"
              class="actions"
            >
              <button
                type="button"
                class="btn destructive"
                :disabled="busy"
                @click="revoke(row.id)"
              >
                Revoke this code
              </button>
              <button
                type="button"
                class="btn line"
                data-keep-invite
                @click="ask(null)"
              >
                Keep it
              </button>
            </div>
            <button
              v-else
              type="button"
              class="link harm"
              :data-revoke="row.id"
              @click="ask(row.id)"
            >
              <AppIcon name="no" />Revoke<span class="sr">{{ ` the code made ${row.made}` }}</span>
            </button>
          </li>
        </ul>
      </template>
    </section>
  </AdminScreen>
</template>

<style>
.unused li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
.notice:empty {
  position: absolute;
}
.code {
  padding: var(--space-3);
  text-align: center;
  font: 700 2rem/1.2 var(--font-serif);
  letter-spacing: 0.08em;
  background: var(--paper-sunken);
  border: 1px dashed var(--rule-strong);
  border-radius: var(--radius-control);
  overflow-wrap: anywhere;
  user-select: all;
}
/* Enlarged text: smaller, so that the code stays in one piece. */
@media (max-width: 19em) {
  .code {
    padding-inline: var(--space-1);
    font-size: 1.25rem;
    letter-spacing: 0;
  }
}
.warning {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  font-weight: 700;
}
.howto {
  margin: 0;
  padding-left: 1.4rem;
  overflow-wrap: anywhere;
}
.howto li {
  margin-bottom: var(--space-2);
}
.howto.send,
.invite-link {
  user-select: all;
}
.invite-link {
  overflow-wrap: anywhere;
}
</style>
