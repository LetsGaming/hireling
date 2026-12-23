<script setup lang="ts">
import type { PublicDefinition } from "@hireling/shared";
import { computed } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import RoleIcon from "../../components/RoleIcon.vue";
import { poolShade } from "../pools";
import { TOUCH_ONLY, useMedia } from "../media";
import { device } from "../device";
import { useSession } from "../session";
import TableScreen from "../TableScreen.vue";

const store = useSession();
type Pool = PublicDefinition["pools"][number];
const gm = computed(() => store.view?.me.kind === "gm");

const touch = useMedia(TOUCH_ONLY);

/** In the sheet's own word for what a pool counts. */
function means({ role, valueWord, start }: Pool): string {
  if (role === "harm") return `Counts what is ${valueWord}. More filled boxes is worse.`;
  if (role === "party") return `Shared by the whole table. The number is what is ${valueWord}.`;
  if (role === "gm") return `The GM's own. The number is what is ${valueWord}.`;
  return start === "empty"
    ? `Yours. The number is what you have ${valueWord}.`
    : `Yours to spend. The number is what is ${valueWord}.`;
}
/** The system names its pools; this only says what the shape of each stands for. */
const pools = computed(() =>
  (store.definition?.pools ?? []).filter((pool) => gm.value || pool.role !== "gm"),
);
const limits = computed(() => pools.value.some((pool) => pool.thresholds?.length));

const TASKS: Record<"player" | "gm", { title: string; lines: string[] }[]> = {
  player: [
    {
      title: "Tests and reminders",
      lines: [
        "Declare a test, roll your dice at the table, then tap how it went.",
        "A reminder appears when something on your sheet may apply. Answer it, or leave it for later: Open, beside the last change, brings it back.",
        "Set how loud each reminder is under Change the sheet, with your abilities.",
      ],
    },
    {
      title: "Sharing",
      lines: [
        "Your name and card are always public. Party, then What I share, decides who sees the rest.",
        "A journal note reaches only those you pick when you write it.",
      ],
    },
    {
      title: "PIN and another phone",
      lines: [
        "Set a PIN in Settings. The admin can reset a forgotten one.",
        "To move, join with the room code on the other phone and pick your character.",
      ],
    },
  ],
  gm: [
    {
      title: "Tests",
      lines: [
        "Declare a test: pick who takes it, then the test, and its skill where it takes one.",
        "They roll their dice at the table and tap how it went. A laptop shows the tests still open under the scene. On a phone, Tools lists and counts them.",
      ],
    },
    {
      title: "Players",
      lines: [
        "Invite players shows the room code and its QR code on a screen of its own. Nothing of the table is on it, so you can turn it to the players.",
        "A character says Not connected while its player's phone is away.",
      ],
    },
    {
      title: "Scenes, zones and the adventure",
      lines: [
        "Open or add a scene on the Scene card. Zones say who is near whom, and players see their names.",
        "Where an adventure was uploaded, Adventure on the Scene card opens its scenes. Only you see them.",
        "To make a fact from the adventure's text, open a passage there and tap Make a fact. Nobody sees it until you reveal it.",
      ],
    },
    {
      title: "Hiding and revealing",
      lines: [
        "Each enemy says Hidden or Players see it. Tap that to change it. Players never see its numbers.",
        "Under Tools, Reveal facts: tick who learns it now, or tick nobody to keep it for later.",
      ],
    },
    {
      title: "Another GM or another phone",
      lines: ["Tell them the GM password. They join the campaign, tap I run this game and enter it."],
    },
  ],
};
const BOTH = [
  {
    title: "Without a connection",
    lines: [
      "Your own pools and your notes are kept and sent once the phone is back. Tests, conditions and other changes need a connection.",
    ],
  },
  {
    title: "A paused session",
    lines: ["Nothing is reset, and changes can still be made. The GM resumes it from Menu. Without a GM, anyone can."],
  },
];
const tasks = computed(() => [...TASKS[gm.value ? "gm" : "player"], ...BOTH]);
</script>

<template>
  <TableScreen
    panel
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
      data-part="symbols"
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
          :class="[`role-${pool.role}`, { 'shade-2': poolShade(pools, pool.id) === 2 }]"
        >
          <RoleIcon
            :role="pool.role"
            :mark="pool.mark"
          />
          <span><b>{{ pool.label }}</b><span class="sub">{{ means(pool) }}</span></span>
        </li>
      </ul>
      <ul class="help-key">
        <li>
          <span class="condition" />
          <span><b>Condition</b><span class="sub">Something that is on somebody for now.</span></span>
        </li>
        <li v-if="gm">
          <AppIcon
            name="gm"
            class="tone-gm"
          />
          <span><b>GM only</b><span class="sub">Players never see what carries this mark.</span></span>
        </li>
        <li v-else>
          <span class="help-slip"><AppIcon name="note" /></span>
          <span><b>Reminder</b><span class="sub">A yellow slip: something on your sheet may apply.</span></span>
        </li>
      </ul>
      <p v-if="limits">
        A line after a box marks a limit. Past it, a note under the pool says what it means.
      </p>
    </section>

    <section
      data-part="actions"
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
      v-for="(task, at) in tasks"
      :key="task.title"
      data-part="tasks"
      class="section"
      :aria-labelledby="`help-task-${at}`"
    >
      <h2 :id="`help-task-${at}`">
        {{ task.title }}
      </h2>
      <ul class="help-list">
        <li
          v-for="line in task.lines"
          :key="line"
        >
          {{ line }}
        </li>
      </ul>
    </section>

    <section
      v-if="!touch"
      data-part="keys"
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
            D declares a test, A adds enemies, 1 to 3 change the tab where the table has tabs.
          </li>
          <li>With enemies ticked, 1 to 5 set the amount and Enter hurts them.</li>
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
.help-key li[class*="role-"] .icon {
  color: var(--role);
}
.help-key li > .condition {
  flex-direction: row;
  justify-content: center;
  width: 1.25rem;
}
.help-key .condition::before {
  margin: 0;
}
.help-slip {
  display: inline-flex;
  padding: 2px;
  background: var(--note);
  color: var(--on-note);
  border: 1px solid var(--on-note);
  border-radius: var(--radius-control);
}
.help-key .help-slip .icon {
  color: inherit;
}
.help-list li {
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
</style>
