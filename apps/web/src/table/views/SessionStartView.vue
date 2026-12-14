<script setup lang="ts">
import type { PublicDefinition } from "@hireling/shared";
import { computed, ref } from "vue";
import { RouterLink, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import { focusNextScreen } from "../focus";
import { dayOf } from "../journal";
import { homeOf, mayRun } from "../running";
import TableScreen from "../TableScreen.vue";
import { useSession } from "../session";

const store = useSession();
const router = useRouter();
const home = computed(() => homeOf(store.view));
const number = computed(() => (store.view?.session.number ?? 1) + 1);
const note = computed(() => store.view?.session.note);
/** Before the next one starts, `since` is when the last one ended and `lastPlayed` the one before that. */
const lastTime = computed(() => {
  const session = store.view?.session;
  const at = session?.status === "ended" ? (session.since ?? session.lastPlayed) : session?.lastPlayed;
  return at ? `Last time: ${dayOf(at)}` : store.lobby?.campaign.name;
});
const may = computed(() => Boolean(store.view && mayRun(store.view) && store.view.session.status === "ended"));
/** Ticked unless a person takes the tick away. */
const skipped = ref<string[]>([]);

type Pool = PublicDefinition["pools"][number];
/** As the server resets: a character's pools by their kind, shared ones empty unless they start full. */
const startsEmpty = (pool: Pool) =>
  (pool.start ?? (pool.scope !== "entity" || pool.role === "harm" ? "empty" : "full")) === "empty";

/** Who would change, as far as this phone can see. */
function changes(pool: Pool): string {
  const view = store.view;
  if (!view) return "";
  const target = (max: number, unbounded?: true) => (startsEmpty(pool) || unbounded ? 0 : max);
  const line = (who: string, held: { value: number; max: number; unbounded?: true }) => {
    const next = target(held.max, held.unbounded);
    return next === held.value ? [] : [`${who}: ${held.value} to ${next}`];
  };
  const shared = view.sharedPools[pool.id];
  const lines =
    pool.scope === "entity"
      ? view.characters.flatMap((c) => {
          const held = c.pools[pool.id];
          return held ? line(c.name, held) : [];
        })
      : shared
        ? line(pool.scope === "gm" ? "GM" : "Party", shared)
        : [];
  return lines.length ? lines.join(". ") : "Nothing to change now.";
}

const resets = computed(() =>
  (store.view?.resets ?? []).flatMap((id) => {
    const pool = store.definition?.pools.find((p) => p.id === id);
    return pool
      ? [{ id, label: `${pool.label} back to ${startsEmpty(pool) ? "empty" : "full"}`, hint: changes(pool) }]
      : [];
  }),
);

function tick(id: string, on: boolean) {
  skipped.value = on ? skipped.value.filter((other) => other !== id) : [...skipped.value, id];
}

function start() {
  const reset = (store.view?.resets ?? []).filter((id) => !skipped.value.includes(id));
  const done = `Session ${number.value} started`;
  if (!store.send({ type: "session.start", reset }, { done, short: done })) return;
  focusNextScreen(router);
  void router.push(home.value);
}
</script>

<template>
  <TableScreen
    :title="`Start session ${number}`"
    :subtitle="lastTime"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        :to="home"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">Back</span>
      </RouterLink>
    </template>

    <p
      v-if="may && note"
      class="table-notice"
    >
      "{{ note }}"
    </p>
    <template v-if="!may">
      <p>The next session starts after this one has ended, and at a table with a GM only the GM starts it.</p>
    </template>
    <template v-else-if="resets.length">
      <h2>Refill at the start?</h2>
      <p class="sub">
        From your rulebook. Nothing changes until you start.
      </p>
      <ul class="resets">
        <li
          v-for="item in resets"
          :key="item.id"
        >
          <label class="check">
            <input
              type="checkbox"
              class="tick"
              :value="item.id"
              :checked="!skipped.includes(item.id)"
              @change="tick(item.id, ($event.target as HTMLInputElement).checked)"
            >
            <span><b>{{ item.label }}</b><span class="sub reset-hint">{{ item.hint }}</span></span>
          </label>
        </li>
      </ul>
    </template>
    <p v-else>
      Your rulebook resets nothing at the start of a session.
    </p>
    <p
      v-if="may && !store.online"
      class="sub"
    >
      Starting a session needs a connection.
    </p>

    <template #action>
      <button
        type="button"
        class="btn primary"
        :disabled="!may || !store.online"
        @click="start"
      >
        Start session {{ number }}
      </button>
    </template>
  </TableScreen>
</template>

<style>
.resets li {
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
.reset-hint {
  display: block;
}
</style>
