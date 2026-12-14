<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import TableScreen from "../TableScreen.vue";
import { words } from "../api";
import { type Audience, forgetLookedUp, lead, newRuleId, rulePath, rulesApi, type RuleView } from "../rules";
import { useSession } from "../session";

const store = useSession();
const route = useRoute();
const router = useRouter();

/** Empty when a new entry is being added. */
const id = String(route.params["id"] ?? "");
const entry = ref<RuleView | null>(null);
const title = ref(String(route.query["title"] ?? ""));
const text = ref("");
// The server does not say who may read an entry, so an edit must not assume it.
const audience = ref<Audience | "">(id ? "" : "player");
const problem = ref("");
const busy = ref(false);
const removing = ref(false);
const offline = computed(() => store.status === "offline");
const player = computed(() => store.view?.me.kind === "player");

async function load() {
  if (!id || entry.value || offline.value) return;
  try {
    const found = await rulesApi.entry(id);
    entry.value = found;
    title.value = found.title;
    text.value = found.text || found.summary;
    if (found.audience) audience.value = found.audience;
  } catch (error) {
    problem.value = words(error);
  }
}
watch(offline, load, { immediate: true });

function leave(to: string) {
  if (router.options.history.state["back"] === to) router.back();
  else void router.replace(to);
}

async function run(work: () => Promise<unknown>) {
  busy.value = true;
  problem.value = "";
  try {
    await work();
  } catch (error) {
    problem.value = words(error);
  } finally {
    busy.value = false;
  }
}

function save() {
  const name = title.value.trim();
  const written = text.value.trim();
  const who = audience.value;
  if (!name || !written || !who) {
    problem.value = !name ? "Give the rule a name." : !written ? "Write the text." : "Say who can read it.";
    return;
  }
  const before = entry.value;
  const same = before && written === (before.text || before.summary).trim();
  const target = id || newRuleId(name);
  void run(async () => {
    await rulesApi.write(target, {
      title: name,
      summary: same ? before.summary : lead(written),
      ...(same && before.text === undefined ? {} : { text: written }),
      audience: who,
    });
    leave(rulePath(target));
  });
}

/** Restoring drops the whole override, so a rule that was off is turned off again. */
const useBookText = () =>
  run(async () => {
    await rulesApi.restore(id);
    if (entry.value?.off) await rulesApi.setOff(id, true);
    leave(rulePath(id));
  });

const remove = () =>
  run(async () => {
    await rulesApi.restore(id);
    const view = store.view;
    if (view) forgetLookedUp(`${view.me.seat}:${view.session.number}`, id);
    await router.replace("/rules");
  });
</script>

<template>
  <TableScreen
    :title="id ? `Edit ${entry?.title ?? 'a rule'}` : 'Add a rule'"
    subtitle="For this campaign only"
    :anchor-bottom="false"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        :to="id ? rulePath(id) : '/rules'"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">Back</span>
      </RouterLink>
    </template>

    <p
      v-if="player"
      class="table-notice"
    >
      Only the GM changes the rules.
    </p>
    <form
      v-else
      id="rule-form"
      class="form rule-form"
      novalidate
      @submit.prevent="save"
    >
      <p
        v-if="offline"
        class="sub"
      >
        Changing rules needs a connection.
      </p>
      <label class="field">
        Name
        <input
          v-model="title"
          name="title"
          maxlength="120"
        >
      </label>
      <label class="field">
        Text at our table
        <textarea
          v-model="text"
          name="text"
          rows="8"
          maxlength="20000"
        />
      </label>
      <fieldset class="readers">
        <legend>Who can read it?</legend>
        <label class="check">
          <input
            v-model="audience"
            type="radio"
            name="audience"
            value="player"
          >Everyone
        </label>
        <label class="check">
          <input
            v-model="audience"
            type="radio"
            name="audience"
            value="gm"
          >GM only
        </label>
      </fieldset>
      <template v-if="entry?.changed && !entry.added">
        <p class="sub">
          The book text stays. You can go back to it at any time.
        </p>
        <button
          type="button"
          class="btn line"
          :disabled="busy || offline"
          @click="useBookText"
        >
          <AppIcon name="undo" />Use the book text again
        </button>
      </template>
      <template v-if="entry?.added">
        <div
          v-if="removing"
          class="confirm-remove"
          role="group"
          aria-label="Remove this rule?"
        >
          <p>Remove this rule? It cannot be brought back.</p>
          <button
            type="button"
            class="btn destructive"
            :disabled="busy || offline"
            @click="remove"
          >
            Remove
          </button>
          <button
            type="button"
            class="btn line"
            @click="removing = false"
          >
            Keep it
          </button>
        </div>
        <button
          v-else
          type="button"
          class="btn destructive"
          @click="removing = true"
        >
          Remove this rule
        </button>
      </template>
      <p role="alert">
        {{ problem }}
      </p>
    </form>

    <template
      v-if="!player"
      #action
    >
      <button
        type="submit"
        form="rule-form"
        class="btn primary"
        :disabled="busy || offline || Boolean(id && !entry)"
      >
        {{ id ? "Save" : "Add the rule" }}
      </button>
    </template>
  </TableScreen>
</template>

<style>
.rule-form {
  padding-top: var(--space-3);
}
.readers {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
  margin: 0;
  padding: 0;
  border: 0;
}
.readers legend {
  font-weight: 500;
}
.readers input {
  flex: none;
  width: 3rem;
  height: 3rem;
  margin: 0;
}
.confirm-remove {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.confirm-remove p {
  flex: 1 1 100%;
}
</style>
