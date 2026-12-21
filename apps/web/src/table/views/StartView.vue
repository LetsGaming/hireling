<script setup lang="ts">
import type { Lobby, RememberedCampaign } from "@hireling/shared";
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ApiError } from "../../admin/api";
import { focusOn } from "../../admin/focus";
import ProblemNote from "../../admin/ProblemNote.vue";
import AppScreen from "../../components/AppScreen.vue";
import ChoiceLink from "../../components/ChoiceLink.vue";
import SourceLink from "../../components/SourceLink.vue";
import { reasonOf, tableApi, words } from "../api";
import { lastListed, rememberedCampaigns, removeCampaign, switchCampaign } from "../campaigns";
import { keyOf, unsentIn } from "../kept";

const OFFLINE = "Removing a campaign needs a connection.";
const NO_SWITCH = "Switching campaigns needs a connection.";
/** A server that has not answered by then holds back only what comes from it. */
const PATIENCE_MS = 2000;
const BOOKS = "hireling.books";

const route = useRoute();
const router = useRouter();
const lost = computed(() => route.query["missing"] === "1");
const lobby = ref<Lobby | null>(null);
/** No network, but this phone holds a copy of a sheet. */
const cached = ref(false);
/** A server without a single rulebook has nothing to join or start yet. */
const empty = ref(false);
/** The rulebooks anyone may read. */
const books = ref<{ id: string; name: string }[]>([]);
/** Every campaign this phone has joined. */
const campaigns = ref<RememberedCampaign[]>([]);
/** The campaign about to be removed from this phone. */
const removing = ref<string | null>(null);
const problem = ref<{ id: string; text: string } | null>(null);
const busy = ref(false);
/** The list is the one kept from before: the server did not give one. */
const stale = ref(false);
/** Nothing to tap is drawn before all of it is known, so that none of it is pushed away. */
const loaded = ref(false);
/** Drawn without the server's answer: what this phone knows, and room for the way back to the table. */
const late = ref(false);

const holdsCopy = () => Boolean(localStorage.getItem(keyOf("hireling.cache")));

/** The books listed the last time, so that a slow server does not push the screen down later. */
function lastBooks(): { id: string; name: string }[] {
  try {
    return JSON.parse(localStorage.getItem(BOOKS) ?? "[]") as { id: string; name: string }[];
  } catch {
    return [];
  }
}

async function load() {
  const patience = setTimeout(() => {
    if (loaded.value) return;
    campaigns.value = lastListed();
    books.value = lastBooks();
    cached.value = holdsCopy();
    late.value = loaded.value = true;
  }, PATIENCE_MS);
  const [found, systems, remembered] = await Promise.all([
    tableApi.lobby().catch(() => null),
    tableApi.systems().catch(() => null),
    rememberedCampaigns().then(
      (list) => ((stale.value = false), list),
      () => ((stale.value = true), lastListed()),
    ),
  ]);
  clearTimeout(patience);
  late.value = false;
  lobby.value = found;
  books.value = systems?.map(({ id, name }) => ({ id, name })) ?? lastBooks();
  if (systems) localStorage.setItem(BOOKS, JSON.stringify(books.value));
  campaigns.value = remembered;
  cached.value = !found && systems === null && holdsCopy();
  empty.value = !found && !remembered.length && systems?.length === 0;
  loaded.value = true;
}
onMounted(load);

const resume = computed(() => {
  const table = lobby.value;
  if (cached.value) return { to: "/play", label: "Open your sheet", hint: "The copy kept on this phone" };
  if (!table) return null;
  const campaign = table.campaign.name;
  if (!table.mine) return { to: "/claim", label: "Continue: choose your character", hint: campaign };
  const character = table.characters.find((item) => item.mine);
  return character
    ? { to: "/play", label: "Continue", hint: `${character.name} in ${campaign}` }
    : { to: "/gm", label: "Continue", hint: `Run ${campaign}` };
});

const roleIn = (item: RememberedCampaign) => {
  if (item.seat === "gm") return "You are the GM";
  if (item.seat !== "player") return "No character yet";
  return item.character ? `You play ${item.character}` : "You are a player";
};

async function failed(id: string, error: unknown) {
  // Not on this phone any more, so the list is what is out of date.
  if (reasonOf(error) === "not-found") await load();
  problem.value = { id, text: words(error) };
}

/** Whether a change of campaigns can reach the server, after one more try where the list is an old one. */
async function reachable(): Promise<boolean> {
  if (stale.value) await load();
  return !stale.value && navigator.onLine;
}

async function change(item: RememberedCampaign) {
  if (busy.value) return;
  busy.value = true;
  problem.value = null;
  removing.value = null;
  try {
    if (!(await reachable())) {
      problem.value = { id: item.id, text: NO_SWITCH };
      return;
    }
    await switchCampaign(item.id);
    await router.push(item.seat === "player" ? "/play" : item.seat === "gm" ? "/gm" : "/claim");
  } catch (error) {
    await failed(item.id, error);
  } finally {
    busy.value = false;
  }
}

async function ask(id: string) {
  problem.value = null;
  if (!(await reachable())) {
    removing.value = null;
    problem.value = { id, text: OFFLINE };
    return;
  }
  removing.value = id;
  await focusOn("[data-keep]");
}

async function keep(id: string) {
  removing.value = null;
  await focusOn(`[data-remove="${id}"]`);
}

/** What removing costs, said before it is done. */
function warning(item: RememberedCampaign): string {
  const waiting = unsentIn(item.id);
  const seat =
    item.seat === "gm"
      ? "This frees the GM seat."
      : item.seat === "player"
        ? `This frees your seat. ${item.character ?? "The character"} stays in the campaign. Without a PIN, whoever takes it next reads your private notes.`
        : "";
  return [
    seat,
    "Any right to manage it from this phone ends. Joining again needs the room code.",
    waiting ? `${waiting} unsent ${waiting === 1 ? "change is" : "changes are"} lost.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

async function remove(id: string) {
  if (busy.value) return;
  busy.value = true;
  problem.value = null;
  try {
    await removeCampaign(id);
    removing.value = null;
    await load();
    await focusOn("h1");
  } catch (error) {
    if ((error instanceof ApiError && error.status === 0) || !navigator.onLine) problem.value = { id, text: OFFLINE };
    else await failed(id, error);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AppScreen
    title="Hireling"
    :subtitle="empty ? 'Nothing is set up yet' : undefined"
    :loaded="loaded"
  >
    <template #wait>
      <p
        class="sub start-wait"
        role="status"
      >
        Loading.
      </p>
    </template>
    <div class="start">
      <p
        v-if="lost"
        role="status"
        class="sub"
      >
        There is no page at that address. Start here.
      </p>
      <template v-if="empty">
        <p>No rulebook and no campaign yet. The person who runs this server does the setup once.</p>
        <ChoiceLink
          to="/admin"
          label="Set up this server"
          hint="Admin: add a rulebook or try without a book"
          next
        />
        <ChoiceLink
          to="/join"
          label="Join a table"
          hint="Works once a campaign exists"
        />
      </template>
      <template v-else>
        <p>Hireling tracks your character, reminds you of your abilities and looks up rules. It never rolls dice.</p>
        <ChoiceLink
          v-if="resume"
          v-bind="resume"
          next
        />
        <ChoiceLink
          v-else-if="late && campaigns.length"
          class="resume-later"
          to="/"
          label="Continue"
          hint="Asking the server"
          next
          aria-hidden="true"
          inert
        />
        <section
          v-if="books.length"
          class="start-group"
          aria-labelledby="books-title"
        >
          <h2 id="books-title">
            Rulebooks
          </h2>
          <ChoiceLink
            v-for="book in books"
            :key="book.id"
            :to="`/books/${encodeURIComponent(book.id)}`"
            :label="book.name"
            hint="Search and read it, without a campaign"
          />
        </section>
        <section
          class="start-group campaigns"
          aria-labelledby="campaigns-title"
        >
          <h2 id="campaigns-title">
            {{ campaigns.length ? "Your campaigns" : "Campaigns" }}
          </h2>
          <ul v-if="campaigns.length">
            <li
              v-for="item in campaigns"
              :key="item.id"
            >
              <div class="campaign-row">
                <p class="campaign-name">
                  <b>{{ item.name }}</b>
                  <span class="sub">{{ roleIn(item) }}{{ item.active ? ". In use" : "" }}</span>
                </p>
                <button
                  v-if="!item.active"
                  type="button"
                  class="btn line"
                  :disabled="busy"
                  @click="change(item)"
                >
                  Switch<span class="sr">{{ ` to ${item.name}` }}</span>
                </button>
                <button
                  type="button"
                  class="link"
                  :data-remove="item.id"
                  :disabled="busy"
                  @click="ask(item.id)"
                >
                  Remove<span class="sr">{{ ` ${item.name} from this phone` }}</span>
                </button>
              </div>
              <ProblemNote v-if="removing === item.id">
                <p>Remove {{ item.name }} from this phone? {{ warning(item) }}</p>
                <button
                  type="button"
                  class="btn destructive"
                  :disabled="busy"
                  @click="remove(item.id)"
                >
                  Remove from this phone
                </button>
                <button
                  type="button"
                  class="btn line"
                  data-keep
                  @click="keep(item.id)"
                >
                  Keep it
                </button>
              </ProblemNote>
              <ProblemNote v-if="problem?.id === item.id">
                <p>{{ problem.text }}</p>
              </ProblemNote>
            </li>
          </ul>
          <ChoiceLink
            to="/join"
            label="Join a table"
            hint="Someone gave you a room code or QR"
          />
          <ChoiceLink
            to="/campaigns/new"
            label="Start a campaign"
            hint="A new campaign, alone or with others. Needs an invite code"
          />
        </section>
        <section
          class="start-group"
          aria-labelledby="server-title"
        >
          <h2 id="server-title">
            This server
          </h2>
          <ChoiceLink
            to="/admin"
            label="Admin"
            hint="Whoever runs this server: rulebook and invite codes"
          />
        </section>
        <p
          v-if="!resume && !campaigns.length"
          class="sub"
        >
          First time on a new server? Choose Admin. It lists what to do in order.
        </p>
      </template>
      <SourceLink />
    </div>
  </AppScreen>
</template>

<style>
/* Holds the place of the way back to the table, whose answer is still on its way. */
.resume-later {
  visibility: hidden;
}
.start-wait {
  padding-block: var(--space-4);
}
.start {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding-block: var(--space-4);
}
.start-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding-top: var(--space-3);
}
.campaigns li {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-block: var(--space-2);
  border-bottom: 1px solid var(--rule);
}
.campaign-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
}
.campaign-name {
  display: flex;
  flex: 1 1 100%;
  flex-direction: column;
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
