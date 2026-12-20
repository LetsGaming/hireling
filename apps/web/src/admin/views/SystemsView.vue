<script setup lang="ts">
import FileField from "../../components/FileField.vue";
import { onMounted, ref, useId } from "vue";
import { RouterLink } from "vue-router";
import LicenceNotice from "../../components/LicenceNotice.vue";
import AdminScreen from "../AdminScreen.vue";
import ProblemNote from "../ProblemNote.vue";
import { adminApi, type BundledSystem, fileRefused, MAX_DEFINITION_BYTES } from "../api";
import { useExplain } from "../explain";
import { focusOn } from "../focus";

const hintId = useId();

const explain = useExplain();
const bundled = ref<BundledSystem[] | null>(null);
const file = ref<File | null>(null);
const problem = ref("");
/** What is wrong with the chosen file, said at its field. */
const fileProblem = ref("");
const fileProblemId = useId();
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
  problem.value = done.value = fileProblem.value = "";
  try {
    done.value = await work();
    bundled.value = await adminApi.bundledSystems();
  } catch (error) {
    if (error instanceof FileFault || fileRefused(error)) fileProblem.value = explain(error);
    else problem.value = explain(error);
  } finally {
    busy.value = false;
  }
  await focusOn(fileProblem.value ? "input[name=definition]" : problem.value ? ".problem" : ".notice");
}

const install = (system: BundledSystem) =>
  act(async () => {
    await adminApi.installBundled(system.id);
    return `${system.name} is installed. You can start a campaign with it.`;
  });

function choose(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null;
  problem.value = done.value = fileProblem.value = "";
}

/** A fault found here, before the file is sent. */
class FileFault extends Error {}

async function read(chosen: File): Promise<unknown> {
  if (chosen.size > MAX_DEFINITION_BYTES) throw new FileFault("The file is too large. The limit is 10 MB.");
  try {
    return JSON.parse(await chosen.text()) as unknown;
  } catch {
    throw new FileFault("The file is not JSON that can be read.");
  }
}

async function upload() {
  const chosen = file.value;
  if (!chosen) {
    fileProblem.value = "Choose a rulebook file first.";
    return focusOn("input[name=definition]");
  }
  await act(async () => {
    await adminApi.uploadDefinition(await read(chosen));
    return `${chosen.name} is installed. You can start a campaign with it.`;
  });
}
</script>

<template>
  <AdminScreen
    title="Try without a book"
    subtitle="A rulebook as a ready-made file"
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
      Loading.
    </p>

    <section
      v-if="bundled?.length"
      data-part="bundled"
      class="part"
    >
      <h2>Ready-made rulebooks</h2>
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
      <h2>Install a rulebook file</h2>
      <label class="field">
        Rulebook file
        <FileField
          name="definition"
          accept="application/json,.json"
          :disabled="busy"
          :chosen="file?.name"
          :aria-invalid="fileProblem ? true : undefined"
          :aria-describedby="fileProblem ? `${fileProblemId} ${hintId}` : hintId"
          @change="choose"
        />
        <span
          :id="hintId"
          class="hint"
          aria-hidden="true"
        >A JSON file of at most 10 MB. A file for a rulebook you already have adds a new version of it.</span>
      </label>
      <p
        v-if="fileProblem"
        :id="fileProblemId"
        class="field-problem"
        role="alert"
      >
        {{ fileProblem }}
      </p>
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
.bundled + .bundled {
  padding-top: var(--space-4);
  border-top: 1px solid var(--rule);
}
</style>
