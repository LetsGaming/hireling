<script setup lang="ts">
import { computed } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import SheetDetails from "../SheetDetails.vue";
import TableScreen from "../TableScreen.vue";
import { useSession } from "../session";
import { choiceBlocks } from "../sheet";

/** Everything written on the reader's own sheet that is not a pool or a condition. */
const store = useSession();
const character = computed(() => store.view?.characters.find((c) => c.mine));
</script>

<template>
  <TableScreen
    panel
    title="Skills and gear"
    :subtitle="character?.name"
    :anchor-bottom="false"
  >
    <template #back>
      <RouterLink
        class="iconlink"
        to="/play"
      >
        <AppIcon
          name="back"
          :size="24"
        /><span class="sr">Back to sheet</span>
      </RouterLink>
    </template>

    <SheetDetails
      v-if="character"
      :character="character"
      label="Character details"
      :level="2"
      open
    />
    <template
      v-if="character"
      #action
    >
      <div class="sheet-actions">
        <RouterLink
          v-if="choiceBlocks(character).length"
          class="btn line"
          to="/choices"
        >
          Choices
        </RouterLink>
        <RouterLink
          class="btn line"
          to="/edit?from=character"
        >
          Change the sheet
        </RouterLink>
      </div>
    </template>
  </TableScreen>
</template>
