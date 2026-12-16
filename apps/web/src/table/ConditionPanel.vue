<script setup lang="ts">
import { computed, ref } from "vue";
import ChoiceList from "../components/ChoiceList.vue";
import type { Target } from "@hireling/shared";
import SidePanel from "./SidePanel.vue";
import { useSession } from "./session";
import { conditionName } from "./sheet";

const { targets, title } = defineProps<{ targets: Target[]; title: string }>();
const emit = defineEmits<{ close: [] }>();
const store = useSession();
const text = ref("");

const choices = computed(() =>
  (store.definition?.conditions ?? []).map((c) => ({
    id: c.id,
    label: conditionName(store.definition, { instance: c.id, condition: c.id }),
    disabled: !store.online,
  })),
);

function add(what: { condition: string } | { text: string }) {
  const name = "text" in what ? what.text : conditionName(store.definition, { instance: "", ...what });
  store.sendAll(
    targets.map((target) => ({ type: "condition.add", target, ...what })),
    { done: targets.length > 1 ? `${name} added to ${targets.length}` : `${name} added`, short: name },
  );
  emit("close");
}

function addText() {
  const value = text.value.trim();
  if (value) add({ text: value });
}
</script>

<template>
  <SidePanel
    class="condition-panel"
    :title="title"
    @close="emit('close')"
  >
    <p
      v-if="!store.online"
      class="sub"
    >
      Adding a condition needs a connection.
    </p>
    <ChoiceList
      :choices="choices"
      @choose="(id) => add({ condition: id })"
    />
    <form
      class="inline-form"
      @submit.prevent="addText"
    >
      <label class="field">
        Something else
        <input
          v-model="text"
          maxlength="120"
        >
      </label>
      <button
        type="submit"
        class="btn line"
        :disabled="!store.online || !text.trim()"
      >
        Add it
      </button>
    </form>
  </SidePanel>
</template>

<style>
.inline-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
</style>
