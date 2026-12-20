<script setup lang="ts">
import type { CharacterPreview, CharacterView, PublicDefinition } from "@hireling/shared";
import { computed, provide } from "vue";
import { withoutRules } from "./add/draft";
import { SHEET_WRITER } from "./build/writer";
import CharacterCard from "./CharacterCard.vue";
import SheetDetails from "./SheetDetails.vue";

/** A character nobody has held yet, as far as it may be read before taking it. */
const { preview, definition } = defineProps<{ preview: CharacterPreview; definition: PublicDefinition }>();

const plain = computed(() => withoutRules(definition));
const refuse = () => Promise.reject(new Error("read only"));
provide(SHEET_WRITER, {
  get definition() {
    return plain.value;
  },
  online: false,
  key: "",
  send: () => false,
  sendAll: () => undefined,
  abilityRule: () => undefined,
  portrait: refuse,
  removePortrait: refuse,
});

const character = computed((): CharacterView => ({ ...preview, seat: null, mine: false, pools: {} }));
const pools = computed(() => [
  ...definition.pools.flatMap(({ id, label }) => {
    const held = preview.pools[id];
    return held ? [{ id, label, max: held.max }] : [];
  }),
  ...Object.entries(preview.pools).flatMap(([id, { label, max }]) => (label ? [{ id, label, max }] : [])),
]);
</script>

<template>
  <div class="preview">
    <CharacterCard
      :name="preview.name"
      :fields="preview.fields"
      :definition="definition"
      :intro="preview.intro"
      :portrait="preview.portrait"
      state="Free"
      icon="dot"
      whole
    />
    <section
      v-if="pools.length"
      class="details open"
      aria-labelledby="preview-pools"
    >
      <h2 id="preview-pools">
        Pools
      </h2>
      <ul>
        <li
          v-for="pool in pools"
          :key="pool.id"
          class="sheet-line"
        >
          <div class="sheet-row">
            <span class="sheet-row-name">{{ pool.label }}</span>
            <span class="sheet-row-value numeral">{{ pool.max }}<span
              class="sheet-row-gap"
              aria-hidden="true"
            /></span>
          </div>
        </li>
      </ul>
    </section>
    <SheetDetails
      :character="character"
      label="Character details"
      :level="2"
      open
      no-card
    />
  </div>
</template>

<style>
.preview {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
</style>
