<script setup lang="ts">
import { computed, ref, watch } from "vue";
import AppIcon from "../components/AppIcon.vue";
import { factText, type Passage, tooLong } from "./adventure";
import FactEditor from "./gm/FactEditor.vue";
import { useGmPeek } from "./gmPeek";
import { useSession } from "./session";

/** An adventure's own text, for the GM to read. None of it can be revealed until it is made a fact. */
const { passages } = defineProps<{ passages: Passage[] }>();
const store = useSession();
const peek = useGmPeek();

/** A trimmed fact is still its passage's; a few words typed by hand are not. */
const MIN_PART = 20;

const shown = computed(() => {
  const held = (store.view?.facts ?? []).map((fact) => fact.text);
  const has = (whole: string) => held.some((t) => t === whole || (t.length >= MIN_PART && whole.includes(t)));
  return passages.map((passage) => ({
    ...passage,
    name: passage.title.trim() || "Untitled passage",
    fact: factText(passage),
    made: has(factText(passage)),
    long: tooLong(passage),
  }));
});

/** The last one made, so that a second tap before the server answers does not make it twice. */
let last = { text: "", at: 0 };

/** The fact just made: awaited from the server, then open for trimming under its passage. */
const awaited = ref<{ at: number; text: string; before: Set<string> }>();
const opened = ref<{ at: number; id: string }>();
const editing = computed(() => store.view?.facts.find((fact) => fact.id === opened.value?.id));

function make(at: number, text: string) {
  if (!text || (last.text === text && Date.now() - last.at < 2000)) return;
  last = { text, at: Date.now() };
  const before = new Set((store.view?.facts ?? []).map((fact) => fact.id));
  const sent = store.send({ type: "fact.add", text, to: [] }, { done: "Fact saved, nobody sees it", short: "Fact" });
  if (sent) awaited.value = { at, text, before };
}

watch(
  () => store.view?.facts,
  (facts) => {
    const wanted = awaited.value;
    const made = wanted && facts?.find((fact) => fact.text === wanted.text && !wanted.before.has(fact.id));
    if (!made) return;
    opened.value = { at: wanted.at, id: made.id };
    awaited.value = undefined;
  },
);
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
      <template v-if="peek" />
      <template v-else-if="opened?.at === at && editing">
        <p class="sub">
          Saved, nobody sees it yet. Trim it to what they learn.
        </p>
        <FactEditor
          :key="editing.id"
          :fact="editing"
          tell
          @done="opened = undefined"
        />
        <button
          type="button"
          class="link"
          @click="opened = undefined"
        >
          Close<span class="sr"> the fact of {{ passage.name }}</span>
        </button>
      </template>
      <p v-else-if="passage.made">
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
        @click="make(at, passage.fact)"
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
