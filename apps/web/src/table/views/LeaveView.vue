<script setup lang="ts">
import { computed } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import type { IconName } from "../../components/icons";
import TableScreen from "../TableScreen.vue";
import { useSession } from "../session";

const store = useSession();
const mine = computed(() => store.view?.characters.find((c) => c.mine));
const gm = computed(() => store.view?.me.kind === "gm");

const choices = computed<{ to: string; icon: IconName; label: string; hint: string }[]>(() => [
  {
    to: "/",
    icon: "home",
    label: "Back to the start page",
    hint: mine.value ? `You stay ${mine.value.name}. Others still see the character as taken.` : "You stay GM. Your seat waits there.",
  },
  gm.value
    ? {
        to: "/leave/free",
        icon: "people",
        label: "Leave the GM seat",
        hint:
          store.lobby?.hasPassword === false
            ? "Nobody can take it again until the server admin sets a GM password."
            : "Anyone with the GM password can take it again.",
      }
    : {
        to: "/leave/free",
        icon: "exit",
        label: "Let go of this character",
        hint: store.lobby?.characters.find((c) => c.mine)?.pin
          ? "This phone stops playing it. Whoever takes it next needs your PIN. The sheet is kept."
          : "This phone stops playing it. Anyone at this table can then take it, and reads your private notes. The sheet is kept.",
      },
]);
</script>

<template>
  <TableScreen
    panel
    title="Leave"
    subtitle="Pick how far"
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

    <ul class="leave-choices">
      <li
        v-for="choice in choices"
        :key="choice.label"
      >
        <RouterLink
          :to="choice.to"
          :class="{ safe: choice.to === '/' }"
        >
          <AppIcon
            :name="choice.icon"
            :size="22"
          />
          <span class="leave-main"><b>{{ choice.label }}</b><span class="sub">{{ choice.hint }}</span></span>
          <AppIcon
            name="go"
            :size="18"
          />
        </RouterLink>
      </li>
    </ul>

    <template #action>
      <RouterLink
        class="btn line"
        :to="gm ? '/gm' : '/play'"
      >
        Cancel
      </RouterLink>
    </template>
  </TableScreen>
</template>

<style>
.leave-choices {
  display: grid;
  gap: var(--space-2);
  padding-block: var(--space-3);
}
.leave-choices a {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: 4rem;
  padding: var(--space-3);
  border-left: 4px solid transparent;
  border-bottom: 1px solid var(--rule);
  color: var(--ink);
  text-decoration: none;
  overflow-wrap: anywhere;
}
.leave-choices a.safe {
  border-left-color: var(--lantern);
}
.leave-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}
/* The bar is the only mark of the row to take, and forced colours would paint every row's alike. */
@media (forced-colors: active) {
  .leave-choices a {
    border-left-color: Canvas;
  }
  .leave-choices a.safe {
    border-left-color: Highlight;
  }
}
</style>
