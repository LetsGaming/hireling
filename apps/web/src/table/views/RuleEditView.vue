<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";
import { onBeforeRouteLeave, RouterLink, useRoute, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import TableScreen from "../TableScreen.vue";
import { words } from "../api";
import { useGmPeek } from "../gmPeek";
import { focusNextScreen } from "../focus";
import { type Audience, forgetLookedUp, lead, newRuleId, rulePath, rulesApi, search, type RuleView } from "../rules";
import { useRuleRights } from "../ruleRights";
import { useSession } from "../session";

const store = useSession();
const peek = useGmPeek();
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
const invalid = ref<"name" | "text" | "readers">();
const busy = ref(false);
const confirming = ref<"restore" | "remove">();
const offline = computed(() => !peek.value && store.status === "offline");
const may = useRuleRights();
const readOnly = computed(() => !may.value);

/** What the form held before anybody touched it. */
const untouched = ref({ title: title.value, text: "", audience: audience.value });
const dirty = computed(
  () =>
    !readOnly.value &&
    (title.value !== untouched.value.title ||
      text.value !== untouched.value.text ||
      audience.value !== untouched.value.audience),
);
watch([title, text, audience], () => (invalid.value = undefined));

async function load() {
  if (!id || entry.value || offline.value) return;
  try {
    const found = await rulesApi.entry(id);
    entry.value = found;
    title.value = found.title;
    text.value = found.text || found.summary;
    if (found.audience) audience.value = found.audience;
    untouched.value = { title: title.value, text: text.value, audience: audience.value };
  } catch (error) {
    problem.value = words(error);
  }
}
watch(offline, load, { immediate: true });

/** Set when a change is stored, so that leaving no longer asks. */
let done = false;
function leave(to: string) {
  done = true;
  if (router.options.history.state["back"] === to) router.back();
  else void router.replace(to);
}

const form = useTemplateRef<HTMLElement>("form");
const focusOn = (selector: string) => nextTick(() => form.value?.querySelector<HTMLElement>(selector)?.focus());

/** Where the person was going when asked about their unsaved words. */
const heading = ref("");
const keepEditing = useTemplateRef<HTMLButtonElement>("keepEditing");
onBeforeRouteLeave((to) => {
  if (done || !dirty.value) return true;
  heading.value = to.fullPath;
  void nextTick(() => keepEditing.value?.focus());
  return false;
});
function discard() {
  focusNextScreen(router);
  leave(heading.value);
}
function keep() {
  heading.value = "";
  search.wanted = false;
  void nextTick(() => document.querySelector<HTMLElement>(".screen-head .iconlink")?.focus());
}

function ask(what: "restore" | "remove") {
  confirming.value = what;
  void focusOn(".confirm-step .line");
}
function cancel() {
  const what = confirming.value;
  confirming.value = undefined;
  void focusOn(`[data-ask="${what}"]`);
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
  invalid.value = !name ? "name" : !written ? "text" : !who ? "readers" : undefined;
  if (!name || !written || !who) {
    void focusOn(`[data-field="${invalid.value}"] :is(input, textarea)`);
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
    done = true;
    focusNextScreen(router);
    const view = store.view;
    if (view) forgetLookedUp(`${view.me.seat}:${view.session.number}`, id);
    await router.replace("/rules");
  });
</script>

<template>
  <TableScreen
    panel
    :title="id ? `Edit ${entry?.title ?? 'a rule'}` : 'Add a rule'"
    subtitle="For this campaign only"
    :anchor-bottom="false"
    :long-title="Boolean(id) && (entry?.title.length ?? 0) > 20"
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
      v-if="readOnly"
      class="table-notice"
    >
      {{ store.view?.hasGm === false ? "Only the admin changes the rules here. Sign in under Admin on this phone." : "Only the GM changes the rules." }}
    </p>
    <form
      v-else
      id="rule-form"
      ref="form"
      class="form entry-form"
      novalidate
      @submit.prevent="save"
    >
      <p
        v-if="offline"
        class="sub"
      >
        Changing rules needs a connection.
      </p>
      <div
        class="entry-field"
        data-field="name"
      >
        <label class="field">
          Name
          <input
            v-model="title"
            name="title"
            maxlength="120"
            :aria-invalid="invalid === 'name'"
            :aria-describedby="invalid === 'name' ? 'name-problem' : undefined"
          >
        </label>
        <p
          v-if="invalid === 'name'"
          id="name-problem"
          class="field-problem"
          role="alert"
        >
          <AppIcon
            name="warn"
            :size="16"
          />Give the rule a name.
        </p>
      </div>
      <div
        class="entry-field"
        data-field="text"
      >
        <label class="field">
          Text at our table
          <textarea
            v-model="text"
            name="text"
            :rows="Math.min(30, Math.max(8, Math.ceil(text.length / 45)))"
            maxlength="20000"
            :aria-invalid="invalid === 'text'"
            :aria-describedby="invalid === 'text' ? 'text-problem' : undefined"
          />
        </label>
        <p
          v-if="invalid === 'text'"
          id="text-problem"
          class="field-problem"
          role="alert"
        >
          <AppIcon
            name="warn"
            :size="16"
          />Write the text.
        </p>
      </div>
      <fieldset
        class="audience"
        data-field="readers"
        :aria-describedby="invalid === 'readers' ? 'readers-problem' : undefined"
      >
        <legend>Who can read it?</legend>
        <div class="segmented">
          <label>
            <input
              v-model="audience"
              type="radio"
              name="audience"
              value="player"
            >
            <span>Everyone</span>
          </label>
          <label v-if="peek || store.view?.hasGm !== false">
            <input
              v-model="audience"
              type="radio"
              name="audience"
              value="gm"
            >
            <span>GM only</span>
          </label>
        </div>
        <p
          v-if="invalid === 'readers'"
          id="readers-problem"
          class="field-problem"
          role="alert"
        >
          <AppIcon
            name="warn"
            :size="16"
          />Say who can read it.
        </p>
      </fieldset>
      <template v-if="entry?.changed && !entry.added">
        <p class="sub">
          {{ entry.source ? `The text of ${entry.source.name}` : "The book text" }} stays. You can go back to it at any time.
        </p>
        <div
          v-if="confirming === 'restore'"
          class="confirm-step"
          role="group"
          aria-label="Use the book text again?"
        >
          <p>Use {{ entry.source ? `the text of ${entry.source.name}` : "the book text" }} again? Your table's text is deleted. This cannot be undone.</p>
          <button
            type="button"
            class="btn destructive"
            :disabled="busy || offline"
            @click="useBookText"
          >
            Use the book text
          </button>
          <button
            type="button"
            class="btn line"
            @click="cancel"
          >
            Keep ours
          </button>
        </div>
        <button
          v-else
          type="button"
          class="btn line"
          data-ask="restore"
          :disabled="busy || offline"
          @click="ask('restore')"
        >
          <AppIcon name="undo" />Use the book text again
        </button>
      </template>
      <template v-if="entry?.added">
        <div
          v-if="confirming === 'remove'"
          class="confirm-step"
          role="group"
          aria-label="Delete this rule?"
        >
          <p>Delete this rule? This cannot be undone.</p>
          <button
            type="button"
            class="btn destructive"
            :disabled="busy || offline"
            @click="remove"
          >
            Delete
          </button>
          <button
            type="button"
            class="btn line"
            @click="cancel"
          >
            Keep it
          </button>
        </div>
        <button
          v-else
          type="button"
          class="btn destructive"
          data-ask="remove"
          @click="ask('remove')"
        >
          Delete this rule
        </button>
      </template>
      <p role="alert">
        {{ problem }}
      </p>
    </form>

    <template
      v-if="!readOnly"
      #action
    >
      <div
        v-if="heading"
        class="confirm-step"
        role="group"
        aria-label="Discard changes?"
      >
        <p>Discard changes?</p>
        <button
          type="button"
          class="btn destructive"
          @click="discard"
        >
          Discard
        </button>
        <button
          ref="keepEditing"
          type="button"
          class="btn primary"
          @click="keep"
        >
          Keep editing
        </button>
      </div>
      <button
        v-else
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
.entry-form {
  overflow-wrap: anywhere;
  padding-top: var(--space-3);
}
.entry-field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.field-problem {
  display: flex;
  align-items: center;
  gap: 6px;
}
.confirm-step {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.confirm-step p {
  flex: 1 1 100%;
}
.confirm-step .btn {
  flex: 1 1 8rem;
}
</style>
