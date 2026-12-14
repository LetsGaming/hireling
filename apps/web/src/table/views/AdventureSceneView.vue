<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import ChoiceList from "../../components/ChoiceList.vue";
import { factText, sceneName, setUp, setupCommands, testIds, tooLong } from "../adventure";
import AdventureStatus from "../AdventureStatus.vue";
import TableScreen from "../TableScreen.vue";
import { useSession } from "../session";
import { testName } from "../tests";
import { useAdventure } from "../useAdventure";

const { index } = defineProps<{ index: string }>();
const store = useSession();
const { adventure, problem, load } = useAdventure();

const scene = computed(() => adventure.value?.scenes[Number(index)]);
const name = computed(() => (scene.value ? sceneName(scene.value) : "Scene"));
const found = computed(() => (scene.value ? setUp(scene.value, store.view?.scenes ?? []) : undefined));

const threats = computed(() =>
  (scene.value?.npcs ?? []).map((npc) => ({
    name: npc.count && npc.count > 1 ? `${npc.name}, ${npc.count} of them` : npc.name,
    pools: Object.entries(npc.pools ?? {})
      .map(([id, max]) => `${store.definition?.pools.find((p) => p.id === id)?.label ?? id} ${max}`)
      .join(", "),
  })),
);

const tests = computed(() =>
  (scene.value?.tests ?? []).map((test, at) => {
    const ids = testIds(store.definition, test);
    return {
      id: String(at),
      ids,
      label: ids
        ? testName(store.definition, ids.test, ids.skill)
        : [test.category, test.skill].filter(Boolean).join(", "),
      hint: test.difficulty === undefined ? "" : `Difficulty ${test.difficulty}`,
    };
  }),
);
const nobody = computed(() => !store.view?.characters.length);
const choices = computed(() =>
  tests.value
    .filter((t) => t.ids)
    .map(({ id, label, hint }) => ({
      id,
      label,
      disabled: !store.online || nobody.value,
      ...(hint ? { hint } : {}),
    })),
);
const unknown = computed(() => tests.value.filter((t) => !t.ids));

function declare(id: string) {
  const chosen = tests.value.find((t) => t.id === id);
  if (!chosen?.ids) return;
  store.send(
    { type: "test.declare", who: { table: true }, ...chosen.ids },
    { done: `${chosen.label} declared`, short: chosen.label },
  );
}

/** Sent and not yet in the view, so that a second tap cannot set the scene up twice. */
const sent = ref(false);
watch([found, () => store.failed.length], () => (sent.value = false));

function openScene() {
  if (!scene.value || !store.view) return;
  const there = found.value;
  if (there) {
    const done = `${name.value} was already set up. Switched to it.`;
    if (store.send({ type: "scene.open", scene: there.id }, { done, short: name.value })) store.say(done);
  } else if (store.online) {
    sent.value = true;
    store.sendAll(setupCommands(scene.value, store.view.facts, store.definition), {
      done: `${name.value} set up`,
      short: name.value,
    });
  }
}
</script>

<template>
  <TableScreen
    :title="name"
    :subtitle="scene ? `Adventure, page ${scene.page}` : undefined"
    :anchor-bottom="false"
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
      <p
        v-if="!store.online"
        class="table-notice sub"
      >
        Changes need a connection.
      </p>
      <p
        v-if="found"
        class="table-notice"
      >
        <span class="tag tone-ok"><AppIcon
          name="ok"
          :size="16"
        />{{ found.current ? "Already set up and running." : "Already set up." }}</span>
        <span v-if="!found.current">Opening it switches to it and adds nothing.</span>
      </p>

      <section
        v-if="tests.length"
        class="section"
      >
        <h2>Tests</h2>
        <p class="sub">
          {{ nobody ? "Nobody has a character yet." : "One tap declares it for the whole table." }}
        </p>
        <ChoiceList
          :choices="choices"
          @choose="declare"
        />
        <p
          v-for="test in unknown"
          :key="test.id"
        >
          {{ test.label }}{{ test.hint ? `, ${test.hint}` : "" }}. Not in the rulebook, so it cannot be declared here.
        </p>
      </section>

      <section
        v-if="threats.length"
        class="section"
      >
        <h2>Threats</h2>
        <ul class="scene-parts">
          <li
            v-for="(threat, at) in threats"
            :key="at"
          >
            <b>{{ threat.name }}</b>
            <span
              v-if="threat.pools"
              class="sub"
            >{{ threat.pools }}</span>
          </li>
        </ul>
      </section>

      <section
        v-if="scene.text"
        class="section"
      >
        <h2>Text</h2>
        <p class="book-text">
          {{ scene.text }}
        </p>
      </section>

      <section
        v-if="scene.facts.length"
        class="section"
      >
        <h2>Facts</h2>
        <p class="sub">
          Opening the scene prepares these. Nobody sees one until you reveal it on the table screen.
        </p>
        <ul class="scene-parts">
          <li
            v-for="(fact, at) in scene.facts"
            :key="at"
          >
            <h3>{{ fact.title }}</h3>
            <p class="book-text">
              {{ fact.text }}
            </p>
            <p
              v-if="tooLong(factText(fact))"
              class="sub"
            >
              Too long for one reveal: only the start is prepared.
            </p>
          </li>
        </ul>
      </section>
    </template>
    <AdventureStatus
      v-else
      :state="adventure === undefined ? 'waiting' : 'none'"
      :problem="problem"
      @retry="load"
    />

    <template
      v-if="scene"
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
        Open this scene
      </button>
    </template>
  </TableScreen>
</template>

<style>
.scene-parts > li {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
.book-text {
  white-space: pre-line;
}
</style>
