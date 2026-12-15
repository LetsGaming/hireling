<script setup lang="ts">
import { ref } from "vue";
import AppIcon from "../components/AppIcon.vue";
import BottomNav from "../components/BottomNav.vue";
import ChoiceList from "../components/ChoiceList.vue";
import GmSeal from "../components/GmSeal.vue";
import { ICONS, type IconName } from "../components/icons";
import PoolList from "../components/PoolList.vue";
import ReminderSlip from "../components/ReminderSlip.vue";
import RoleIcon from "../components/RoleIcon.vue";
import RuledList from "../components/RuledList.vue";
import ScreenDock from "../components/ScreenDock.vue";
import StatusStrip from "../components/StatusStrip.vue";
import { choices, pools, poolStates, reminder, rules } from "./data";
import { nav, strips } from "./states";

const icons = Object.keys(ICONS) as IconName[];
const lastEvent = ref("None yet");
const log = (...parts: unknown[]) => (lastEvent.value = parts.join(" "));
</script>

<template>
  <main class="gallery">
    <h1>Components</h1>
    <p class="gallery-row">
      <a
        class="link"
        href="?view=screen"
      >Full screen</a>
      <a
        class="link"
        href="?theme=dark"
      >Night</a>
      <a
        class="link"
        href="?theme=light"
      >Day</a>
      <a
        class="link"
        href="?"
      >Follow this device</a>
    </p>
    <p class="sub">
      Last event: {{ lastEvent }}
    </p>

    <h2>Pools</h2>
    <PoolList
      :pools="pools"
      @step="(id, delta) => log('step', id, delta)"
      @set="(id, box) => log('set', id, box)"
    />
    <h2>Pool states</h2>
    <PoolList
      :pools="poolStates"
      @step="(id, delta) => log('step', id, delta)"
    />

    <h2>Status strips</h2>
    <StatusStrip
      v-for="(strip, key) in strips"
      :key="key"
      v-bind="strip"
      @action="(id) => log('action', id)"
    />

    <h2>Dock</h2>
    <ScreenDock>
      <template #status>
        <StatusStrip v-bind="strips.changed" />
      </template>
      <button
        type="button"
        class="btn primary"
      >
        Declare a test
      </button>
    </ScreenDock>
    <ScreenDock>
      <p class="dock-note">
        Declaring needs a connection.
      </p>
    </ScreenDock>

    <h2>Reminder slip</h2>
    <ReminderSlip
      v-bind="reminder"
      @answer="(id) => log('answer', id)"
      @later="log('later')"
    />

    <h2>Choices</h2>
    <ChoiceList
      :choices="[...choices, { id: 'unavailable', label: 'Unavailable', disabled: true }]"
      @choose="(id) => log('choose', id)"
    />

    <h2>Ruled list</h2>
    <RuledList
      :items="rules"
      @select="(id) => log('select', id)"
    />

    <h2>Icons and seal</h2>
    <p class="gallery-row">
      <AppIcon
        v-for="name in icons"
        :key="name"
        :name="name"
        :label="name"
      />
    </p>
    <p class="gallery-row">
      <RoleIcon
        role="harm"
        label="Harm"
      />
      <RoleIcon
        role="harm"
        mark="cross"
        label="Harm, cross"
      />
      <RoleIcon
        role="own"
        label="Own"
      />
      <RoleIcon
        role="party"
        label="Party"
      />
      <RoleIcon
        role="gm"
        label="GM"
      />
      <GmSeal />
    </p>

    <h2>Bottom navigation</h2>
    <BottomNav
      :items="nav"
      current="sheet"
      @select="(id) => log('nav', id)"
    />
  </main>
</template>

<style>
.gallery {
  max-width: 30rem;
  margin: 0 auto;
  padding: var(--space-4);
  overflow-wrap: anywhere;
}
.gallery > h2 {
  margin: var(--space-6) 0 var(--space-2);
}
.gallery-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
</style>
