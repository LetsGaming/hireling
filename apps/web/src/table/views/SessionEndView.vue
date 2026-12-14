<script setup lang="ts">
import { computed } from "vue";
import { RouterLink, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import { focusNextScreen } from "../focus";
import { homeOf, mayRun } from "../running";
import TableScreen from "../TableScreen.vue";
import { useSession } from "../session";

const store = useSession();
const router = useRouter();
const home = computed(() => homeOf(store.view));
const number = computed(() => store.view?.session.number ?? 1);
const may = computed(() => Boolean(store.view && mayRun(store.view) && store.view.session.status !== "ended"));
const characters = computed(() => store.view?.characters.length ?? 0);

const KEPT = ["Pools, conditions and gear", "Journal and notes", "Scenes and who is in them"];

function end() {
  const done = `Session ${number.value} ended`;
  if (!store.send({ type: "session.end" }, { done, short: done })) return;
  focusNextScreen(router);
  void router.push(home.value);
}
</script>

<template>
  <TableScreen
    :title="`End session ${number}?`"
    :subtitle="`${characters} ${characters === 1 ? 'character' : 'characters'}`"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        to="/session"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">Back</span>
      </RouterLink>
    </template>

    <h2>Kept for next time</h2>
    <ul class="kept">
      <li
        v-for="item in KEPT"
        :key="item"
      >
        <span>{{ item }}</span>
        <span class="tag tone-ok"><AppIcon
          name="ok"
          :size="16"
        />Kept</span>
      </li>
    </ul>
    <p
      v-if="!may"
      class="sub"
    >
      There is no session here for this phone to end.
    </p>
    <p
      v-else-if="!store.online"
      class="sub"
    >
      Ending a session needs a connection.
    </p>

    <template #action>
      <div class="session-confirm">
        <button
          type="button"
          class="btn primary"
          :disabled="!may || !store.online"
          @click="end"
        >
          End session
        </button>
        <RouterLink
          class="btn line"
          :to="home"
        >
          Not yet
        </RouterLink>
      </div>
    </template>
  </TableScreen>
</template>

<style>
.kept {
  padding-block: var(--space-2);
}
.kept li {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
  min-height: 3rem;
  border-bottom: 1px solid var(--rule);
}
.session-confirm {
  display: grid;
  gap: var(--space-2);
}
</style>
