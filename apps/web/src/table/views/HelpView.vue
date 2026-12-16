<script setup lang="ts">
import { computed } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import RoleIcon from "../../components/RoleIcon.vue";
import type { PoolRole } from "../../components/types";
import { device } from "../device";
import { useSession } from "../session";
import TableScreen from "../TableScreen.vue";

const store = useSession();
const gm = computed(() => store.view?.me.kind === "gm");

const MEANS: Record<PoolRole, string> = {
  harm: "What is taken. More filled boxes is worse.",
  own: "Yours to spend.",
  party: "Shared by the whole table.",
  gm: "The GM's own.",
};
/** The system names its pools; this only says what the shape of each stands for. */
const pools = computed(() =>
  (store.definition?.pools ?? []).filter((pool) => gm.value || pool.role !== "gm"),
);
const limits = computed(() => pools.value.some((pool) => pool.thresholds?.length));
</script>

<template>
  <TableScreen
    title="Help"
    :anchor-bottom="false"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        :to="gm ? '/gm' : '/play'"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">Back</span>
      </RouterLink>
    </template>

    <section
      v-if="pools.length"
      class="section"
      aria-labelledby="help-marks"
    >
      <h2 id="help-marks">
        Colours and shapes
      </h2>
      <ul class="help-key">
        <li
          v-for="pool in pools"
          :key="pool.id"
          :class="`role-${pool.role}`"
        >
          <RoleIcon
            :role="pool.role"
            :mark="pool.mark"
          />
          <span><b>{{ pool.label }}</b><span class="sub">{{ MEANS[pool.role] }}</span></span>
        </li>
      </ul>
      <p v-if="limits">
        A line after a box marks a limit. Past it, a note under the pool says what it means.
      </p>
    </section>

    <section
      class="section"
      aria-labelledby="help-do"
    >
      <h2 id="help-do">
        What a tap does
      </h2>
      <ul class="help-list">
        <li>Tap a box to set a pool to exactly that value.</li>
        <li>Tap the name of a pool, where it has an arrow, to read its rule.</li>
        <li>Tap a condition to read it. Only its cross removes it.</li>
        <li>Undo, beside the last change, takes that change back.</li>
        <li>Search looks up rules. Menu holds the session, settings and leaving.</li>
        <li v-if="gm">
          On the table, tick enemies to damage, heal or give a condition to several at once.
        </li>
      </ul>
    </section>

    <section
      class="section"
      aria-labelledby="help-keys"
    >
      <h2 id="help-keys">
        Keyboard
      </h2>
      <ul class="help-list">
        <li>Ctrl+Z, or Command+Z, undoes the last change.</li>
        <template v-if="gm">
          <li v-if="device.keys">
            D declares a test, A adds enemies, 1 to 3 change the tab.
          </li>
          <li>With enemies ticked, 1 to 5 set the amount and Enter logs it.</li>
        </template>
      </ul>
    </section>
  </TableScreen>
</template>

<style>
.help-key li {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
  overflow-wrap: anywhere;
}
.help-key li > span {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.help-key .role-harm .icon {
  color: var(--harm);
}
.help-key .role-own .icon {
  color: var(--resource);
}
.help-key .role-party .icon {
  color: var(--party);
}
.help-key .role-gm .icon {
  color: var(--gm);
}
.help-list li {
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
</style>
