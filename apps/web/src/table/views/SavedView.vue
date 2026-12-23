<script setup lang="ts">
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import { type Asset, MAX_ASSETS, tableApi, words } from "../api";
import { maximaOf } from "../assets";
import { useDraft } from "../build/drafts";
import TableScreen from "../TableScreen.vue";
import { useSession } from "../session";

const store = useSession();
const route = useRoute();
const gm = computed(() => store.view?.me.kind === "gm");
/** The journal note a name is being taken from. */
const from = computed(() => String(route.query["from"] ?? ""));
const source = computed(() => store.view?.notes.find((note) => note.id === from.value));
/** The GM comes from the table unless the journal sent them; a player only from the journal. */
const back = computed(() => (gm.value && !from.value && route.query["back"] !== "journal" ? "/gm" : "/journal"));
/** A player's saved note is read by everyone, so only words the party already reads are copied by themselves. */
const copied = computed(() => gm.value || source.value?.audience === "party");

const found = ref<Asset[]>();
const query = ref("");
const full = ref(false);
const problem = ref("");
let asked = 0;

async function load() {
  const turn = ++asked;
  try {
    const answer = await tableApi.assets(query.value.trim(), true);
    if (turn !== asked) return;
    full.value = answer.length >= MAX_ASSETS;
    found.value = answer;
    problem.value = "";
  } catch (error) {
    if (turn === asked) problem.value = words(error);
  }
}
watch(
  () => [store.online, query.value.trim()] as const,
  ([online]) => {
    if (online) void load();
  },
  { immediate: true },
);

// Kept while the screen is left, per note it was taken from.
const name = useDraft(`saved name ${from.value}`);
const kindDraft = useDraft(`saved kind ${from.value}`);
const kind = computed<Asset["kind"]>({
  get: () => (kindDraft.value === "item" ? "item" : "enemy"),
  set: (value) => (kindDraft.value = value),
});
const note = useDraft(`saved note ${from.value}`);
const done = ref("");
const removed = ref("");
const busy = ref(false);
const failed = ref("");
const unnamed = ref(false);
const unnamedId = useId();
const field = useTemplateRef<HTMLInputElement>("field");

watch(
  () => source.value?.id,
  async (id) => {
    if (!id) return;
    if (copied.value && !note.value) note.value = source.value?.text ?? "";
    await nextTick();
    field.value?.focus();
  },
  { immediate: true },
);

async function save() {
  const value = name.value.trim();
  unnamed.value = !value;
  if (!value) return void field.value?.focus();
  busy.value = true;
  failed.value = "";
  done.value = "";
  removed.value = "";
  const text = note.value.trim();
  try {
    await tableApi.saveAsset({ kind: kind.value, name: value, ...(text ? { note: text } : {}) });
    done.value = `${value} saved.`;
    name.value = "";
    note.value = "";
    await load();
  } catch (error) {
    failed.value = words(error);
  } finally {
    busy.value = false;
  }
}

/** Puts a saved enemy on the table as it was saved, hidden from the players. */
function addToScene(asset: Asset) {
  const [first, ...rest] = Object.entries(asset.pools ?? {}).map(([id, max]) => ({ id, max }));
  const done = `${asset.name} added`;
  store.send(
    {
      type: "npc.add",
      label: asset.name,
      count: 1,
      listed: false,
      ...(first ? { pool: first } : {}),
      ...(rest.length ? { extra: rest } : {}),
    },
    { done, short: done },
  );
}
/** A player removes only what they saved; names saved before authors were kept stay open to all. */
const mayRemove = (asset: Asset) => gm.value || asset.mine === true || asset.by === undefined;

const removing = ref("");
const list = useTemplateRef<HTMLElement>("list");
const gone = useTemplateRef<HTMLElement>("gone");
const trouble = useTemplateRef<HTMLElement>("trouble");

/** The buttons swap places, so the focus is put on the harmless one. */
async function ask(id: string) {
  removing.value = id;
  await nextTick();
  list.value?.querySelector<HTMLElement>("[data-keep]")?.focus();
}

async function keep(id: string) {
  removing.value = "";
  await nextTick();
  list.value?.querySelector<HTMLElement>(`[data-remove="${id}"]`)?.focus();
}

async function remove(asset: Asset) {
  if (!asset.id) return;
  busy.value = true;
  done.value = "";
  removed.value = "";
  try {
    await tableApi.removeAsset(asset.id);
    removed.value = `${asset.name} deleted.`;
    removing.value = "";
    await load();
  } catch (error) {
    problem.value = words(error);
  } finally {
    busy.value = false;
  }
  // The pressed button is gone or far below the message, so the focus brings the message into view.
  await nextTick();
  (problem.value ? trouble.value : gone.value)?.focus();
}
</script>

<template>
  <TableScreen
    panel
    title="Saved names"
    subtitle="Names to use again"
    :anchor-bottom="false"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        :to="back"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">Back</span>
      </RouterLink>
    </template>

    <p
      v-if="!store.online"
      class="table-notice sub"
    >
      Saved names need a connection.
    </p>
    <p
      ref="gone"
      role="status"
      tabindex="-1"
      class="saved-done"
    >
      <template v-if="removed">
        <AppIcon
          name="ok"
          :size="16"
        />{{ removed }}
      </template>
    </p>
    <p
      v-if="problem"
      ref="trouble"
      role="alert"
      tabindex="-1"
    >
      {{ problem }}
    </p>
    <label
      v-if="full || query"
      class="field"
    >
      Find a saved name
      <input
        v-model="query"
        name="saved-find"
        maxlength="120"
        autocomplete="off"
      >
    </label>
    <p
      v-if="full"
      class="sub"
    >
      Only {{ MAX_ASSETS }} are shown. Type part of a name to find another.
    </p>
    <p
      v-if="!found && !problem && store.online"
      class="table-notice sub"
      role="status"
    >
      Loading the saved names.
    </p>
    <p
      v-if="found && !found.length"
      class="table-notice sub"
    >
      {{ query.trim() ? "No saved name matches." : "Nothing saved yet." }}
    </p>
    <ul
      ref="list"
      class="saved-list"
    >
      <li
        v-for="asset in found"
        :key="asset.id"
      >
        <div class="saved-row">
          <span class="saved-name">
            <b>{{ asset.name }}</b>
            <span class="sub">{{ [asset.kind === "enemy" ? "Enemy" : "Item", maximaOf(asset, store.definition)].filter(Boolean).join(". ") }}</span>
            <span
              v-if="asset.by"
              class="sub"
            >Saved by {{ asset.mine ? "you" : asset.by }}</span>
            <span v-if="asset.note">{{ asset.note }}</span>
          </span>
          <button
            v-if="gm && asset.kind === 'enemy'"
            type="button"
            class="btn line"
            :disabled="!store.online"
            @click="addToScene(asset)"
          >
            Add to the scene<span class="sr">{{ `: ${asset.name}` }}</span>
          </button>
          <button
            v-if="removing !== asset.id && mayRemove(asset)"
            type="button"
            class="link"
            :disabled="!store.online"
            :data-remove="asset.id"
            @click="ask(asset.id!)"
          >
            Delete<span class="sr">{{ ` ${asset.name}` }}</span>
          </button>
        </div>
        <div
          v-if="removing === asset.id"
          class="saved-confirm"
          role="group"
          :aria-label="`Delete ${asset.name}?`"
        >
          <p>
            Delete {{ asset.name }}{{ asset.by && !asset.mine ? `, saved by ${asset.by},` : "" }} from the saved names for
            everyone? This cannot be undone. What is already on the table stays.
          </p>
          <button
            type="button"
            class="btn destructive"
            :disabled="!store.online || busy"
            @click="remove(asset)"
          >
            Delete
          </button>
          <button
            type="button"
            class="btn line"
            data-keep
            @click="keep(asset.id!)"
          >
            Keep it
          </button>
        </div>
      </li>
    </ul>

    <h2 class="saved-head">
      Add a name
    </h2>
    <blockquote
      v-if="source"
      class="saved-source"
    >
      <p class="sub">
        From {{ source.mine ? "your" : "a shared" }} note{{ copied || !source.mine ? "" : ", not copied because the party does not read it" }}
      </p>
      <p>{{ source.text }}</p>
    </blockquote>
    <form
      class="form saved-new"
      novalidate
      @submit.prevent="save"
    >
      <label class="field">
        Name
        <input
          ref="field"
          v-model="name"
          name="saved-name"
          maxlength="120"
          autocomplete="off"
          :aria-invalid="unnamed ? true : undefined"
          :aria-describedby="unnamed ? unnamedId : undefined"
          @input="unnamed = false"
        >
      </label>
      <p
        v-if="unnamed"
        :id="unnamedId"
        class="field-problem"
        role="alert"
      >
        Give it a name.
      </p>
      <label class="field">
        Kind
        <select
          v-model="kind"
          name="saved-kind"
        >
          <option value="enemy">Enemy</option>
          <option value="item">Item</option>
        </select>
      </label>
      <label class="field">
        Note
        <textarea
          v-model="note"
          name="saved-note"
          rows="3"
          maxlength="2000"
        />
      </label>
      <p class="sub">
        {{ gm ? "Players do not see what the GM saves." : "Everyone at the table sees the name and its note." }}
      </p>
      <p role="alert">
        {{ failed }}
      </p>
      <p
        role="status"
        class="saved-done"
      >
        <template v-if="done">
          <AppIcon
            name="ok"
            :size="16"
          />{{ done }}
        </template>
      </p>
      <button
        type="submit"
        class="btn primary"
        :disabled="!store.online || busy"
      >
        Save the name
      </button>
    </form>
  </TableScreen>
</template>

<style>
.saved-done {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.saved-done:empty,
.saved-new [role="alert"]:empty {
  position: absolute;
}
.saved-list > li {
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
  overflow-wrap: anywhere;
}
.saved-row,
.saved-confirm {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.saved-name {
  display: flex;
  flex: 1 1 10rem;
  flex-direction: column;
  min-width: 0;
}
.saved-confirm {
  margin-top: var(--space-2);
  padding: var(--space-3);
  background: var(--paper-raised);
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-sheet);
}
.saved-confirm p {
  flex: 1 1 100%;
}
.saved-head {
  padding-block: var(--space-4) var(--space-2);
}
.saved-source {
  margin: 0 0 var(--space-3);
  padding-left: var(--space-3);
  border-left: 4px solid var(--rule-strong);
  overflow-wrap: anywhere;
}
.saved-new {
  padding-bottom: var(--space-4);
}
</style>
