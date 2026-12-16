<script setup lang="ts">
import { computed } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import ChoiceBlock from "../ChoiceBlock.vue";
import TableScreen from "../TableScreen.vue";
import { useSession } from "../session";
import { choiceBlocks } from "../sheet";

/** The options of one's own sheet: what is picked, and the picking. */
const store = useSession();
const character = computed(() => store.view?.characters.find((c) => c.mine));
const blocks = computed(() => choiceBlocks(character.value));

function keep(index: number, choices: { text: string; kept: boolean }[]) {
  const id = character.value?.id;
  if (!id) return;
  const sections = (character.value?.background ?? []).map((part, at) => (at === index ? { ...part, choices } : part));
  store.send({ type: "character.background", character: id, sections }, { done: "Choice saved", short: "Choice" });
}
</script>

<template>
  <TableScreen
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
        data-part="picked"
        class="section picked"
        aria-labelledby="picked"
      >
        <h2 id="picked">
          Picked
        </h2>
        <div
          v-for="{ part, index, choices } in blocks"
          :key="index"
        >
          <h3>{{ part.heading }}</h3>
          <ul v-if="choices.some((choice) => choice.kept)">
            <li
              v-for="choice in choices.filter((c) => c.kept)"
              :key="choice.text"
              class="written"
            >
              {{ choice.text }}
            </li>
          </ul>
          <p
            v-else
            class="sub"
          >
            Nothing picked yet.
          </p>
        </div>
      </section>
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
          <ChoiceBlock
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
  </TableScreen>
</template>

<style>
.picked,
.pickers {
  gap: var(--space-4);
  overflow-wrap: anywhere;
}
.picked li {
  padding: var(--space-1) 0;
  border-bottom: 1px solid var(--rule);
}
</style>
