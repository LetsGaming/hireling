<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { RouterLink, type RouteLocationRaw } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import ChoiceLink from "../../components/ChoiceLink.vue";
import { tableApi } from "../../table/api";
import AdminScreen from "../AdminScreen.vue";
import ProblemNote from "../ProblemNote.vue";
import { adminApi, ApiError, type CampaignDetail, type ImportSummary } from "../api";
import { plural } from "../entries";
import { useExplain } from "../explain";

interface Step {
  title: string;
  done: boolean;
  /** Never the step to do next. */
  optional?: boolean;
  text: string;
  /** One for each campaign. */
  lines?: string[];
  /** Shown as buttons while this is the step to do next, and as links otherwise. */
  actions: { label: string; to: RouteLocationRaw }[];
}

const explain = useExplain();
const systems = ref<string[]>([]);
const campaigns = ref<(CampaignDetail & { id: string })[]>([]);
const imports = ref<ImportSummary[] | null>(null);
const loaded = ref(false);
const problem = ref("");

/** A server without an importer does not offer this list at all. */
const optional = <T,>(request: Promise<T>): Promise<T | null> =>
  request.catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  });

async function load() {
  problem.value = "";
  try {
    const [installed, list, books] = await Promise.all([
      tableApi.systems(),
      adminApi.campaignDetails(),
      optional(adminApi.imports()),
    ]);
    systems.value = installed.map(({ name }) => name);
    campaigns.value = list;
    imports.value = books;
    loaded.value = true;
  } catch (error) {
    problem.value = explain(error);
  }
}
onMounted(load);

function rulebook(): Step {
  const title = "Rulebook";
  const add = { name: "import" };
  const without = { label: "Try without a book", to: { name: "systems" } };
  const hasBook = imports.value?.some((item) => item.saved) ?? false;
  const read = imports.value?.find((item) => item.status === "done" && !item.saved);
  const review = read && { label: "Review", to: { name: "review", params: { id: read.id } } };
  if (systems.value.length) {
    const waiting = read ? ` ${read.fileName ?? "Another book"} has been read and is not saved yet.` : "";
    return {
      title,
      done: true,
      text: `${systems.value.join(", ")}, checked and saved.${waiting}`,
      actions: imports.value
        ? [...(review ? [review] : []), { label: "Add another or review again", to: add }, ...(hasBook ? [] : [without])]
        : [without],
    };
  }
  if (!imports.value) {
    const text = "This server has no importer, so books cannot be uploaded here.";
    return { title, done: false, text, actions: [without] };
  }
  if (read && review) {
    return {
      title,
      done: false,
      text: `${read.fileName ?? "A book"} has been read. It is used once you have checked it.`,
      actions: [
        review,
        { label: "Earlier imports and upload", to: add },
      ],
    };
  }
  const reading = imports.value.find((item) => item.status === "queued" || item.status === "running");
  if (reading) {
    return {
      title,
      done: false,
      text: "A book is being read.",
      actions: [{ label: "See the progress", to: { name: "progress", params: { id: reading.id } } }],
    };
  }
  return {
    title,
    done: false,
    text: "Upload the PDF you own. Only the books listed on the upload page are supported.",
    actions: [{ label: "Add a rulebook", to: add }, without],
  };
}

const players = computed(
  () => campaigns.value.flatMap((campaign) => campaign.seats.filter((seat) => seat.kind === "player")).length,
);

const characters = computed(() => campaigns.value.flatMap((campaign) => campaign.characters).length);
const gms = computed(() => campaigns.value.filter((campaign) => campaign.seats.some((seat) => seat.kind === "gm")).length);

/** Each campaign's own numbers, named, so that none is read as another's. */
const characterCounts = computed(() =>
  campaigns.value
    .filter((campaign) => campaign.characters.length)
    .map(({ name, characters: all, seats }) => {
      const taken = new Set(seats.filter((seat) => seat.held).map((seat) => seat.character));
      const free = all.filter((character) => !taken.has(character.id)).length;
      return `${name}: ${plural(all.length, "character")}, ${free} free to take`;
    }),
);
const gmCounts = computed(() =>
  campaigns.value.map(
    ({ name, seats, hasPassword }) =>
      `${name}: ${seats.some((seat) => seat.kind === "gm") ? "has a GM" : "no GM"}${hasPassword ? "" : ", no GM password yet"}`,
  ),
);
const unguarded = computed(() => campaigns.value.some((campaign) => !campaign.hasPassword));

const adventured = computed(() => campaigns.value.filter((campaign) => campaign.adventure));

const steps = computed<Step[]>(() => {
  const [newest] = campaigns.value;
  const any = Boolean(newest);
  const usable = systems.value.length > 0;
  return [
    rulebook(),
    {
      title: "Campaign",
      done: any,
      text: any
        ? `${plural(campaigns.value.length, "campaign")}, listed above.`
        : "None yet. Start one yourself, or give someone an invite code.",
      actions: usable
        ? [
            { label: "Start a campaign", to: "/campaigns/new?from=admin" },
            { label: "Make an invite code", to: { name: "invite" } },
          ]
        : [],
    },
    {
      title: "Adventure",
      done: adventured.value.length > 0,
      optional: true,
      text: adventured.value.length ? "" : "Optional. Upload an adventure PDF; the GM and the scenes use it.",
      lines: adventured.value.map(({ name }) => `${name}: has an adventure`),
      actions: newest
        ? [{ label: `Add an adventure to ${newest.name}`, to: { name: "campaign", params: { id: newest.id }, hash: "#adventure" } }]
        : [],
    },
    {
      title: "Characters",
      done: characters.value > 0,
      optional: true,
      text: characters.value
        ? ""
        : "Players create their own. You can also import their filled-in character sheets (PDF).",
      lines: characterCounts.value,
      actions: any && imports.value ? [{ label: "Import character sheets", to: { name: "characters" } }] : [],
    },
    {
      title: "GM",
      done: gms.value > 0,
      optional: true,
      text: gms.value
        ? ""
        : "A GM is optional. Whoever has a campaign's GM password can take its GM seat.",
      lines: gms.value || unguarded.value ? gmCounts.value : [],
      actions: newest
        ? [{ label: `GM seat of ${newest.name}`, to: { name: "campaign", params: { id: newest.id }, hash: "#play" } }]
        : [],
    },
    {
      title: "Play",
      done: players.value > 0,
      text: "Players join with the room code of the campaign.",
      actions: newest
        ? [{ label: `Room code and QR for ${newest.name}`, to: { name: "campaign", params: { id: newest.id } } }]
        : [],
    },
  ];
});
const FILTER_FROM = 10;
const words = ref("");
const shown = computed(() => {
  const wanted = words.value.trim().toLowerCase();
  return wanted
    ? campaigns.value.filter((c) => c.name.toLowerCase().includes(wanted) || c.roomCode.toLowerCase().includes(wanted))
    : campaigns.value;
});
const next = computed(() => steps.value.findIndex((step) => !step.done && !step.optional));
const summary = (campaign: CampaignDetail) => {
  const count = campaign.seats.filter((seat) => seat.kind === "player").length;
  const gm = campaign.seats.some((seat) => seat.kind === "gm");
  return `${plural(count, "player")}, ${gm ? "with a GM" : "no GM"}`;
};
</script>

<template>
  <AdminScreen
    title="Admin"
    subtitle="Server settings"
    :back="null"
    sign-out
  >
    <ProblemNote v-if="problem">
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
      v-else-if="!loaded"
      role="status"
    >
      Loading.
    </p>
    <template v-if="loaded">
      <section
        v-if="campaigns.length"
        data-part="campaigns"
        aria-labelledby="campaigns"
        class="campaigns"
      >
        <h2 id="campaigns">
          Your campaigns
        </h2>
        <label
          v-if="campaigns.length > FILTER_FROM"
          class="field"
        >
          Find a campaign by name or room code
          <input
            v-model="words"
            type="search"
            name="find-campaign"
            autocomplete="off"
          >
        </label>
        <p
          v-if="!shown.length"
          role="status"
        >
          No campaign matches.
        </p>
        <ul>
          <li
            v-for="campaign in shown"
            :key="campaign.id"
          >
            <ChoiceLink
              :to="{ name: 'campaign', params: { id: campaign.id } }"
              :label="campaign.name"
              :hint="summary(campaign)"
            />
          </li>
        </ul>
      </section>
      <section
        data-part="setup"
        aria-labelledby="setup"
      >
        <h2 id="setup">
          Setup
        </h2>
        <ol class="todo">
          <li
            v-for="(step, index) in steps"
            :key="step.title"
            :class="{ 'is-done': step.done, 'is-next': index === next }"
          >
            <span
              class="mark"
              aria-hidden="true"
            ><AppIcon
              v-if="step.done"
              name="ok"
              :size="18"
            /><template v-else>{{ index + 1 }}</template></span>
            <div class="todo-body">
              <h3>{{ step.title }}</h3>
              <p>
                <span
                  v-if="step.done"
                  class="sr"
                >Done. </span>
                <b v-else-if="index === next">Do this next.</b>
                {{ step.text }}
              </p>
              <ul
                v-if="step.lines?.length"
                class="counts"
              >
                <li
                  v-for="(line, at) in step.lines"
                  :key="at"
                >
                  {{ line }}.
                </li>
              </ul>
              <template v-if="index === next">
                <RouterLink
                  v-for="(action, at) in step.actions"
                  :key="action.label"
                  class="btn"
                  :class="at ? 'line' : 'primary'"
                  :to="action.to"
                >
                  {{ action.label }}
                </RouterLink>
              </template>
              <div
                v-else-if="step.actions.length"
                class="actions"
              >
                <RouterLink
                  v-for="action in step.actions"
                  :key="action.label"
                  class="link"
                  :to="action.to"
                >
                  {{ action.label }}
                </RouterLink>
              </div>
            </div>
          </li>
        </ol>
        <p><b>A GM is optional.</b> One person alone can play with a sheet, the rules and a journal.</p>
      </section>
    </template>
  </AdminScreen>
</template>

<style>
.todo {
  list-style: none;
  margin: 0;
  padding: 0;
}
.todo > li {
  display: flex;
  gap: var(--space-3);
  padding: var(--space-3) 0;
  border-bottom: 1px solid var(--rule);
}
.todo .mark {
  display: grid;
  flex: none;
  place-items: center;
  width: 2rem;
  height: 2rem;
  font-weight: 700;
  border: 2px solid var(--rule-strong);
  border-radius: 50%;
}
.todo .is-done .mark {
  color: var(--ok);
  border-color: var(--ok);
}
.todo .is-next .mark {
  color: var(--paper);
  background: var(--ink);
  border-color: var(--ink);
}
.todo-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}
.todo-body .counts {
  margin: 0;
  padding: 0;
  list-style: none;
}
.todo-body .link {
  padding: 0;
}
.campaigns {
  padding-bottom: var(--space-6);
  border-bottom: 1px solid var(--rule-strong);
}
.campaigns,
.campaigns ul {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
</style>
