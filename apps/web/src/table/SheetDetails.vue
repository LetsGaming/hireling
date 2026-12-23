<script setup lang="ts">
import { type CharacterView, derivedValues } from "@hireling/shared";
import { computed } from "vue";
import { RouterLink } from "vue-router";
import AppIcon from "../components/AppIcon.vue";
import { useSheetWriter } from "./build/writer";
import { entryOf, rulePath } from "./rules";
import { itemNote, ownPicture, skillsOf } from "./sheet";

/** The written parts of a sheet. A part the viewer may not see is not in the data. */
const { character, label, level = 3, open = false, noCard = false, noGoal = false, cards = false, story = false } = defineProps<{
  character: CharacterView;
  label: string;
  /** Shown as a page of its own instead of folded away. */
  open?: boolean;
  /** The heading level of the parts, to fit the outline around them. */
  level?: number;
  /** The card, with the introduction, is shown elsewhere on the screen. */
  noCard?: boolean;
  /** The goal is shown elsewhere. */
  noGoal?: boolean;
  /** Each part is a card of its own, set in columns, where the screen has the room. */
  cards?: boolean;
  /** Only who the character is: the card, the introduction and the background. */
  story?: boolean;
}>();
const sheet = useSheetWriter();

interface Row {
  key: string;
  label: string;
  value?: string | number | undefined;
  rule?: string | undefined;
  text?: string | undefined;
  /** Said under the name. */
  note?: string | undefined;
  /** What the ability's reminders say, which is what it does at the table. */
  reminders?: string[];
}

const scores = (
  known: { id: string; label: string; ruleEntry?: string }[],
  held: Record<string, number> | undefined,
  kind: "attribute" | "skill",
): Row[] => [
  ...known.flatMap(({ id, label, ruleEntry }) => {
    const value = held?.[id];
    return value === undefined ? [] : [{ key: id, label, value, rule: ruleEntry }];
  }),
  ...(character.own ?? []).filter((e) => e.kind === kind).map(({ id, label, value }) => ({ key: id, label, value })),
];

function remindersOf(ability: string): string[] {
  const rule = sheet.abilityRule(character.id, ability);
  if (!rule || rule.setting === "off") return [];
  return rule.triggers.map((trigger) => trigger.text).filter(Boolean);
}

/** What is looked up most during play comes first. */
const groups = computed(() =>
  (story ? [] : [
    {
      title: "Attributes",
      rows: scores(sheet.definition?.attributes ?? [], character.attributes, "attribute"),
    },
    {
      title: "Values",
      // A viewer who may not see the numbers has nothing to calculate them from either.
      rows: (character.attributes ? derivedValues(sheet.definition?.derived ?? [], character) : []).flatMap(
        ({ id, label, ruleEntry, value, stored }): Row[] =>
          value === undefined
            ? []
            : [{ key: id, label, value, rule: ruleEntry, note: stored === undefined ? "Calculated" : undefined }],
      ),
    },
    { title: "Skills", rows: scores(skillsOf(sheet.definition), character.skills, "skill") },
    {
      title: "Abilities",
      rows: (character.abilities ?? []).map(
        (a): Row => ({
          key: a.id,
          label: a.label,
          rule: entryOf(sheet.definition?.abilities, a.id),
          text: a.text,
          reminders: remindersOf(a.id),
        }),
      ),
    },
    {
      title: "Items",
      rows: (character.items ?? []).map(
        (item, index): Row => ({
          key: `${index} ${item.label}`,
          label: item.label,
          rule: entryOf(sheet.definition?.items, item.id),
          value: itemNote(item.note),
        }),
      ),
    },
  ]).filter((group) => group.rows.length),
);

const portrait = computed(() => ownPicture(character.portrait));
const facts = computed(() =>
  (sheet.definition?.cardFields ?? []).flatMap((field) => {
    const value = field.kind === "text" || field.kind === "list" ? character.fields[field.id] : undefined;
    const words = (value === undefined ? [] : [value].flat()).filter(Boolean).map((word) => ({
      word,
      /** Only a word the system explains leads anywhere. */
      rule: field.kind === "list" ? entryOf(sheet.definition?.keywords, word) : undefined,
    }));
    return words.length ? [{ id: field.id, label: field.label, words }] : [];
  }),
);
const introLabel = computed(
  () => sheet.definition?.cardFields.find((f) => f.kind === "intro")?.label ?? "Introduction",
);
const plain = (text: string) => text.replace(/\s+/g, " ").trim();
/** Shorter text may stand in the introduction by chance. */
const REPEATED = 40;
/** A block that only says again what the introduction says is shown once, as the introduction. */
function repeatsIntro(text: string): boolean {
  const [part, intro] = [plain(text), plain(character.intro ?? "")];
  return Boolean(part) && (part === intro || (part.length >= REPEATED && intro.includes(part)));
}
/** One's own options are picked and listed on the Choices screen. Of another's, what was sent is what is picked. */
const background = computed(() =>
  (character.background ?? []).filter((part) => (part.choices ? !character.mine : !repeatsIntro(part.text))),
);
/** A goal drawn or typed is in no block of another's sheet. */
const aim = computed(() =>
  !noGoal && !character.mine && character.goal && character.goal.source !== "sheet" && sheet.definition?.goal
    ? { label: sheet.definition.goal.label, ...character.goal }
    : undefined,
);
const card = computed(() => !noCard && (Boolean(portrait.value) || facts.value.length > 0));
const any = computed(
  () => groups.value.length > 0 || card.value || Boolean(character.intro || background.value.length || aim.value),
);
</script>

<template>
  <component
    :is="open ? 'div' : 'details'"
    v-if="any"
    class="details"
    :class="{ open, cards }"
  >
    <summary v-if="!open">
      {{ label }}
    </summary>
    <section
      v-for="group in groups"
      :key="group.title"
      class="sheet-part"
      :class="{ panel: cards }"
    >
      <component :is="`h${level}`">
        {{ group.title }}
      </component>
      <ul>
        <li
          v-for="row in group.rows"
          :key="row.key"
          class="sheet-line"
        >
          <component
            :is="row.rule ? RouterLink : 'div'"
            class="sheet-row"
            v-bind="row.rule ? { to: rulePath(row.rule) } : {}"
          >
            <span class="sheet-row-name">{{ row.label }}<span
              v-if="row.note"
              class="sheet-row-note"
            >{{ row.note }}</span></span>
            <span
              class="sheet-row-value"
              :class="{ numeral: typeof row.value === 'number' }"
            >{{ row.value }}<AppIcon
              v-if="row.rule"
              name="go"
              :size="14"
            /><span
              v-else-if="typeof row.value === 'number'"
              class="sheet-row-gap"
              aria-hidden="true"
            /></span>
          </component>
          <p
            v-if="row.text"
            class="written"
          >
            {{ row.text }}
          </p>
          <p
            v-for="(line, at) in row.reminders"
            :key="at"
            class="written"
          >
            {{ line }}
          </p>
        </li>
      </ul>
    </section>
    <section
      v-if="card"
      class="sheet-part"
      :class="{ panel: cards }"
    >
      <component :is="`h${level}`">
        Card
      </component>
      <img
        v-if="portrait"
        class="portrait"
        :src="portrait"
        :alt="`Portrait of ${character.name}`"
      >
      <dl
        v-if="facts.length"
        class="card-facts"
      >
        <div
          v-for="fact in facts"
          :key="fact.id"
          class="sheet-line"
        >
          <dt>{{ fact.label }}</dt>
          <dd>
            <span
              v-for="item in fact.words"
              :key="item.word"
              class="card-word"
            >
              <RouterLink
                v-if="item.rule"
                class="rule-link"
                :to="rulePath(item.rule)"
              >
                {{ item.word }}<AppIcon
                  name="go"
                  :size="14"
                />
              </RouterLink>
              <template v-else>{{ item.word }}</template>
            </span>
          </dd>
        </div>
      </dl>
    </section>
    <section
      v-if="character.intro && !noCard"
      class="sheet-part"
      :class="{ panel: cards }"
    >
      <component :is="`h${level}`">
        {{ introLabel }}
      </component>
      <p class="written">
        {{ character.intro }}
      </p>
    </section>
    <section
      v-if="aim"
      class="sheet-part"
      :class="{ panel: cards }"
    >
      <component :is="`h${level}`">
        {{ aim.label }}
      </component>
      <p class="written">
        {{ aim.text }}
      </p>
      <p
        v-if="aim.achieved"
        class="sub"
      >
        Achieved.
      </p>
    </section>
    <section
      v-if="background.length"
      class="sheet-part"
      :class="{ panel: cards }"
    >
      <component :is="`h${level}`">
        Background
      </component>
      <div
        v-for="(part, index) in background"
        :key="index"
      >
        <b>{{ part.heading }}</b>
        <p class="written">
          {{ part.choices ? part.text || "Nothing picked yet." : part.text }}
        </p>
      </div>
    </section>
  </component>
  <!-- With the card shown elsewhere there is something to read, and the rest may only be hidden. -->
  <p v-else-if="open && !noCard">
    Nothing is written on this sheet yet.
  </p>
</template>

<style>
.details {
  min-width: 0;
  overflow-wrap: anywhere;
}
.details.open {
  padding-top: var(--space-3);
}
.details summary {
  display: list-item;
  min-height: 3rem;
  padding: var(--space-3) 0;
  cursor: pointer;
}
.details :is(h2, h3, h4) {
  margin: var(--space-8) 0 var(--space-1);
  font: var(--text-heading);
}
.details.open > .sheet-part:first-child > :is(h2, h3, h4) {
  margin-top: 0;
}
/* As cards the parts run in columns and fill them from the top: a short part leaves no hole beside a long one. */
.details.cards {
  display: block;
  columns: 19rem;
  column-gap: var(--space-4);
  padding-top: 0;
}
.details.cards > .sheet-part {
  break-inside: avoid;
  margin-bottom: var(--space-4);
}
.details.cards > .sheet-part > :is(h2, h3, h4) {
  margin-top: 0;
}
.details.cards .sheet-line:last-child {
  border-bottom: 0;
}
.written {
  white-space: pre-line;
}
.sheet-line {
  border-bottom: 1px solid var(--rule);
}
.sheet-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-1) var(--space-3);
  width: 100%;
  min-height: 3.75rem;
  padding: var(--space-2) 0;
  color: var(--ink);
  text-decoration: none;
}
.sheet-row-name {
  font-size: 1.0625rem;
  min-width: 0;
  font-weight: 700;
  overflow-wrap: break-word;
}
.sheet-row-note {
  display: block;
  color: var(--soot);
  font-size: 0.875rem;
  font-weight: 400;
}
.sheet-row-value {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  color: var(--soot);
  text-align: right;
}
.sheet-row-gap {
  flex: none;
  width: 14px;
}
.sheet-row-value.numeral {
  color: var(--ink);
  font: 700 1.75rem/1 var(--font-serif);
}
.sheet-line > .written {
  padding-bottom: var(--space-2);
}
.card-facts {
  margin: 0;
}
.card-facts > div {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-1) var(--space-3);
  min-height: 3rem;
}
.card-facts dt {
  color: var(--soot);
}
.card-facts dd {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: 0 0.25em;
  margin: 0 0 0 auto;
}
.card-word:not(:last-child)::after {
  content: ",";
}
.rule-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 3rem;
  min-width: 3rem;
  color: var(--ink);
}
</style>
