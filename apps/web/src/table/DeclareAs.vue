<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { testIds } from "./adventure";
import { useSession } from "./session";
import { skillsOf } from "./sheet";

/** A test of an adventure whose names the rulebook does not have: the GM says which of its tests it is. */
const { category, skill } = defineProps<{ category: string; skill?: string | undefined; disabled: boolean }>();
const emit = defineEmits<{ declare: [ids: { test: string; skill?: string }] }>();
const store = useSession();

const test = ref("");
const used = ref("");
const skills = computed(() => skillsOf(store.definition));
const picksSkill = computed(
  () => Boolean(store.definition?.testCategories.find((c) => c.id === test.value)?.picksSkill) && skills.value.length > 0,
);

// A name the book and the rulebook share is filled in; the definition may arrive after the screen.
watch(
  () => store.definition,
  (definition) => {
    test.value ||= testIds(definition, { category })?.test ?? "";
    used.value ||= skills.value.find((s) => s.id === skill || s.label.toLowerCase() === skill?.toLowerCase())?.id ?? "";
  },
  { immediate: true },
);

function declare() {
  emit("declare", { test: test.value, ...(picksSkill.value ? { skill: used.value } : {}) });
}
</script>

<template>
  <div class="declare-as">
    <label class="field">
      Test type
      <select
        v-model="test"
        name="test-type"
      >
        <option value="">Pick one</option>
        <option
          v-for="item in store.definition?.testCategories"
          :key="item.id"
          :value="item.id"
        >{{ item.label }}</option>
      </select>
    </label>
    <label
      v-if="picksSkill"
      class="field"
    >
      Skill
      <select
        v-model="used"
        name="test-skill"
      >
        <option value="">Pick one</option>
        <option
          v-for="item in skills"
          :key="item.id"
          :value="item.id"
        >{{ item.label }}</option>
      </select>
    </label>
    <button
      type="button"
      class="btn line"
      :disabled="disabled || !test || (picksSkill && !used)"
      @click="declare"
    >
      Declare<span class="sr">{{ ` ${[category, skill].filter(Boolean).join(", ")}` }}</span>
    </button>
  </div>
</template>

<style>
.declare-as {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2);
}
.declare-as .field {
  flex: 1 1 8rem;
  min-width: 0;
}
</style>
