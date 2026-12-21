<script setup lang="ts">
import { type CharacterDraft, derivedValues, type PublicDefinition } from "@hireling/shared";
import { computed, onMounted, provide, ref, shallowRef, useId, useTemplateRef, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { adminApi, ApiError, request } from "../../admin/api";
import { NOT_MANAGING, useExplain } from "../../admin/explain";
import { focusOn } from "../../admin/focus";
import ProblemNote from "../../admin/ProblemNote.vue";
import UnlockLink from "../../campaign/UnlockLink.vue";
import AppIcon from "../../components/AppIcon.vue";
import AppScreen from "../../components/AppScreen.vue";
import ScreenDock from "../../components/ScreenDock.vue";
import { added, draftBase, draftKey, type DraftStore, draftStore, leaveAt, stepLeft, withoutRules } from "../add/draft";
import { reasonOf, tableApi, words } from "../api";
import BackgroundStep from "../build/BackgroundStep.vue";
import CardStep from "../build/CardStep.vue";
import DerivedRows from "../build/DerivedRows.vue";
import { STEP_COMMITS } from "../build/drafts";
import EntriesStep from "../build/EntriesStep.vue";
import PoolsStep from "../build/PoolsStep.vue";
import ValuesStep from "../build/ValuesStep.vue";
import { SHEET_WRITER } from "../build/writer";
import { device } from "../device";
import { focusNextScreen } from "../focus";
import { follow } from "../kept";
import PinField from "../PinField.vue";
import PlayerName from "../PlayerName.vue";
import { resetSession } from "../session";
import { skillsOf } from "../sheet";
import { switchWarning } from "../switching";

/** Copying a paper sheet: the steps of a character that nobody else sees until it is done. */
const { campaign = undefined, admin = false } = defineProps<{
  /** Set when added from a campaign page, for a player to pick later. */
  campaign?: string;
  admin?: boolean;
}>();

const route = useRoute();
const router = useRouter();
const explain = useExplain();
const base = draftBase(campaign);

const store = shallowRef<DraftStore>();
const definition = ref<PublicDefinition | null>(null);
/** The names already in the campaign. */
const names = ref<string[]>([]);
const campaignId = ref("");
const loading = ref(true);
const problem = ref("");
const busy = ref(false);

provide(SHEET_WRITER, {
  get definition() {
    return definition.value;
  },
  online: true,
  get key() {
    return draftKey(campaignId.value);
  },
  send(command) {
    if (definition.value) store.value?.send(command, definition.value);
    return true;
  },
  sendAll(commands) {
    for (const command of commands) this.send(command, { done: "", short: "" });
  },
  abilityRule: () => undefined,
  portrait: async (_character, file) => store.value?.portrait(file),
  removePortrait: async () => store.value?.removePortrait(),
});

const draft = computed(() => store.value?.state.draft);
const name = computed(() => draft.value?.name ?? "");
const character = computed(() => store.value?.character(draftKey(campaignId.value)));
/** The steps a ready-made character fills, while its values are still to come. */
const filling = computed(
  () => Boolean(store.value?.state.filling) && ["numbers", "abilities", "pools"].includes(asked.value),
);

const pools = computed(() => definition.value?.pools.filter((pool) => pool.scope === "entity") ?? []);
const derived = computed(() => (definition.value?.derived ?? []).filter((entry) => entry.pool === undefined));

/** In the order of a paper sheet. A step the definition has nothing for is left out. */
const steps = computed(() => {
  const known = definition.value;
  const numbers = Boolean(known?.attributes.length || skillsOf(known).length || derived.value.length);
  return [
    { id: "about", label: "Name and card", shown: true },
    { id: "numbers", label: "Numbers", shown: numbers },
    { id: "abilities", label: "Abilities and items", shown: Boolean(known?.abilities.length || known?.items.length) },
    { id: "pools", label: "Pools", shown: pools.value.length > 0 },
    { id: "background", label: "Background", shown: true },
    { id: "check", label: "Check", shown: true },
  ].filter((step) => step.shown);
});
const asked = computed(() => (typeof route.query["step"] === "string" ? route.query["step"] : ""));
const at = computed(() => steps.value.findIndex((step) => step.id === asked.value));
const step = computed(() => steps.value[at.value]);
const next = computed(() => steps.value[at.value + 1]);
/** Coming back to a draft asks what to do with it. */
const offer = computed(() => !loading.value && !step.value && Boolean(name.value));

watch([step, name], () => {
  if (step.value && name.value) leaveAt(campaignId.value, step.value.id);
});

function goOn() {
  const left = stepLeft(campaignId.value);
  go(steps.value.some((s) => s.id === left) ? left : "about");
}

/** Without a draft there is nothing to offer, and without a name no step but the first. */
watch(
  [loading, asked, name],
  () => {
    // Done and discard empty the draft too, and say themselves where to go.
    if (loading.value || busy.value || !store.value || store.value.state.added) return;
    const lost = name.value ? Boolean(asked.value) && !step.value : asked.value !== "about";
    if (lost) void router.replace({ query: { step: "about" } });
  },
  { flush: "post" },
);

async function load() {
  loading.value = true;
  problem.value = "";
  let ids: string[];
  try {
    if (campaign) {
      const [found, known] = await Promise.all([
        adminApi.campaign(campaign),
        request<PublicDefinition>("GET", `${base}/definition`),
      ]);
      campaignId.value = campaign;
      names.value = found.characters.map((c) => c.name);
      ids = found.characters.map((c) => c.id);
      definition.value = withoutRules(known);
    } else {
      const [lobby, known] = await Promise.all([tableApi.lobby(), tableApi.definition()]);
      // The lobby says which campaign the phone is on now.
      follow(lobby.campaign.id);
      campaignId.value = lobby.campaign.id;
      names.value = lobby.characters.map((c) => c.name);
      ids = lobby.characters.map((c) => c.id);
      definition.value = withoutRules(known);
    }
    const found = draftStore(base, campaignId.value);
    found.knows(ids);
    // What this page already holds is shown while the server cannot be asked.
    await found.load().catch((error: unknown) => {
      if (!found.state.draft.name) throw error;
    });
    store.value = found;
  } catch (error) {
    if (!campaign && reasonOf(error) === "Join with a room code first.") return void (await router.replace("/join"));
    if (error instanceof ApiError && error.status === 0) problem.value = `Adding needs a connection. ${words(error)}`;
    else problem.value = campaign ? explain(error) : words(error);
  } finally {
    loading.value = false;
  }
}

const commits = new Set<() => void>();
provide(STEP_COMMITS, commits);
function commit() {
  for (const each of commits) each();
}

const content = useTemplateRef<HTMLElement>("content");
const nameless = ref(false);
const taken = computed(() => {
  const typed = name.value.trim().toLowerCase();
  return Boolean(typed) && names.value.some((other) => other.trim().toLowerCase() === typed);
});
watch(name, () => (nameless.value = false));

const leaveTo = computed(() => {
  if (!campaign) return { path: "/claim" };
  return { name: admin ? "campaign" : "manage", params: { id: campaign } };
});

/** Without a step it leaves the screen. */
function go(id: string | undefined) {
  commit();
  if (!name.value && id && id !== "about") {
    nameless.value = true;
    content.value?.querySelector<HTMLInputElement>(".card-step input")?.focus();
    return;
  }
  void store.value?.save();
  focusNextScreen(router);
  void router.push(id ? { query: { step: id } } : leaveTo.value);
}

const presetHint = useId();
const pickPreset = (event: Event) => store.value?.preset((event.target as HTMLSelectElement).value);

interface Gap {
  step: string;
  missing: string[];
}
/** What the sheet still has nothing for, by the step that asks for it. */
const gaps = computed((): Gap[] => {
  const sheet: CharacterDraft | undefined = draft.value;
  const known = definition.value;
  if (!sheet || !known) return [];
  const about = known.cardFields.flatMap((field) => {
    const empty =
      field.kind === "image" ? !sheet.portrait : field.kind === "intro" ? !sheet.intro : !sheet.fields[field.id];
    return empty ? [field.label] : [];
  });
  const numbers = [
    ...known.attributes.filter((a) => sheet.attributes[a.id] === undefined).map((a) => a.label),
    // A sheet has only some of the skills, so only having none is a gap.
    ...(skillsOf(known).length && !Object.keys(sheet.skills ?? {}).length ? ["Skills"] : []),
    ...derivedValues(known.derived ?? [], sheet)
      .filter((entry) => entry.value === undefined)
      .map((entry) => entry.label),
  ];
  const all: Gap[] = [
    { step: "about", missing: about },
    { step: "numbers", missing: numbers },
    {
      step: "abilities",
      missing: [...(sheet.abilities.length ? [] : ["Abilities"]), ...(sheet.items.length ? [] : ["Items"])],
    },
    { step: "pools", missing: pools.value.filter((pool) => !sheet.pools[pool.id]).map((pool) => pool.label) },
    { step: "background", missing: sheet.background.length ? [] : ["Background"] },
  ];
  return all.filter((gap) => gap.missing.length && steps.value.some((s) => s.id === gap.step));
});
const stepLabel = (id: string) => steps.value.find((s) => s.id === id)?.label ?? id;

const discarding = ref(false);
async function askDiscard(yes: boolean) {
  discarding.value = yes;
  await focusOn(yes ? "[data-keep]" : "[data-discard]");
}
async function discard() {
  busy.value = true;
  problem.value = "";
  try {
    await store.value?.discard();
    discarding.value = false;
    await router.replace({ query: { step: "about" } });
  } catch (error) {
    problem.value = campaign ? explain(error) : words(error);
  } finally {
    busy.value = false;
  }
}

const player = ref(device.playerName);
const pin = ref("");
const playerProblem = ref("");
const pinProblem = ref("");
watch(player, () => (playerProblem.value = ""));
watch(pin, () => (pinProblem.value = ""));
/** What giving up the character this phone holds would cost, waiting to be confirmed. */
const switching = ref("");
watch(asked, () => {
  switching.value = "";
  problem.value = "";
});

const NOT_SAVED = "Not saved yet. Adding needs a connection.";

/** A Done whose answer was lost had added the character: said once, on the screen it belongs to. */
watch(
  () => store.value?.state.added,
  async (finished) => {
    if (!finished || !store.value) return;
    added.name = finished;
    if (!campaign) {
      if (player.value.trim()) device.playerName = player.value.trim();
      resetSession();
    }
    await router.push(campaign ? leaveTo.value : "/choices?first=1");
    store.value.state.added = "";
  },
);

watch(
  () => store.value?.state.discarded,
  async (gone) => {
    if (!gone || !store.value) return;
    store.value.state.discarded = "";
    discarding.value = false;
    await router.replace({ query: { step: "about" } });
    problem.value = `${gone} was discarded elsewhere. Nothing was added.`;
  },
);

async function done(agreed = false) {
  const open = store.value;
  if (!open) return;
  if (!campaign) {
    playerProblem.value = player.value.trim() ? "" : "Enter your name.";
    pinProblem.value = pin.value && pin.value.length < 6 ? "A PIN has 6 characters or more." : "";
    if (playerProblem.value || pinProblem.value) {
      await focusOn(playerProblem.value ? "[data-field=player]" : "[data-field=pin]");
      return;
    }
  }
  busy.value = true;
  problem.value = "";
  let sent = false;
  try {
    if (!campaign && !agreed) {
      const lobby = await tableApi.lobby();
      // What would be given up is another campaign's once the phone has left this one.
      switching.value = lobby.campaign.id === campaignId.value ? switchWarning(lobby, {}) : "";
      if (switching.value) return void (await focusOn("[data-switch]"));
    }
    switching.value = "";
    const finished = name.value;
    const json = campaign ? {} : { playerName: player.value.trim(), ...(pin.value ? { pin: pin.value } : {}) };
    const last = () => {
      sent = true;
      return request("POST", `${base}/done`, { json, headers: open.headers });
    };
    if (!(await open.finish(last))) {
      // Ended by an earlier Done or elsewhere: the watchers above say so.
      if (open.state.added || open.state.discarded) return;
      // Added or discarded elsewhere: the form is empty again, and there is nothing to report.
      const gone = !open.state.stored && !open.unsaved && !open.state.problem;
      if (gone) return void (await router.replace({ query: { step: "about" } }));
      problem.value = open.state.offline ? NOT_SAVED : open.state.problem || NOT_SAVED;
      return;
    }
    if (campaign) added.name = finished;
    else {
      device.playerName = player.value.trim();
      resetSession();
    }
    await router.push(campaign ? leaveTo.value : "/choices?first=1");
  } catch (error) {
    if (error instanceof ApiError && (error.status === 0 || error.status >= 500)) {
      problem.value = sent
        ? `The server did not answer. Press Done again once you are connected: ${name.value} is not added twice.`
        : NOT_SAVED;
    } else problem.value = campaign ? explain(error) : words(error);
  } finally {
    busy.value = false;
  }
}

onMounted(load);

const heading = computed(() => step.value?.label ?? (campaign ? "Add a character" : "Add my sheet"));
const subtitle = computed(() => {
  if (!step.value || step.value.id === "check") return name.value || undefined;
  return `Step ${at.value + 1} of ${steps.value.length - 1}`;
});
const state = computed(() => {
  if (store.value?.state.offline) return "Adding needs a connection. What you typed stays here until it is saved.";
  return store.value?.state.problem || "Saved as you go. Nobody else sees it before Done.";
});
</script>

<template>
  <AppScreen
    :title="heading"
    :subtitle="subtitle"
    :anchor-bottom="false"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        :to="leaveTo"
        @click="commit"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">{{ campaign ? "Back to the campaign" : "Back to the characters" }}</span>
      </RouterLink>
    </template>

    <div
      ref="content"
      class="add-sheet"
    >
      <ProblemNote v-if="problem">
        <p>{{ problem }}</p>
        <UnlockLink
          v-if="campaign && problem === NOT_MANAGING"
          :campaign="campaign"
        />
        <button
          v-else-if="!store"
          type="button"
          class="btn line"
          @click="load"
        >
          Try again
        </button>
      </ProblemNote>
      <p
        v-if="loading"
        role="status"
      >
        Loading.
      </p>

      <template v-else-if="offer">
        <p>You started adding {{ name }}. It is not in the campaign yet.</p>
        <div
          v-if="discarding"
          class="add-confirm"
          role="group"
          :aria-label="`Discard ${name}?`"
        >
          <p>Discard {{ name }} and everything copied so far?</p>
          <button
            type="button"
            class="btn destructive"
            :disabled="busy"
            @click="discard"
          >
            Discard
          </button>
          <button
            type="button"
            class="btn line"
            data-keep
            @click="askDiscard(false)"
          >
            Keep it
          </button>
        </div>
        <button
          v-else
          type="button"
          class="btn line"
          data-discard
          @click="askDiscard(true)"
        >
          Discard and start over
        </button>
      </template>

      <template v-else-if="step && character">
        <p
          class="sub add-state"
          role="status"
        >
          {{ state }}
        </p>
        <p
          v-if="filling"
          class="sub"
          role="status"
        >
          Waiting for the ready-made values. This needs a connection.
        </p>
        <fieldset
          :key="step.id"
          class="step-fields"
          :disabled="filling"
          :inert="busy"
        >
          <legend class="sr">
            {{ step.label }}
          </legend>
          <CardStep
            v-if="step.id === 'about'"
            :character="character"
          >
            <template #after-name>
              <p
                class="name-note"
                :class="nameless ? 'field-problem' : 'sub'"
                role="status"
              >
                <template v-if="nameless">
                  Give the character a name.
                </template>
                <template v-else-if="taken">
                  A character here is already called {{ name }}.
                </template>
              </p>
              <label
                v-if="definition?.presets?.length"
                class="field"
              >
                Start from
                <span
                  :id="presetHint"
                  class="hint"
                  aria-hidden="true"
                >Changing it fills numbers, abilities and pools in again.</span>
                <select
                  name="preset"
                  :value="draft?.preset ?? ''"
                  :aria-describedby="presetHint"
                  @change="pickPreset"
                >
                  <option value="">Nothing, fill it in myself</option>
                  <option
                    v-for="item in definition.presets"
                    :key="item.id"
                    :value="item.id"
                  >{{ item.label }}</option>
                </select>
              </label>
            </template>
          </CardStep>
          <template v-else-if="step.id === 'numbers'">
            <section
              v-if="definition?.attributes.length"
              class="section"
              aria-labelledby="add-attributes"
            >
              <h2 id="add-attributes">
                Attributes
              </h2>
              <ValuesStep
                :character="character"
                kind="attribute"
              />
            </section>
            <section
              v-if="skillsOf(definition).length"
              class="section"
              aria-labelledby="add-skills"
            >
              <h2 id="add-skills">
                Skills
              </h2>
              <ValuesStep
                :character="character"
                kind="skill"
              />
            </section>
            <DerivedRows :character="character" />
          </template>
          <template v-else-if="step.id === 'abilities'">
            <h2>Abilities</h2>
            <EntriesStep
              :character="character"
              kind="ability"
            />
            <h2>Items</h2>
            <EntriesStep
              :character="character"
              kind="item"
            />
          </template>
          <PoolsStep
            v-else-if="step.id === 'pools'"
            :character="character"
          />
          <BackgroundStep
            v-else-if="step.id === 'background'"
            :character="character"
          />
          <template v-else>
            <p
              v-if="taken"
              class="sub"
            >
              A character here is already called {{ name }}.
            </p>
            <p v-if="!gaps.length">
              Nothing is empty.
            </p>
            <template v-else>
              <p>Still empty. Fill it in now, or later on the sheet.</p>
              <ul class="gaps">
                <li
                  v-for="gap in gaps"
                  :key="gap.step"
                >
                  <RouterLink
                    class="link"
                    aria-current-value="false"
                    :to="{ query: { step: gap.step } }"
                  >
                    {{ stepLabel(gap.step) }}
                  </RouterLink>
                  <p class="sub">
                    {{ gap.missing.join(", ") }}
                  </p>
                </li>
              </ul>
            </template>
            <template v-if="!campaign">
              <PlayerName
                v-model="player"
                :problem="playerProblem || undefined"
              />
              <PinField
                v-model="pin"
                label="PIN, if you want one"
                hint="6 characters or more."
                why="Without a PIN, whoever takes this character later reads your private notes."
                autocomplete="new-password"
                :problem="pinProblem || undefined"
              />
            </template>
            <p
              v-else
              class="sub"
            >
              Done adds it to the campaign for a player to pick.
            </p>
          </template>
        </fieldset>
      </template>
    </div>

    <ProblemNote
      v-if="switching"
      data-switch
      tabindex="-1"
    >
      <p>{{ switching }}</p>
      <button
        type="button"
        class="btn destructive"
        :disabled="busy"
        @click="done(true)"
      >
        Add this character here
      </button>
      <button
        type="button"
        class="btn line"
        @click="switching = ''"
      >
        Keep my seat
      </button>
    </ProblemNote>

    <template #dock>
      <ScreenDock v-if="!loading && (offer || step)">
        <button
          v-if="offer"
          type="button"
          class="btn primary"
          :disabled="busy"
          @click="goOn"
        >
          Continue
        </button>
        <div
          v-else
          class="step-buttons"
        >
          <button
            type="button"
            class="btn line"
            :disabled="busy"
            @click="go(steps[at - 1]?.id)"
          >
            Back
          </button>
          <button
            type="button"
            class="btn primary"
            :disabled="busy"
            @click="next ? go(next.id) : done()"
          >
            {{ next ? `Next: ${next.label}` : "Done" }}
          </button>
        </div>
      </ScreenDock>
    </template>
  </AppScreen>
</template>

<style>
.add-sheet {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding-block: var(--space-3);
  overflow-wrap: anywhere;
}
/* Room for the longer of its texts and for a warning, so that nothing below moves when they change. */
.add-state,
.name-note {
  min-height: 2lh;
}
/* One size for the hint and the warning, so that either takes the same room. */
.name-note {
  font-size: 1rem;
  line-height: 1.35;
}
.add-sheet .step-fields {
  padding-top: 0;
}
.add-confirm {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.add-confirm p {
  flex: 1 1 100%;
}
.gaps li {
  border-bottom: 1px solid var(--rule);
}
</style>
