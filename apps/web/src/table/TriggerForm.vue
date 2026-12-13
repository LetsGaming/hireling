<script setup lang="ts">
import type { PublicDefinition, Trigger } from "@hireling/shared";
import { computed, reactive, ref, watch } from "vue";
import { useSession } from "./session";
import { draftOf, gmOnlyRule, SCOPES, triggerOf } from "./triggers";

const { definition, trigger = undefined, ability } = defineProps<{
  definition: PublicDefinition;
  trigger?: Trigger | undefined;
  ability: string;
}>();
const emit = defineEmits<{ save: [trigger: Trigger]; cancel: [] }>();
const store = useSession();

const gm = computed(() => store.view?.me.kind === "gm");
const draft = reactive(draftOf(definition, trigger));
const missing = ref("");

const own = computed(() => definition.pools.filter((p) => p.scope === "entity"));
/** Only the GM may tie a rule that reaches others to anyone else's values. */
const open = computed(() => gm.value || draft.scope === "self");
const keyword = computed(() => draft.only.startsWith("keyword:"));
/** The moments a test offers, and the one an older rule already uses. */
const moments = (test: PublicDefinition["testCategories"][number]) =>
  (["declared", "passed", "failed"] as const).filter(
    (on) => on === "declared" || test.outcomes.includes(on) || draft.when === `test:${test.id}:${on}`,
  );
const limits = computed(() => (open.value ? own.value.filter((p) => p.thresholds?.length) : []));

watch(
  () => [draft.scope, draft.only],
  () => {
    if (open.value) return;
    // A keyword is on the public card, so anyone may ask for the tester's.
    if (!keyword.value) draft.subject = "owner";
    if (draft.when.startsWith("limit:")) draft.when = draftOf(definition).when;
  },
);

function save() {
  const result = triggerOf(draft);
  if (typeof result === "string") missing.value = result;
  else if (!gm.value && gmOnlyRule(result)) missing.value = "Only the GM may tie this to another character's values.";
  else emit("save", result);
}
</script>

<template>
  <form
    class="form rule-form"
    :aria-label="`Reminder rule for ${ability}`"
    novalidate
    @submit.prevent="save"
  >
    <label class="field">
      When
      <select
        v-model="draft.when"
        name="when"
      >
        <template
          v-for="test in definition.testCategories"
          :key="test.id"
        >
          <option
            v-for="on in moments(test)"
            :key="on"
            :value="`test:${test.id}:${on}`"
          >{{ test.label }} {{ on }}</option>
        </template>
        <option
          v-for="pool in limits"
          :key="pool.id"
          :value="`limit:${pool.id}`"
        >{{ pool.label }} goes above its limit</option>
      </select>
    </label>
    <label class="field">
      What it says
      <textarea
        v-model="draft.text"
        name="text"
        rows="2"
        maxlength="500"
      />
    </label>
    <label class="field">
      Whose tests
      <select
        v-model="draft.scope"
        name="scope"
      >
        <option
          v-for="scope in SCOPES"
          :key="scope.id"
          :value="scope.id"
        >{{ scope.label }}</option>
      </select>
    </label>
    <div
      v-if="draft.scope === 'ally-aura'"
      class="pair"
    >
      <label class="field">
        Range
        <input
          v-model="draft.range"
          name="range"
          type="number"
          inputmode="decimal"
          min="0"
          step="any"
        >
      </label>
      <label class="field">
        Unit
        <input
          v-model="draft.unit"
          name="unit"
          maxlength="20"
        >
      </label>
    </div>
    <label class="check">
      <input
        v-model="draft.offer"
        name="offer"
        type="checkbox"
        class="tick"
      >
      Offer to do it, not only a note
    </label>
    <div
      v-if="draft.offer"
      class="pair"
    >
      <label class="field">
        Costs
        <select
          v-model="draft.costPool"
          name="cost-pool"
        >
          <option value="">Nothing</option>
          <option
            v-for="pool in own"
            :key="pool.id"
            :value="pool.id"
          >{{ pool.label }}</option>
        </select>
      </label>
      <label
        v-if="draft.costPool"
        class="field"
      >
        How much
        <input
          v-model="draft.costAmount"
          name="cost-amount"
          type="number"
          inputmode="numeric"
          min="1"
        >
      </label>
    </div>
    <label class="field">
      Only when
      <select
        v-model="draft.only"
        name="only"
      >
        <option value="">Always</option>
        <option
          v-if="draft.kept"
          value="keep"
        >The condition it has now</option>
        <option
          v-for="pool in own"
          :key="pool.id"
          :value="`pool:${pool.id}`"
        >{{ pool.label }} is</option>
        <option
          v-for="attribute in definition.attributes"
          :key="attribute.id"
          :value="`attribute:${attribute.id}`"
        >{{ attribute.label }} is</option>
        <option
          v-for="word in definition.keywords"
          :key="word.id"
          :value="`keyword:${word.id}`"
        >Has {{ word.label }}</option>
      </select>
    </label>
    <div
      v-if="draft.only && draft.only !== 'keep'"
      class="pair"
    >
      <label
        v-if="open || keyword"
        class="field"
      >
        Of
        <select
          v-model="draft.subject"
          name="subject"
        >
          <option value="owner">This character</option>
          <option value="actor">Whoever is testing</option>
        </select>
      </label>
      <label
        v-if="!keyword"
        class="field"
      >
        Compare
        <select
          v-model="draft.bound"
          name="bound"
        >
          <option value="atLeast">At least</option>
          <option value="atMost">At most</option>
        </select>
      </label>
      <label
        v-if="!keyword"
        class="field"
      >
        Number
        <input
          v-model="draft.value"
          name="value"
          type="number"
          inputmode="numeric"
        >
      </label>
    </div>
    <p
      role="alert"
      class="missing"
    >
      {{ missing }}
    </p>
    <div class="actions">
      <button
        type="submit"
        class="btn primary"
        :disabled="!store.online"
      >
        Save the rule
      </button>
      <button
        type="button"
        class="btn line"
        @click="emit('cancel')"
      >
        Cancel
      </button>
    </div>
  </form>
</template>

<style>
.rule-form {
  min-width: 0;
  padding: var(--space-3);
  border: 2px solid var(--rule-strong);
  border-radius: var(--radius-sheet);
}
.pair {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.pair .field {
  flex: 1 1 7rem;
}
.missing:empty {
  display: none;
}
</style>
