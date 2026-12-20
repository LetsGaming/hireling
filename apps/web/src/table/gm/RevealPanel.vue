<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from "vue";
import { type Adventure, MAX_FACT, sceneName, scenePassages, setUp } from "../adventure";
import ScenePassages from "../ScenePassages.vue";
import { useSession } from "../session";
import FactEditor from "./FactEditor.vue";
import { useReaders } from "./facts";
import RevealTo from "./RevealTo.vue";

const { adventure = null } = defineProps<{ adventure?: Adventure | null | undefined }>();
const store = useSession();
const text = ref("");
const to = ref<string[]>([]);

const { players, names } = useReaders();
const facts = computed(() =>
  (store.view?.facts ?? []).map((fact) => {
    const known = fact.to ?? [];
    return {
      ...fact,
      known: known.length > 0,
      readers: players.value.filter((p) => known.includes(p.seat)).map((p) => p.name),
      intended: store.view?.characters.find((c) => c.id === fact.meant),
    };
  }),
);

/** The adventure's scene the table is in, with its text. */
const running = computed(() => {
  const scenes = store.view?.scenes ?? [];
  const scene = adventure?.scenes.find((s, index) => setUp(index, s, scenes)?.current);
  const passages = scene ? scenePassages(scene) : [];
  return scene && passages.length ? { name: sceneName(scene), passages } : null;
});

function add() {
  const value = text.value.trim();
  if (!value) return;
  const done = to.value.length ? `Revealed to ${names(to.value)}` : "Fact saved, nobody sees it";
  const sent = store.send({ type: "fact.add", text: value, to: [...to.value] }, { done, short: "Fact" });
  if (!sent) return;
  text.value = "";
  to.value = [];
}

/** The fact being changed, and the one about to be taken back. */
const changing = ref("");
const taking = ref("");
const root = useTemplateRef<HTMLUListElement>("root");

function change(id: string) {
  changing.value = changing.value === id ? "" : id;
  taking.value = "";
}

async function ask(id: string) {
  taking.value = id;
  changing.value = "";
  await nextTick();
  root.value?.querySelector<HTMLElement>("[data-keep]")?.focus();
}

function withdraw(fact: string) {
  if (store.send({ type: "fact.withdraw", fact }, { done: "Fact taken back", short: "Taking back" })) taking.value = "";
}

function drop(fact: string) {
  if (store.send({ type: "fact.remove", fact }, { done: "Fact removed", short: "Fact" })) changing.value = "";
}

function reveal(fact: string, seats: string[]) {
  const done = `Revealed to ${names(seats)}`;
  store.send({ type: "fact.reveal", fact, to: seats }, { done, short: "Reveal" });
}
</script>

<template>
  <form
    class="reveal"
    @submit.prevent="add"
  >
    <label class="field">
      What they learn
      <textarea
        v-model="text"
        name="fact"
        rows="2"
        :maxlength="MAX_FACT"
      />
    </label>
    <fieldset class="readers">
      <legend>Who learns it</legend>
      <p class="sub readers-hint">
        Tick a player to reveal it now. Leave all empty to keep it for later.
      </p>
      <label
        v-for="player in players"
        :key="player.seat"
        class="check"
      >
        <input
          v-model="to"
          type="checkbox"
          class="tick"
          :value="player.seat"
        >{{ player.name }}
      </label>
      <p
        v-if="!players.length"
        class="sub"
      >
        No player has a character yet.
      </p>
    </fieldset>
    <button
      type="submit"
      class="btn"
      :class="to.length ? 'primary' : 'line'"
      :disabled="!store.online || !text.trim()"
    >
      {{ to.length ? "Reveal" : "Save for later" }}
    </button>
    <p
      v-if="!store.online"
      class="sub"
    >
      Revealing needs a connection.
    </p>
  </form>
  <ul
    ref="root"
    class="facts-known"
  >
    <li
      v-for="fact in facts"
      :key="fact.id"
    >
      <p>{{ fact.text }}</p>
      <p class="sub">
        {{ fact.readers.length ? `Known to ${fact.readers.join(", ")}` : fact.known ? "Known to a player without a character now" : "Nobody knows it yet" }}
      </p>
      <p
        v-if="fact.intended && !fact.readers.includes(fact.intended.name)"
        class="sub"
      >
        Meant for {{ fact.intended.name }}{{ fact.intended.seat ? "" : ", who has no player yet" }}
      </p>
      <div class="fact-tools">
        <button
          type="button"
          class="chip"
          :aria-expanded="changing === fact.id"
          @click="change(fact.id)"
        >
          Change<span class="sr"> this fact</span>
        </button>
        <button
          v-if="fact.known"
          type="button"
          class="chip"
          :aria-expanded="taking === fact.id"
          :disabled="!store.online"
          @click="ask(fact.id)"
        >
          Take back<span class="sr"> this fact</span>
        </button>
        <button
          v-else
          type="button"
          class="chip"
          :disabled="!store.online"
          @click="drop(fact.id)"
        >
          Remove<span class="sr"> this fact</span>
        </button>
      </div>
      <div
        v-if="taking === fact.id && fact.known"
        class="fact-confirm"
        role="group"
        aria-label="Take this fact back?"
      >
        <p>
          Take this back{{ fact.readers.length ? ` from ${fact.readers.join(", ")}` : "" }}? They may already have read it, and a phone that is offline shows it until it connects again.
        </p>
        <button
          type="button"
          class="btn destructive"
          :disabled="!store.online"
          @click="withdraw(fact.id)"
        >
          Take it back
        </button>
        <button
          type="button"
          class="btn line"
          data-keep
          @click="taking = ''"
        >
          Keep it
        </button>
      </div>
      <FactEditor
        v-if="changing === fact.id"
        :fact="fact"
        @done="changing = ''"
      />
      <RevealTo
        :known="fact.to"
        :meant="fact.meant"
        @reveal="(seats) => reveal(fact.id, seats)"
      />
    </li>
  </ul>
  <template v-if="running">
    <h3>Passages of {{ running.name }}</h3>
    <ScenePassages :passages="running.passages" />
  </template>
</template>

<style>
.reveal {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.readers {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-4);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.readers-hint {
  flex: 1 1 100%;
}
.readers legend {
  padding: 0;
  color: var(--soot);
}
.fact-confirm {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  padding-top: var(--space-2);
}
.fact-confirm p {
  flex: 1 1 100%;
}
.fact-tools {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.fact-tools .chip {
  min-height: 3rem;
  min-width: 3rem;
  padding: 0 var(--space-3);
}
.facts-known > li {
  padding: var(--space-2) 0;
  border-top: 1px solid var(--rule);
  overflow-wrap: anywhere;
}
</style>
