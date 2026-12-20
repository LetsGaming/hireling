<script setup lang="ts">
import { computed } from "vue";
import AppIcon from "../components/AppIcon.vue";
import { factText, type Passage, tooLong } from "./adventure";
import { useSession } from "./session";

/** An adventure's own text, for the GM to read. None of it can be revealed until it is made a fact. */
const { passages } = defineProps<{ passages: Passage[] }>();
const store = useSession();

const shown = computed(() => {
  const held = new Set((store.view?.facts ?? []).map((fact) => fact.text));
  return passages.map((passage) => ({
    ...passage,
    name: passage.title.trim() || "Untitled passage",
    fact: factText(passage),
    made: held.has(factText(passage)),
    long: tooLong(passage),
  }));
});

/** The last one made, so that a second tap before the server answers does not make it twice. */
let last = { text: "", at: 0 };

function make(text: string) {
  if (!text || (last.text === text && Date.now() - last.at < 2000)) return;
  last = { text, at: Date.now() };
  store.send({ type: "fact.add", text, to: [] }, { done: "Fact saved, nobody sees it", short: "Fact" });
}
</script>

<template>
  <div class="passages">
    <details
      v-for="(passage, at) in shown"
      :key="at"
      class="details passage"
    >
      <summary>{{ passage.name }}</summary>
      <p class="book-text">
        {{ passage.text }}
      </p>
      <p
        v-if="passage.long"
        class="sub"
      >
        Too long for one fact: only the start is taken.
      </p>
      <p v-if="passage.made">
        <span class="tag tone-ok"><AppIcon
          name="ok"
          :size="16"
        />Already a fact</span>
      </p>
      <button
        v-else
        type="button"
        class="btn line"
        :aria-label="`Make a fact: ${passage.name}`"
        :disabled="!store.online || !passage.fact"
        @click="make(passage.fact)"
      >
        Make a fact
      </button>
    </details>
  </div>
</template>

<style>
.passages {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  overflow-wrap: anywhere;
}
.passage .book-text {
  white-space: pre-line;
}
</style>
