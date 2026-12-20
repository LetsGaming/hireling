<script setup lang="ts">
import { MAX_TEST_NAME } from "@hireling/shared";
import { computed, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import ChoiceList from "../../components/ChoiceList.vue";
import GmSeal from "../../components/GmSeal.vue";
import { sceneName, scenePassages, setUp, testIds } from "../adventure";
import RuleRows from "../RuleRows.vue";
import AdventureStatus from "../AdventureStatus.vue";
import DeclareAs from "../DeclareAs.vue";
import { tableApi, words } from "../api";
import ScenePassages from "../ScenePassages.vue";
import TableScreen from "../TableScreen.vue";
import { useGmPeek } from "../gmPeek";
import { rulePath } from "../rules";
import { useSession } from "../session";
import { testName } from "../tests";
import { useAdventure } from "../useAdventure";

const { index } = defineProps<{ index: string }>();
const store = useSession();
const peek = useGmPeek();
const definition = computed(() => (peek.value ? peek.value.definition : store.definition));
const { adventure, problem, load } = useAdventure();

const scene = computed(() => adventure.value?.scenes[Number(index)]);
const name = computed(() => (scene.value ? sceneName(scene.value) : "Scene"));
const passages = computed(() => (scene.value ? scenePassages(scene.value) : []));
const found = computed(() => (peek.value ? undefined : setUp(Number(index), scene.value, store.view?.scenes ?? [])));

const threats = computed(() =>
  (scene.value?.npcs ?? []).map((npc) => ({
    name: npc.count && npc.count > 1 ? `${npc.name}, ${npc.count} of them` : npc.name,
    pools: Object.entries(npc.pools ?? {})
      .map(([id, max]) => `${definition.value?.pools.find((p) => p.id === id)?.label ?? id} ${max}`)
      .join(", "),
    entry: npc.entry,
    bare: !Object.keys(npc.pools ?? {}).length,
  })),
);

const tests = computed(() =>
  (scene.value?.tests ?? []).map((test, at) => {
    const ids = testIds(definition.value, test);
    return {
      id: String(at),
      category: test.category,
      skill: test.skill,
      ids,
      label: ids
        ? testName(definition.value, ids.test, ids.skill)
        : [test.category, test.skill].filter(Boolean).join(", "),
      hint: test.difficulty === undefined ? "" : `Difficulty ${test.difficulty}`,
    };
  }),
);
const nobody = computed(() => !peek.value && !store.view?.characters.length);
const choices = computed(() =>
  tests.value
    .filter((t) => t.ids)
    .map(({ id, label, hint }) => ({
      id,
      label,
      disabled: peek.value !== null || !store.online || nobody.value,
      ...(hint ? { hint } : {}),
    })),
);
const unknown = computed(() => tests.value.filter((t) => !t.ids));

/** The last declaration, so that a second tap on it does not declare the test again. */
let last = { id: "", at: 0 };

/** `name` is what the book calls a test the rulebook does not know. */
function declare(id: string, ids = tests.value.find((t) => t.id === id)?.ids, name?: string) {
  if (!ids) return;
  const key = `${id} ${ids.test} ${ids.skill ?? ""}`;
  if (last.id === key && Date.now() - last.at < 2000) return;
  last = { id: key, at: Date.now() };
  const named = name?.slice(0, MAX_TEST_NAME).trim();
  const label = testName(store.definition, ids.test, ids.skill, undefined, named);
  store.send(
    { type: "test.declare", who: { table: true }, ...ids, ...(named ? { name: named } : {}) },
    { done: `${label} declared`, short: label },
  );
}

/** Sent and not yet in the view, so that the button is not offered twice. */
const sent = ref(false);
const failed = ref("");
watch(found, () => (sent.value = false));

async function openScene() {
  if (!scene.value || !store.online) return;
  const done = found.value ? `${name.value} was already set up. Switched to it.` : `${name.value} set up`;
  sent.value = true;
  failed.value = "";
  try {
    await tableApi.openScene(Number(index));
    store.say(done);
  } catch (error) {
    failed.value = words(error);
    sent.value = false;
  }
}
</script>

<template>
  <TableScreen
    :title="name"
    :subtitle="scene ? (scene.title.trim() ? `Adventure, page ${scene.page}` : 'Adventure') : undefined"
    :anchor-bottom="false"
    wide
  >
    <template #back>
      <RouterLink
        class="iconlink"
        to="/adventure"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">Back</span>
      </RouterLink>
    </template>

    <template v-if="scene">
      <p class="scene-seal">
        <GmSeal />
      </p>
      <p
        v-if="peek"
        class="table-notice sub"
      >
        Using a scene or declaring a test needs the GM seat.
      </p>
      <p
        v-else-if="!store.online"
        class="table-notice sub"
      >
        Using a scene or declaring a test needs a connection.
      </p>
      <p
        v-if="failed"
        class="table-notice"
        role="alert"
      >
        {{ failed }}
      </p>
      <p
        v-if="found"
        class="table-notice"
      >
        <span class="tag tone-ok"><AppIcon
          name="ok"
          :size="16"
        />{{ found.current ? "Already set up and running." : "Already set up." }}</span>
        <span v-if="!found.current">Using it switches to it and adds nothing.</span>
      </p>

      <div class="scene-columns">
        <div>
          <section
            v-if="tests.length"
            data-part="tests"
            class="section"
          >
            <h2>Tests</h2>
            <p
              v-if="!peek && (nobody || choices.length)"
              class="sub"
            >
              {{ nobody ? "Nobody has a character yet." : choices.length ? "One tap declares it for the whole table." : "" }}
            </p>
            <ChoiceList
              :choices="choices"
              @choose="declare"
            />
            <template
              v-for="test in unknown"
              :key="`${index}-${test.id}`"
            >
              <p>
                {{ test.label }}{{ test.hint ? `, ${test.hint}` : "" }}. Not in the rulebook{{ peek ? "." : definition?.testCategories.length ? ": pick the test type to declare it." : ", so it cannot be declared here." }}
              </p>
              <DeclareAs
                v-if="!peek && definition?.testCategories.length"
                :category="test.category"
                :skill="test.skill"
                :disabled="!store.online || nobody"
                @declare="(ids) => declare(test.id, ids, test.label)"
              />
            </template>
          </section>

          <section
            v-if="threats.length"
            data-part="threats"
            class="section"
          >
            <h2>Threats</h2>
            <ul class="scene-parts">
              <li
                v-for="(threat, at) in threats"
                :key="at"
              >
                <RouterLink
                  v-if="threat.entry"
                  class="threat-link"
                  :to="rulePath(threat.entry)"
                >
                  <b>{{ threat.name }}</b><AppIcon
                    name="go"
                    :size="14"
                  />
                </RouterLink>
                <b v-else>{{ threat.name }}</b>
                <span
                  v-if="threat.pools"
                  class="sub"
                >{{ threat.pools }}</span>
                <span
                  v-if="threat.bare"
                  class="sub"
                >{{ peek ? "No statblock of this name." : "No statblock of this name. To track damage, use the scene, then tap Edit on one of them on the table screen." }}</span>
              </li>
            </ul>
          </section>

          <section
            v-if="scene.links?.length"
            data-part="links"
            class="section"
          >
            <h2>Named here</h2>
            <RuleRows :items="scene.links" />
          </section>
        </div>
        <div>
          <section
            v-if="scene.text"
            data-part="text"
            class="section"
          >
            <h2>Text</h2>
            <p class="book-text">
              {{ scene.text }}
            </p>
          </section>

          <section
            v-if="passages.length"
            data-part="passages"
            class="section"
          >
            <h2>Passages</h2>
            <p class="sub">
              {{ peek ? "For reading only. Making a fact of one needs the GM seat." : "For you to read. A player can only be told one after you make it a fact and reveal it." }}
            </p>
            <ScenePassages :passages="passages" />
          </section>
        </div>
      </div>
    </template>
    <AdventureStatus
      v-else
      :state="adventure === undefined ? 'waiting' : 'none'"
      :problem="problem"
      @retry="load"
    />

    <template
      v-if="scene && !peek"
      #action
    >
      <RouterLink
        v-if="found?.current"
        class="btn primary"
        to="/gm"
      >
        To the table
      </RouterLink>
      <button
        v-else
        type="button"
        class="btn primary"
        :disabled="!store.online || sent"
        @click="openScene"
      >
        Use this scene
      </button>
    </template>
  </TableScreen>
</template>

<style>
.scene-columns {
  min-width: 0;
}
/* A laptop has what is done on the left and what is read on the right. */
@media (min-width: 53.75em) {
  .scene-columns {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
    gap: var(--space-6);
  }
}
.scene-seal {
  padding-top: var(--space-3);
}
.scene-parts > li {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
.threat-link {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 4px;
  min-height: 3rem;
  max-width: 100%;
  overflow-wrap: anywhere;
}
.book-text {
  white-space: pre-line;
}
</style>
