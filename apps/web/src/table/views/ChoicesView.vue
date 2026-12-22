<script setup lang="ts">
import { computed, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import ChoiceBlock from "../ChoiceBlock.vue";
import GoalPick from "../GoalPick.vue";
import TableScreen from "../TableScreen.vue";
import { useSession } from "../session";
import { choiceBlocks, openChoices, picksGoal, withoutOptionText } from "../sheet";

/** The options of one's own sheet, and the picking. */
const store = useSession();
const character = computed(() => store.view?.characters.find((c) => c.mine));
const blocks = computed(() => choiceBlocks(character.value));

const router = useRouter();
/** Just taken: the choices come first, or not at all when the sheet leaves none open. */
const first = useRoute().query["first"] === "1";
if (first) {
  // Decided once, on the sheet as it first arrives.
  // Which block holds goals is the definition's to say.
  const stop = watch(
    () => (store.definition ? character.value : undefined),
    (mine) => {
      if (!mine) return;
      stop();
      if (!openChoices(store.definition, mine)) void router.replace("/play");
    },
  );
}

function keep(index: number, choices: { text: string; kept: boolean }[]) {
  const id = character.value?.id;
  if (!id) return;
  const sections = withoutOptionText(
    (character.value?.background ?? []).map((part, at) => (at === index ? { ...part, choices } : part)),
  );
  store.send({ type: "character.background", character: id, sections }, { done: "Choice saved", short: "Choice" });
}
</script>

<template>
  <TableScreen
    panel
    title="Choices"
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

    <p
      v-if="!blocks.length"
      class="table-notice"
    >
      This sheet has nothing to choose.
    </p>
    <template v-else>
      <section
        data-part="pickers"
        class="section pickers"
        aria-labelledby="options"
      >
        <h2 id="options">
          Options
        </h2>
        <p
          v-if="!store.online"
          class="sub"
        >
          Changing this needs a connection.
        </p>
        <div
          v-for="{ part, index, choices } in blocks"
          :key="index"
        >
          <GoalPick
            v-if="character && picksGoal(store.definition, character, part)"
            :heading="part.heading"
            :choices="choices"
            :note="part.note"
            :character="character"
          />
          <ChoiceBlock
            v-else
            :heading="part.heading"
            :choices="choices"
            :choose="part.choose ?? 0"
            :most="part.most"
            :note="part.note"
            :disabled="!store.online"
            @change="(next) => keep(index, next)"
          />
          <p
            v-if="store.view?.hasGm"
            class="sub"
          >
            {{ part.gmHidden ? "The GM does not read this." : "The GM reads what you pick, not the rest." }}
          </p>
        </div>
      </section>
    </template>
    <template
      v-if="first && character"
      #action
    >
      <RouterLink
        class="btn line"
        to="/play"
      >
        {{ openChoices(store.definition, character) ? "Skip for now" : "Continue to the sheet" }}
      </RouterLink>
    </template>
  </TableScreen>
</template>

<style>
.pickers {
  gap: var(--space-4);
  overflow-wrap: anywhere;
}
</style>
