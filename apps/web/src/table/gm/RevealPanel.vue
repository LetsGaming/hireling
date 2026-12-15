<script setup lang="ts">
import { computed, ref } from "vue";
import { useSession } from "../session";

const store = useSession();
const text = ref("");
const to = ref<string[]>([]);

const players = computed(() =>
  (store.view?.characters ?? []).flatMap((c) => (c.seat ? [{ seat: c.seat, name: c.name }] : [])),
);
const facts = computed(() =>
  (store.view?.facts ?? []).map((fact) => {
    const known = fact.to ?? [];
    return {
      ...fact,
      readers: players.value.filter((p) => known.includes(p.seat)).map((p) => p.name),
      rest: players.value.filter((p) => !known.includes(p.seat)),
    };
  }),
);
const names = (seats: string[]) =>
  players.value
    .filter((p) => seats.includes(p.seat))
    .map((p) => p.name)
    .join(", ");

function add() {
  const value = text.value.trim();
  if (!value) return;
  const done = to.value.length ? `Revealed to ${names(to.value)}` : "Fact saved, nobody sees it";
  const sent = store.send({ type: "fact.add", text: value, to: [...to.value] }, { done, short: "Fact" });
  if (!sent) return;
  text.value = "";
  to.value = [];
}

/** The fact being reworded; only one nobody knows can be. */
const changing = ref("");
const reword = ref("");

function change(fact: { id: string; text: string }) {
  changing.value = changing.value === fact.id ? "" : fact.id;
  reword.value = fact.text;
}

function save(fact: { id: string; text: string }) {
  const value = reword.value.trim();
  if (!value || value === fact.text) return;
  if (store.send({ type: "fact.edit", fact: fact.id, text: value }, { done: "Fact changed", short: "Fact" })) changing.value = "";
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
        maxlength="2000"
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
        class="reveal"
        @submit.prevent="save(fact)"
      >
        <label class="field">
          What they learn
          <textarea
            v-model="reword"
            name="fact-change"
            rows="2"
            maxlength="2000"
          />
        </label>
        <button
          type="submit"
          class="btn line"
          :disabled="!store.online || !reword.trim()"
        >
          Save the change
        </button>
      </form>
      <details
        v-if="fact.rest.length"
        class="details"
      >
        <summary>Reveal to someone</summary>
        <div class="reveal-to">
          <button
            v-for="player in fact.rest"
            :key="player.seat"
            type="button"
            class="btn line"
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
      </details>
    </li>
  </ul>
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
