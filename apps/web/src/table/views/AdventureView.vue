<script setup lang="ts">
import { computed } from "vue";
import { RouterLink, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import RuledList from "../../components/RuledList.vue";
import { sceneName, setUp } from "../adventure";
import AdventureStatus from "../AdventureStatus.vue";
import TableScreen from "../TableScreen.vue";
import { useGmPeek } from "../gmPeek";
import { useSession } from "../session";
import { useAdventure } from "../useAdventure";

const store = useSession();
const router = useRouter();
const peek = useGmPeek();
const { adventure, problem, load } = useAdventure();

const items = computed(() =>
  (adventure.value?.scenes ?? []).map((scene, index) => {
    // Without the GM seat, what was used is not known.
    const found = peek.value ? undefined : setUp(index, adventure.value?.scenes[index], store.view?.scenes ?? []);
    return {
      id: String(index),
      label: sceneName(scene),
      // An untitled scene is already named by its page.
      hint: [peek.value ? "" : found ? (found.current ? "Running" : "Used") : "Not used yet", scene.title.trim() ? `page ${scene.page}` : ""]
        .filter(Boolean)
        .join(", "),
      ...(found ? { icon: "ok" as const } : {}),
      href: `/adventure/${index}`,
    };
  }),
);

function go(id: string, event: MouseEvent) {
  if (event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  void router.push(`/adventure/${id}`);
}
</script>

<template>
  <TableScreen
    title="Adventure"
    :subtitle="peek ? undefined : 'Only the GM sees this'"
    :anchor-bottom="false"
    wide
  >
    <template #back>
      <RouterLink
        class="iconlink"
        :to="peek?.back ?? '/gm'"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">Back</span>
      </RouterLink>
    </template>

    <p
      v-if="adventure && !adventure.scenes.length"
      class="sub"
    >
      This adventure has no scenes.
    </p>
    <RuledList
      v-else-if="adventure"
      class="adventure-list"
      :items="items"
      @select="go"
    />
    <AdventureStatus
      v-else
      :state="adventure === null ? 'none' : 'waiting'"
      :problem="problem"
      missing="This campaign has no adventure."
      @retry="load"
    />
  </TableScreen>
</template>

<style>
@media (min-width: 53.75em) {
  .adventure-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: var(--space-6);
  }
}
</style>
