<script setup lang="ts">
import type { CharacterView } from "@hireling/shared";
import { computed } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../components/AppIcon.vue";
import { entryOf, rulePath } from "./rules";
import { useSession } from "./session";
import { ownPicture, skillsOf } from "./sheet";

/** The written parts of a sheet. A part the viewer may not see is not in the data. */
const { character, label, level = 3, open = false } = defineProps<{
  character: CharacterView;
  label: string;
  /** Shown as a page of its own instead of folded away. */
  open?: boolean;
  /** The heading level of the parts, to fit the outline around them. */
  level?: number;
}>();
const store = useSession();

const attributes = computed(() =>
  (store.definition?.attributes ?? []).flatMap((a) => {
    const value = character.attributes?.[a.id];
    return value === undefined ? [] : [{ ...a, value }];
  }),
);
const skills = computed(() =>
  skillsOf(store.definition).flatMap((skill) => {
    const value = character.skills?.[skill.id];
    return value === undefined ? [] : [{ ...skill, value }];
  }),
);
const abilities = computed(() =>
  (character.abilities ?? []).map((a) => ({ ...a, rule: entryOf(store.definition?.abilities, a.id) })),
);
const items = computed(() =>
  (character.items ?? []).map((item) => ({ ...item, rule: entryOf(store.definition?.items, item.id) })),
);
/** The card's words that the system explains; the others say nothing more than the card does. */
const keywords = computed(() =>
  (store.definition?.cardFields ?? [])
    .filter((field) => field.kind === "list")
    .flatMap((field) => [character.fields[field.id] ?? []].flat())
    .flatMap((word) => {
      const rule = entryOf(store.definition?.keywords, word);
      const label = store.definition?.keywords?.find((k) => k.id === word || k.label === word)?.label;
      return rule === undefined || label === undefined ? [] : [{ label, rule }];
    }),
);
const portrait = computed(() => ownPicture(character.portrait));
const facts = computed(() =>
  (store.definition?.cardFields ?? []).flatMap((field) => {
    const value = field.kind === "text" || field.kind === "list" ? character.fields[field.id] : undefined;
    const text = value === undefined ? "" : [value].flat().join(", ");
    return text ? [{ id: field.id, label: field.label, text }] : [];
  }),
);
const introLabel = computed(
  () => store.definition?.cardFields.find((f) => f.kind === "intro")?.label ?? "Introduction",
);
const any = computed(
  () =>
    Boolean(portrait.value || character.intro) ||
    facts.value.length > 0 ||
    skills.value.length > 0 ||
    keywords.value.length > 0 ||
    attributes.value.length > 0 ||
    Boolean(character.abilities?.length || character.items?.length || character.background?.length),
);
</script>

<template>
  <component
    :is="open ? 'div' : 'details'"
    v-if="any"
    class="details"
  >
    <summary v-if="!open">
      {{ label }}
    </summary>
    <img
      v-if="portrait"
      class="portrait"
      :src="portrait"
      :alt="`Portrait of ${character.name}`"
    >
    <dl
      v-if="facts.length"
      class="attributes"
    >
      <div
        v-for="fact in facts"
        :key="fact.id"
      >
        <dt>{{ fact.label }}</dt>
        <dd>{{ fact.text }}</dd>
      </div>
    </dl>
    <template v-if="character.intro">
      <component :is="`h${level}`">
        {{ introLabel }}
      </component>
      <p class="written">
        {{ character.intro }}
      </p>
    </template>
    <dl
      v-if="attributes.length"
      class="attributes"
    >
      <div
        v-for="item in attributes"
        :key="item.id"
      >
        <dt>
          <RouterLink
            v-if="item.ruleEntry"
            class="rule-link"
            :to="rulePath(item.ruleEntry)"
          >
            {{ item.label }}<AppIcon
              name="go"
              :size="14"
            />
          </RouterLink>
          <template v-else>
            {{ item.label }}
          </template>
        </dt>
        <dd>{{ item.value }}</dd>
      </div>
    </dl>
    <template v-if="skills.length">
      <component :is="`h${level}`">
        Skills
      </component>
      <dl class="attributes">
        <div
          v-for="item in skills"
          :key="item.id"
        >
          <dt>
            <RouterLink
              v-if="item.ruleEntry"
              class="rule-link"
              :to="rulePath(item.ruleEntry)"
            >
              {{ item.label }}<AppIcon
                name="go"
                :size="14"
              />
            </RouterLink>
            <template v-else>
              {{ item.label }}
            </template>
          </dt>
          <dd>{{ item.value }}</dd>
        </div>
      </dl>
    </template>
    <template v-if="abilities.length">
      <component :is="`h${level}`">
        Abilities
      </component>
      <ul>
        <li
          v-for="ability in abilities"
          :key="ability.id"
        >
          <RouterLink
            v-if="ability.rule"
            class="rule-link"
            :to="rulePath(ability.rule)"
          >
            <b>{{ ability.label }}</b><AppIcon
              name="go"
              :size="14"
            />
          </RouterLink>
          <b v-else>{{ ability.label }}</b>
          <p v-if="ability.text">
            {{ ability.text }}
          </p>
        </li>
      </ul>
    </template>
    <template v-if="items.length">
      <component :is="`h${level}`">
        Items
      </component>
      <ul>
        <li
          v-for="(item, index) in items"
          :key="index"
        >
          <RouterLink
            v-if="item.rule"
            class="rule-link"
            :to="rulePath(item.rule)"
          >
            {{ item.label }}<AppIcon
              name="go"
              :size="14"
            />
          </RouterLink>
          <template v-else>
            {{ item.label }}
          </template>
        </li>
      </ul>
    </template>
    <template v-if="keywords.length">
      <component :is="`h${level}`">
        Keywords
      </component>
      <ul>
        <li
          v-for="word in keywords"
          :key="word.label"
        >
          <RouterLink
            class="rule-link"
            :to="rulePath(word.rule)"
          >
            {{ word.label }}<AppIcon
              name="go"
              :size="14"
            />
          </RouterLink>
        </li>
      </ul>
    </template>
    <template v-if="character.background?.length">
      <component :is="`h${level}`">
        Background
      </component>
      <div
        v-for="(part, index) in character.background"
        :key="index"
      >
        <b>{{ part.heading }}</b>
        <p class="written">
          {{ part.text }}
        </p>
      </div>
    </template>
  </component>
  <p v-else-if="open">
    Nothing is written on this sheet yet.
  </p>
</template>

<style>
.details {
  min-width: 0;
  overflow-wrap: anywhere;
}
.details summary {
  display: list-item;
  min-height: 3rem;
  padding: var(--space-3) 0;
  cursor: pointer;
}
.details :is(h3, h4) {
  margin: var(--space-3) 0 var(--space-1);
  font-size: 1.1875rem;
}
.written {
  white-space: pre-line;
}
.rule-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 3rem;
  min-width: 3rem;
  color: var(--ink);
}
.attributes dt,
.attributes dd {
  align-self: center;
}
.attributes {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
  margin: 0;
}
.attributes div {
  display: flex;
  gap: var(--space-2);
}
.attributes dt {
  color: var(--soot);
}
.attributes dd {
  margin: 0;
  font-weight: 700;
}
</style>
