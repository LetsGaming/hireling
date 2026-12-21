<script setup lang="ts">
import { computed } from "vue";
import AppIcon from "../components/AppIcon.vue";
import GmSeal from "../components/GmSeal.vue";
import type { IconName } from "../components/icons";
import { type Confidence, LISTS, type ReviewEntry, type ReviewStatus } from "./entries";

const CONFIDENCE: Record<Confidence, { word: string; icon?: IconName }> = {
  low: { word: "Low confidence", icon: "warn" },
  check: { word: "To check", icon: "query" },
  high: { word: "High confidence" },
};
const STATUS: Record<ReviewStatus, { word: string; icon: IconName; tone: string }> = {
  pending: { word: "Pending", icon: "clock", tone: "plain" },
  accepted: { word: "Accepted", icon: "ok", tone: "ok" },
  skipped: { word: "Skipped", icon: "skip", tone: "ink" },
};

const { entry } = defineProps<{ entry: ReviewEntry }>();
/** A GM-only entry that was not opened tells only how sure the importer is and where the review stands. */
const hidden = computed(() => !entry.body);
</script>

<template>
  <span class="meta">
    <span
      v-if="!hidden"
      class="tag"
    >{{ LISTS[entry.list][0] }}</span>
    <span
      v-if="!hidden && entry.page"
      class="tag"
    >PDF page {{ entry.page }}</span>
    <span
      v-if="!hidden && entry.pictures?.length"
      class="tag"
    >{{ entry.pictures.length === 1 ? "1 picture" : `${entry.pictures.length} pictures` }}</span>
    <span class="tag tone-ink"><AppIcon
      v-if="CONFIDENCE[entry.confidence].icon"
      :name="CONFIDENCE[entry.confidence].icon!"
      :size="16"
    />{{ CONFIDENCE[entry.confidence].word }}</span>
    <span
      class="tag"
      :class="`tone-${STATUS[entry.status].tone}`"
    ><AppIcon
      :name="STATUS[entry.status].icon"
      :size="16"
    />{{ STATUS[entry.status].word }}</span>
    <span
      v-if="!hidden && entry.edited"
      class="tag"
    >Edited</span>
    <GmSeal v-if="entry.audience === 'gm'" />
  </span>
</template>

<style>
.meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px var(--space-3);
  color: var(--soot);
  font-weight: 400;
}
</style>
