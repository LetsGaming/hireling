<script setup lang="ts">
import type { Command } from "@hireling/shared";
import { computed, ref } from "vue";
import { type Adventure, MAX_FACT, sceneName, scenePassages, setUp } from "../adventure";
import ScenePassages from "../ScenePassages.vue";
import { useSession } from "../session";

const { adventure = null } = defineProps<{ adventure?: Adventure | null | undefined }>();
const store = useSession();
const text = ref("");
const to = ref<string[]>([]);

const players = computed(() =>
  (store.view?.characters ?? []).flatMap((c) => (c.seat ? [{ seat: c.seat, name: c.name }] : [])),
);
const characters = computed(() => store.view?.characters ?? []);
const facts = computed(() =>
  (store.view?.facts ?? []).map((fact) => {
    const known = fact.to ?? [];
    const meant = characters.value.find((c) => c.id === fact.meant);
    const rest = players.value.filter((p) => !known.includes(p.seat));
    return {
      ...fact,
      readers: players.value.filter((p) => known.includes(p.seat)).map((p) => p.name),
      intended: meant,
      rest: [...rest.filter((p) => p.seat === meant?.seat), ...rest.filter((p) => p.seat !== meant?.seat)],
    };
  }),
);
const names = (seats: string[]) =>
  players.value
    .filter((p) => seats.includes(p.seat))
    .map((p) => p.name)
    .join(", ");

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

/** The fact being changed; only one nobody knows can be. */
const changing = ref("");
const reword = ref("");
const meant = ref("");

type Fact = { id: string; text: string; meant?: string };

function change(fact: Fact) {
  changing.value = changing.value === fact.id ? "" : fact.id;
  reword.value = fact.text;
  meant.value = fact.meant ?? "";
}

function save(fact: Fact) {
  const value = reword.value.trim();
  if (!value || !store.online) return;
  const commands: Command[] = [
    ...(value !== fact.text ? [{ type: "fact.edit" as const, fact: fact.id, text: value }] : []),
    ...(meant.value !== (fact.meant ?? "")
      ? [{ type: "fact.meant" as const, fact: fact.id, character: meant.value || null }]
      : []),
  ];
  if (!commands.length) return;
  store.sendAll(commands, { done: "Fact changed", short: "Fact" });
  changing.value = "";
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
  <ul class="facts-known">
    <li
      v-for="fact in facts"
      :key="fact.id"
    >
      <p>{{ fact.text }}</p>
      <p class="sub">
        {{ fact.readers.length ? `Known to ${fact.readers.join(", ")}` : "Nobody knows it yet" }}
      </p>
      <p
        v-if="fact.intended && !fact.readers.includes(fact.intended.name)"
        class="sub"
      >
        Meant for {{ fact.intended.name }}{{ fact.intended.seat ? "" : ", who has no player yet" }}
      </p>
      <div
        v-if="!fact.readers.length"
        class="fact-tools"
      >
        <button
          type="button"
          class="chip"
          :aria-expanded="changing === fact.id"
          @click="change(fact)"
        >
          Change<span class="sr"> this fact</span>
        </button>
        <button
          type="button"
          class="chip"
          :disabled="!store.online"
          @click="drop(fact.id)"
        >
          Remove<span class="sr"> this fact</span>
        </button>
      </div>
      <form
        v-if="changing === fact.id && !fact.readers.length"
        class="reveal fact-change"
        @submit.prevent="save(fact)"
      >
        <label class="field">
          What they learn
          <textarea
            v-model="reword"
            name="fact-change"
            rows="2"
            :maxlength="MAX_FACT"
          />
        </label>
        <label class="field">
          Meant for
          <select
            v-model="meant"
            name="fact-meant"
          >
            <option value="">Nobody in particular</option>
            <option
              v-for="character in characters"
              :key="character.id"
              :value="character.id"
            >{{ character.name }}</option>
          </select>
        </label>
        <button
          type="submit"
          class="btn line"
          :disabled="!store.online || !reword.trim()"
        >
          Save the change
        </button>
      </form>
      <div
        v-if="fact.rest.length"
        class="reveal-to"
        role="group"
        aria-label="Reveal to"
      >
        <span
          class="sub"
          aria-hidden="true"
        >Reveal to</span>
        <button
          v-for="player in fact.rest"
          :key="player.seat"
          type="button"
          class="btn"
          :class="player.seat === fact.intended?.seat ? 'primary' : 'line'"
          :disabled="!store.online"
          @click="reveal(fact.id, [player.seat])"
        >
          <span class="sr">Reveal to </span>{{ player.name }}
        </button>
        <button
          v-if="fact.rest.length > 1"
          type="button"
          class="btn line"
          :disabled="!store.online"
          @click="reveal(fact.id, fact.rest.map((p) => p.seat))"
        >
          <span class="sr">Reveal to </span>Everyone else
        </button>
      </div>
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
.reveal-to {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  padding-top: var(--space-2);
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
