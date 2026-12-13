<script setup lang="ts">
import type { AbilityRuleView, Trigger } from "@hireling/shared";
import { computed, ref } from "vue";
import TriggerForm from "./TriggerForm.vue";
import { useSession } from "./session";
import { gmOnlyRule, SCOPES, whenName } from "./triggers";

/** How loud one ability's reminders are, and when it applies. */
const { rule, label } = defineProps<{ rule: AbilityRuleView; label: string }>();
const store = useSession();

const SETTINGS = [
  { id: "always", label: "Always" },
  { id: "quiet", label: "Quiet, listed only" },
  { id: "off", label: "Off" },
] as const;
const MAX_RULES = 12;

/** The rule being edited by its index, or -1 for a new one. */
const editing = ref<number | null>(null);
const gm = computed(() => store.view?.me.kind === "gm");
/** The list is saved whole, so one rule of the GM's locks it for a player. */
const locked = computed(() => !gm.value && rule.triggers.some(gmOnlyRule));

function setting(value: AbilityRuleView["setting"]) {
  const word = SETTINGS.find((s) => s.id === value)?.label ?? value;
  store.send(
    { type: "reminder.setting", character: rule.character, ability: rule.ability, setting: value },
    { done: `${label}: ${word}`, short: label },
  );
}

function write(triggers: Trigger[], done: string) {
  return store.send({ type: "triggers.set", ability: rule.ability, triggers }, { done, short: label });
}

function save(trigger: Trigger) {
  const at = editing.value ?? -1;
  const next = at < 0 ? [...rule.triggers, trigger] : rule.triggers.map((t, i) => (i === at ? trigger : t));
  if (write(next, `${label}: rule saved`)) editing.value = null;
}

function remove(index: number) {
  write(
    rule.triggers.filter((_, i) => i !== index),
    `${label}: rule removed`,
  );
}

const scopeName = ({ scope }: Trigger) =>
  scope.kind === "ally-aura"
    ? `Within ${scope.range} ${scope.unit}`
    : (SCOPES.find((s) => s.id === scope.kind)?.label ?? "");
</script>

<template>
  <div class="rules">
    <label class="field">
      <span>Reminders<span class="sr">{{ ` for ${label}` }}</span></span>
      <select
        class="setting-pick"
        :value="rule.setting"
        :disabled="!store.online"
        @change="setting(($event.target as HTMLSelectElement).value as AbilityRuleView['setting'])"
      >
        <option
          v-for="option in SETTINGS"
          :key="option.id"
          :value="option.id"
        >{{ option.label }}</option>
      </select>
    </label>
    <ul v-if="rule.triggers.length">
      <li
        v-for="(trigger, index) in rule.triggers"
        :key="index"
        class="rule"
      >
        <p><b>{{ whenName(store.definition, trigger) }}</b>. {{ scopeName(trigger) }}.</p>
        <p>{{ trigger.text }}</p>
        <div
          v-if="!locked"
          class="actions"
        >
          <button
            type="button"
            class="link"
            :disabled="!store.online"
            @click="editing = index"
          >
            Edit<span class="sr">{{ ` rule ${index + 1} of ${label}` }}</span>
          </button>
          <button
            type="button"
            class="link"
            :disabled="!store.online"
            @click="remove(index)"
          >
            Remove<span class="sr">{{ ` rule ${index + 1} of ${label}` }}</span>
          </button>
        </div>
      </li>
    </ul>
    <p
      v-if="locked"
      class="sub"
    >
      A rule here answers to another character's values. Only the GM can change these rules.
    </p>
    <TriggerForm
      v-else-if="editing !== null && store.definition"
      :key="editing"
      :definition="store.definition"
      :ability="label"
      :trigger="rule.triggers[editing]"
      @save="save"
      @cancel="editing = null"
    />
    <button
      v-else-if="rule.triggers.length < MAX_RULES && store.definition?.testCategories.length"
      type="button"
      class="btn line add-rule"
      :disabled="!store.online"
      @click="editing = -1"
    >
      Add a rule<span class="sr">{{ ` to ${label}` }}</span>
    </button>
  </div>
</template>

<style>
.rules {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.rule {
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
</style>
