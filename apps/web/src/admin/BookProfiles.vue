<script setup lang="ts">
import FileField from "../components/FileField.vue";
import { computed, ref, useTemplateRef, useId } from "vue";
import AppIcon from "../components/AppIcon.vue";
import { adminApi, ApiError, MAX_PROFILE_BYTES, type Profile, profileFault } from "./api";
import { useExplain } from "./explain";
import { focusOn } from "./focus";
import ProblemNote from "./ProblemNote.vue";

const hintId = useId();

const GUIDE = "https://github.com/LetsGaming/hireling/blob/main/docs/writing-a-profile.md";

const { profiles } = defineProps<{ profiles: Profile[] }>();
/** `added` is the id of the profile to choose, `removed` asks only for the list to be read again. */
const emit = defineEmits<{ added: [id: string]; removed: [] }>();
const explain = useExplain();

const own = computed(() => profiles.filter((p) => p.own));
const file = ref<File | null>(null);
const problem = ref("");
const faults = ref<string[]>([]);
const notice = ref("");
const busy = ref(false);
const asking = ref<string | null>(null);

function clear() {
  problem.value = notice.value = "";
  faults.value = [];
}

function choose(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null;
  clear();
}

async function fail(error: unknown) {
  problem.value = explain(error);
  if (error instanceof ApiError) faults.value = (error.problems as unknown[]).map((line) => profileFault(String(line)));
  await focusOn(".book-profiles .problem");
}

const input = useTemplateRef<InstanceType<typeof FileField>>("input");

async function add() {
  if (busy.value) return;
  clear();
  const chosen = file.value;
  problem.value = !chosen ? "Choose a profile file first." : chosen.size > MAX_PROFILE_BYTES ? "A profile is at most 64 KB." : "";
  if (!chosen || problem.value) return focusOn(".book-profiles .problem");
  busy.value = true;
  try {
    const added = await adminApi.addProfile(chosen);
    notice.value = `${added.name} is ready to choose above.`;
    emit("added", added.id);
  } catch (error) {
    await fail(error);
  } finally {
    busy.value = false;
    // A file corrected on disk cannot be sent from the old choice: it has to be chosen again.
    file.value = null;
    input.value?.clear();
  }
}

async function ask(next: string | null, back = "") {
  asking.value = next;
  await focusOn(next ? "[data-confirm-delete]" : `[data-delete="${back}"]`);
}

async function remove(profile: Profile) {
  clear();
  busy.value = true;
  try {
    await adminApi.removeProfile(profile.id);
    notice.value = `${profile.name} is deleted.`;
    asking.value = null;
    emit("removed");
    await focusOn(".book-profiles [role=status]");
  } catch (error) {
    await fail(error);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="part book-profiles">
    <h2>A book that is not listed</h2>
    <p>
      A profile says how a book is laid out. Write one for your book and add it here.
    </p>
    <p>
      <a
        class="link"
        :href="GUIDE"
        target="_blank"
        rel="noopener noreferrer"
      >How to write a profile</a>
    </p>
    <p
      v-if="notice"
      role="status"
      tabindex="-1"
    >
      <AppIcon name="ok" /> {{ notice }}
    </p>
    <ul
      v-if="own.length"
      class="own-profiles"
    >
      <li
        v-for="profile in own"
        :key="profile.id"
      >
        <b>{{ profile.name }}</b>
        <div
          v-if="asking === profile.id"
          class="actions"
        >
          <span>Delete this profile? Books already read stay. This cannot be undone.</span>
          <button
            type="button"
            class="btn destructive"
            :disabled="busy"
            data-confirm-delete
            @click="remove(profile)"
          >
            <AppIcon name="no" />Delete profile
          </button>
          <button
            type="button"
            class="btn line"
            @click="ask(null, profile.id)"
          >
            Keep it
          </button>
        </div>
        <button
          v-else
          type="button"
          class="link harm"
          :data-delete="profile.id"
          @click="ask(profile.id)"
        >
          <AppIcon name="no" />Delete<span class="sr">{{ ` ${profile.name}` }}</span>
        </button>
      </li>
    </ul>
    <form
      class="form"
      novalidate
      @submit.prevent="add"
    >
      <label class="field">
        Profile file
        <FileField
          ref="input"
          name="profile-file"
          accept=".yaml,.yml"
          :chosen="file?.name"
          :aria-invalid="problem ? true : undefined"
          :aria-describedby="hintId"
          @change="choose"
        />
        <span
          :id="hintId"
          class="hint"
          aria-hidden="true"
        >A YAML file of at most 64 KB. A file with the same id replaces the earlier one.</span>
      </label>
      <ProblemNote v-if="problem">
        <p>{{ problem }}</p>
        <ul v-if="faults.length">
          <li
            v-for="fault in faults"
            :key="fault"
          >
            {{ fault }}
          </li>
        </ul>
        <a
          v-if="faults.length"
          class="link"
          :href="GUIDE"
          target="_blank"
          rel="noopener noreferrer"
        >How to write a profile</a>
      </ProblemNote>
      <button
        type="submit"
        class="btn line"
        :disabled="busy"
      >
        Add the profile
      </button>
    </form>
  </section>
</template>

<style>
.own-profiles {
  align-self: stretch;
}
.own-profiles > li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
}
.book-profiles li {
  overflow-wrap: anywhere;
}
</style>
