<script setup lang="ts">
import { computed, ref } from "vue";
import { useSession } from "../session";

const store = useSession();
const text = ref("");
const to = ref<string[]>([]);
/** Readers picked for facts that are already written, by fact id. */
const more = ref<Record<string, string[]>>({});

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

function reveal(fact: string) {
  const seats = more.value[fact] ?? [];
  if (!seats.length) return;
  const done = `Revealed to ${names(seats)}`;
  if (store.send({ type: "fact.reveal", fact, to: [...seats] }, { done, short: "Reveal" })) more.value[fact] = [];
}

function pick(fact: string, seat: string, on: boolean) {
  const seats = (more.value[fact] ?? []).filter((s) => s !== seat);
  more.value[fact] = on ? [...seats, seat] : seats;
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
      class="btn line"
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
      <details
        v-if="fact.rest.length"
        class="details"
      >
        <summary>Reveal to more</summary>
        <label
          v-for="player in fact.rest"
          :key="player.seat"
          class="check"
        >
          <input
            type="checkbox"
            class="tick"
            :checked="more[fact.id]?.includes(player.seat) ?? false"
            @change="pick(fact.id, player.seat, ($event.target as HTMLInputElement).checked)"
          >{{ player.name }}
        </label>
        <button
          type="button"
          class="btn line"
          :disabled="!store.online || !more[fact.id]?.length"
          @click="reveal(fact.id)"
        >
          Reveal
        </button>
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
.readers legend {
  padding: 0;
  color: var(--soot);
}
.facts-known > li {
  padding: var(--space-2) 0;
  border-top: 1px solid var(--rule);
  overflow-wrap: anywhere;
}
</style>
