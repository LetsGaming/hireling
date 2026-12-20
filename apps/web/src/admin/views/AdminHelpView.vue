<script setup lang="ts">
import AdminScreen from "../AdminScreen.vue";

const GUIDE = "https://github.com/LetsGaming/hireling/blob/main/docs/setup.md";

const PARTS: { title: string; lines: string[] }[] = [
  {
    title: "From an empty server to a game",
    lines: [
      "Follow the checklist from top to bottom. Each step says what is still missing.",
      "A rulebook is read from a PDF you own. Check what was read, then install it.",
      "A campaign has a room code. Players join with it, or with its QR code.",
      "An adventure and filled-in character sheets are optional uploads.",
    ],
  },
  {
    title: "People",
    lines: [
      "An invite code lets someone start a campaign of their own. Unused codes can be revoked.",
      "Each campaign has a GM password. Whoever has it can prepare and run that campaign on any phone.",
      "A forgotten GM password is replaced on the campaign's page.",
      "A lost phone: open the campaign and free the seat. The character stays. Anyone with the room code can then take it and read its notes.",
      "A forgotten PIN is reset on the campaign's page.",
    ],
  },
  {
    title: "Keeping the server",
    lines: [
      "Back up before every upgrade. A backup holds password hashes and the text of your books, so keep it private.",
      "Change the admin password in the menu. A forgotten one is reset from the server's own shell.",
      "Use HTTPS for anything but a trial: offline use and installing the app need it.",
    ],
  },
];
</script>

<template>
  <AdminScreen
    title="Help"
    sign-out
  >
    <section
      v-for="(part, at) in PARTS"
      :key="part.title"
      :aria-labelledby="`admin-help-${at}`"
    >
      <h2 :id="`admin-help-${at}`">
        {{ part.title }}
      </h2>
      <ul class="admin-help">
        <li
          v-for="line in part.lines"
          :key="line"
        >
          {{ line }}
        </li>
      </ul>
    </section>
    <p>
      <a
        class="link"
        :href="GUIDE"
        target="_blank"
        rel="noopener noreferrer"
      >Setup guide: install, settings, backup and upgrade</a>
    </p>
  </AdminScreen>
</template>

<style>
.admin-help li {
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
</style>
