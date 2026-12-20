<script setup lang="ts">
import type { Command, SessionView } from "@hireling/shared";
import { onMounted, ref, useTemplateRef } from "vue";
import { MAX_FACT } from "../adventure";
import { useSession } from "../session";
import { useReaders } from "./facts";
import RevealTo from "./RevealTo.vue";

/** Rewords a fact and says whom it is meant for; with `tell`, also reveals it. */
const { fact, tell = false } = defineProps<{ fact: SessionView["facts"][number]; tell?: boolean }>();
const emit = defineEmits<{ done: [] }>();
const store = useSession();
const { names } = useReaders();

const text = ref(fact.text);
const meant = ref(fact.meant ?? "");
const area = useTemplateRef<HTMLTextAreaElement>("area");

const changes = (value: string): Command[] => [
  ...(value !== fact.text ? [{ type: "fact.edit" as const, fact: fact.id, text: value }] : []),
  ...(meant.value !== (fact.meant ?? "")
    ? [{ type: "fact.meant" as const, fact: fact.id, character: meant.value || null }]
    : []),
];

function send(commands: Command[], done: string, short: string) {
  if (!commands.length) return;
  store.sendAll(commands, { done, short });
  emit("done");
}

function save() {
  const value = text.value.trim();
  if (value && store.online) send(changes(value), "Fact changed", "Fact");
}

function reveal(seats: string[]) {
  const value = text.value.trim();
  if (!value || !store.online) return;
  send([...changes(value), { type: "fact.reveal", fact: fact.id, to: seats }], `Revealed to ${names(seats)}`, "Reveal");
}

onMounted(() => {
  if (tell) area.value?.focus();
});
</script>

<template>
  <form
    class="reveal fact-change"
    @submit.prevent="save"
  >
    <label class="field">
      What they learn
      <textarea
        ref="area"
        v-model="text"
        name="fact-change"
        :rows="tell ? 8 : 3"
        :maxlength="MAX_FACT"
      />
    </label>
    <p
      v-if="fact.to?.length"
      class="sub"
    >
      Players who know it see the new words once their phone is connected.
    </p>
    <label class="field">
      Meant for
      <select
        v-model="meant"
        name="fact-meant"
      >
        <option value="">Nobody in particular</option>
        <option
          v-for="character in store.view?.characters ?? []"
          :key="character.id"
          :value="character.id"
        >{{ character.name }}</option>
      </select>
    </label>
    <button
      type="submit"
      class="btn line"
      :disabled="!store.online || !text.trim()"
    >
      Save the change
    </button>
    <RevealTo
      v-if="tell"
      :known="fact.to"
      :meant="meant || undefined"
      @reveal="reveal"
    />
  </form>
</template>
