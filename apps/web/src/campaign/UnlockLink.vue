<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";
import { mayGiveUp, stayed } from "../admin/sending";
import { words } from "../table/api";
import { onCampaign } from "../table/campaigns";

/** The way back to managing a campaign whose right has ended on this phone. */
const { campaign } = defineProps<{ campaign: string }>();
const router = useRouter();
const to = { path: "/claim", query: { step: "gm" } };
const problem = ref("");
const busy = ref(false);

async function go() {
  // Asked before the phone changes campaigns, which staying on the page could not take back.
  if (busy.value || !mayGiveUp()) return;
  busy.value = true;
  problem.value = "";
  try {
    // A campaign this phone does not hold is joined again with its room code.
    await router.push((await onCampaign(campaign)) ? to : "/join");
  } catch (error) {
    stayed();
    problem.value = words(error);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <a
    class="btn line"
    :href="router.resolve(to).href"
    :aria-disabled="busy || undefined"
    @click.prevent="go"
  >Enter the GM password</a>
  <p
    v-if="problem"
    role="alert"
  >
    {{ problem }}
  </p>
</template>
