<script setup lang="ts">
import { computed } from "vue";
import { RouterLink, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import { focusNextScreen } from "../focus";
import AddNpcForm from "../gm/AddNpcForm.vue";
import { gmScreen } from "../gm/screen";
import TableScreen from "../TableScreen.vue";
import { useSession } from "../session";

const store = useSession();
const router = useRouter();
const scene = computed(() => store.view?.scenes.find((s) => s.current)?.name);

function added() {
  focusNextScreen(router);
  gmScreen.tab = "enemies";
  void router.push("/gm");
}
</script>

<template>
  <TableScreen
    panel
    title="Add enemies"
    :subtitle="scene ? `Scene: ${scene}` : undefined"
    :anchor-bottom="false"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        to="/gm"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">Back</span>
      </RouterLink>
    </template>

    <p
      v-if="!store.online"
      class="sub"
    >
      Adding enemies needs a connection.
    </p>
    <AddNpcForm @added="added" />

    <template #action>
      <button
        type="submit"
        form="npc-add"
        class="btn primary"
        :disabled="!store.online"
      >
        Add to the scene
      </button>
    </template>
  </TableScreen>
</template>
