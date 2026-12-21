<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import BackButton from "../../components/BackButton.vue";
import RuleArticle from "../RuleArticle.vue";
import RuleReader from "../RuleReader.vue";
import TableScreen from "../TableScreen.vue";
import { words } from "../api";
import { gmPeek, useGmPeek } from "../gmPeek";
import { bookLink, cachedRule, noteLookedUp, pageOutline, rulePath, rulesApi, type RuleView } from "../rules";
import { useContents } from "../useContents";
import { useRuleRights } from "../ruleRights";
import { useSession } from "../session";

const store = useSession();
const peek = useGmPeek();
const definition = computed(() => (peek.value ? peek.value.definition : store.definition));
const route = useRoute();
const router = useRouter();

const id = computed(() => (route.path.startsWith("/rules/") ? String(route.params["id"] ?? "") : ""));
const entry = ref<RuleView | null>(null);
const problem = ref("");
const busy = ref(false);
const offline = computed(() => !peek.value && store.status === "offline");
const may = useRuleRights();

const seatKey = computed(() => (store.view ? `${store.view.me.seat}:${store.view.session.number}` : ""));

/** Read again with the table: the group can add a rule or open one to the players. */
const { contents, load: readContents } = useContents(
  () => (offline.value ? "" : `table ${seatKey.value} ${gmPeek.value?.campaign ?? ""}`),
  rulesApi.contents,
);
const HOME = { title: "Rules", to: "/rules" };

let latest = 0;
/** Read after the warning: such an entry is never kept on the phone, also not while the screen closes. */
let warned = false;
async function load() {
  const wanted = id.value;
  const turn = ++latest;
  if (entry.value?.id !== wanted) entry.value = null;
  problem.value = "";
  if (!wanted) return;
  if (offline.value) {
    const kept = seatKey.value ? cachedRule(seatKey.value, wanted) : undefined;
    if (kept) entry.value = kept;
    return;
  }
  try {
    // As the header is sent, which a GM seat does too.
    const asked = gmPeek.value !== null;
    const found = await rulesApi.entry(wanted);
    if (turn !== latest) return;
    warned = asked;
    entry.value = found;
  } catch (error) {
    if (turn === latest) problem.value = words(error);
  }
}
watch(id, load, { immediate: true });
watch(
  () => store.view?.revision,
  () => {
    void load();
    void readContents();
  },
);
watch(offline, (now) => {
  if (!now) void load();
});

watch([entry, seatKey], ([now, key]) => {
  if (now && key && !warned) noteLookedUp(key, now.id, now.title, now);
});

async function toggle() {
  const now = entry.value;
  if (!now) return;
  busy.value = true;
  try {
    await rulesApi.setOff(now.id, !now.off);
    await load();
  } catch (error) {
    problem.value = words(error);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <TableScreen
    :title="entry?.title ?? 'Rule'"
    :subtitle="definition?.system.name"
    quiet-subtitle
    current="rules"
    :pending="!entry && !problem && !offline"
    :anchor-bottom="false"
    long-title
  >
    <template
      v-if="entry?.off"
      #title
    >
      <s class="head-title">{{ entry.title }}</s>
    </template>
    <template #back>
      <BackButton home="/rules" />
    </template>

    <p
      v-if="offline"
      class="table-notice"
    >
      {{ entry ? "Offline: this is the copy read earlier." : "Reading a rule needs a connection." }}
    </p>
    <div
      v-if="problem"
      class="table-notice"
    >
      <p role="alert">
        {{ problem }}
      </p>
      <RouterLink
        class="btn line"
        to="/rules"
      >
        Search the rules
      </RouterLink>
    </div>
    <template #wait>
      <p
        class="table-notice sub"
        role="status"
      >
        Loading the rule.
      </p>
    </template>

    <RuleReader
      v-if="entry"
      :contents="contents"
      :awaited="!offline"
      :book="definition?.system.name"
      :current="entry.id"
      :outline="pageOutline(entry)"
    >
      <RuleArticle
        :entry="entry"
        :attribution="definition?.system.attribution"
        :home="HOME"
      >
        <a
          v-if="entry.page !== undefined && entry.book !== false"
          class="btn line"
          :href="bookLink(entry.page)"
          target="_blank"
          rel="noopener"
        >
          <AppIcon name="book" />Open book page {{ entry.page }}
        </a>
      </RuleArticle>
    </RuleReader>

    <template
      v-if="may && entry"
      #action
    >
      <p
        v-if="offline"
        class="sr"
      >
        Changing rules needs a connection.
      </p>
      <div class="rule-actions">
        <button
          type="button"
          class="btn line"
          :disabled="busy || offline"
          @click="toggle"
        >
          {{ entry.off ? "Turn it on again" : "Turn off" }}
        </button>
        <button
          type="button"
          class="btn line"
          :disabled="offline"
          @click="router.push(`${rulePath(entry.id)}/edit`)"
        >
          Edit this rule
        </button>
      </div>
    </template>
  </TableScreen>
</template>

<style>
.rule-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.rule-actions .btn {
  flex: 1 1 8rem;
}
</style>
