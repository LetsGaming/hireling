<script setup lang="ts">
import type { ShareAudience } from "@hireling/shared";
import { computed } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import AudiencePicker from "../AudiencePicker.vue";
import TableScreen from "../TableScreen.vue";
import { useSession } from "../session";
import { audienceName, people, sectionLabel } from "../sheet";

const store = useSession();
const mine = computed(() => store.view?.characters.find((c) => c.mine));
const others = computed(() => people(store.view));

const sections = computed(() => {
  const definition = store.definition;
  if (!definition || !mine.value) return [];
  return [
    ...(definition.cardFields.some((f) => f.kind === "intro") ? ["intro"] : []),
    ...(definition.attributes.length ? ["attributes"] : []),
    "abilities",
    "items",
    "background",
    ...definition.pools
      .filter((pool) => pool.scope === "entity" && Object.hasOwn(mine.value?.pools ?? {}, pool.id))
      .map((pool) => `pool:${pool.id}`),
  ].map((id) => ({
    id,
    label: sectionLabel(definition, id),
    // The introduction is public until its owner hides it.
    audience: mine.value?.sharing?.[id] ?? (id === "intro" ? "party" : "owner"),
  }));
});

function share(section: string, label: string, audience: ShareAudience) {
  const done =
    audience === "owner" ? `${label} is now only yours` : `${label} shared with ${audienceName(audience, others.value)}`;
  store.send({ type: "share.set", section, audience }, { done, short: `Sharing ${label}` });
}
</script>

<template>
  <TableScreen
    title="What I share"
    :subtitle="store.online ? 'Your name and card are always public.' : 'Changing this needs a connection.'"
    :anchor-bottom="false"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        to="/party"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">Back to the party</span>
      </RouterLink>
    </template>
    <ul class="shares">
      <li
        v-for="section in sections"
        :key="section.id"
      >
        <AudiencePicker
          :model-value="section.audience"
          :people="others"
          :legend="`${section.label}: ${audienceName(section.audience, others)}`"
          :disabled="!store.online"
          @update:model-value="(audience) => share(section.id, section.label, audience)"
        />
      </li>
    </ul>
  </TableScreen>
</template>

<style>
.shares > li {
  padding: var(--space-4) 0;
  border-bottom: 1px solid var(--rule);
}
</style>
