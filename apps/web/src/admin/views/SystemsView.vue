<script setup lang="ts">
import { onMounted, ref } from "vue";
import { RouterLink } from "vue-router";
import LicenceNotice from "../../components/LicenceNotice.vue";
import AdminScreen from "../AdminScreen.vue";
import ProblemNote from "../ProblemNote.vue";
import { adminApi, type BundledSystem, MAX_DEFINITION_BYTES } from "../api";
import { useExplain } from "../explain";
import { focusOn } from "../focus";

const explain = useExplain();
const bundled = ref<BundledSystem[] | null>(null);
const file = ref<File | null>(null);
const problem = ref("");
const done = ref("");
const busy = ref(false);

async function load() {
  problem.value = "";
  try {
    bundled.value = await adminApi.bundledSystems();
  } catch (error) {
    problem.value = explain(error);
  }
}
onMounted(load);

async function act(work: () => Promise<string>) {
  if (busy.value) return;
  busy.value = true;
  problem.value = done.value = "";
  try {
    done.value = await work();
    bundled.value = await adminApi.bundledSystems();
  } catch (error) {
    problem.value = explain(error);
  } finally {
    busy.value = false;
  }
  await focusOn(problem.value ? ".problem" : ".notice");
}

const install = (system: BundledSystem) =>
  act(async () => {
    await adminApi.installBundled(system.id);
    return `${system.name} is installed. You can start a campaign with it.`;
  });

function choose(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null;
  problem.value = done.value = "";
}

async function read(chosen: File): Promise<unknown> {
  if (chosen.size > MAX_DEFINITION_BYTES) throw new Error("The file is too large. The limit is 10 MB.");
  try {
    return JSON.parse(await chosen.text()) as unknown;
  } catch {
    throw new Error("The file is not JSON that can be read.");
  }
}

async function upload() {
  const chosen = file.value;
  if (!chosen) {
    problem.value = "Choose a definition file first.";
    return focusOn(".problem");
  }
  await act(async () => {
    await adminApi.uploadDefinition(await read(chosen));
    return `${chosen.name} is installed. You can start a campaign with it.`;
  });
}
</script>

<template>
  <AdminScreen
    title="Add without a book"
    subtitle="A game as a ready-made file"
    sign-out
  >
    <p
      class="notice"
      role="status"
      tabindex="-1"
    >
      {{ done }}
    </p>
    <ProblemNote v-if="problem">
      <p>{{ problem }}</p>
      <button
        v-if="!bundled"
        type="button"
        class="btn line"
        @click="load"
      >
        Try again
      </button>
    </ProblemNote>
    <p v-if="!bundled && !problem">
      Reading what comes with Hireling.
    </p>

    <section
      v-if="bundled?.length"
      class="part"
    >
      <h2>Try without a book</h2>
      <div
        v-for="system in bundled"
        :key="system.id"
        class="bundled"
      >
        <h3>{{ system.name }}</h3>
        <p v-if="system.installed">
          {{ system.newer ? "Installed. This release has a newer version of it." : "Installed." }}
        </p>
        <button
          v-if="!system.installed || system.newer"
          type="button"
          class="btn primary"
          :disabled="busy"
          @click="install(system)"
        >
          {{ system.newer ? "Install the newer version" : "Install" }}<span class="sr">{{ ` ${system.name}` }}</span>
        </button>
        <LicenceNotice :text="system.attribution" />
      </div>
    </section>

    <form
      v-if="bundled"
      class="form"
      novalidate
      @submit.prevent="upload"
    >
      <h2>Install a definition file</h2>
      <label class="field">
        Definition file
        <input
          type="file"
          name="definition"
          accept="application/json,.json"
          :disabled="busy"
          @change="choose"
        >
        <span class="hint">A JSON file of at most 10 MB. A file for a game you already have adds a new version of it.</span>
      </label>
      <button
        type="submit"
        class="btn line"
        :disabled="busy"
      >
        Install the file
      </button>
    </form>

    <RouterLink
      class="link"
      to="/admin"
    >
      Back to the checklist
    </RouterLink>
  </AdminScreen>
</template>

<style>
.bundled {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
</style>
