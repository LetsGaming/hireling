<script setup lang="ts">
import type { CharacterView } from "@hireling/shared";
import { computed, ref } from "vue";
import { RouterLink, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import RoleIcon from "../../components/RoleIcon.vue";
import DamageLog from "../DamageLog.vue";
import PoolBlock from "../PoolBlock.vue";
import SheetDetails from "../SheetDetails.vue";
import InvitePanel from "../InvitePanel.vue";
import TableScreen from "../TableScreen.vue";
import { useSession } from "../session";
import { ownPicture, playerName, poolItems, sectionLabel } from "../sheet";

const store = useSession();
const router = useRouter();

const party = computed(() =>
  store.definition && store.view
    ? poolItems(store.definition, store.view.sharedPools, {
        scopes: ["party"],
        owner: "shared",
        changed: store.last?.pools ?? [],
        locked: !store.online,
      })
    : [],
);

const mine = computed(() => store.view?.characters.find((c) => c.mine));
const gm = computed(() => store.view?.me.kind === "gm");

const list = (words: string[]): string =>
  words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : (words[0] ?? "");

/** What arrived about someone else: a section that is not shared is not in the data at all. */
function mate(character: CharacterView) {
  const rows = store.definition ? poolItems(store.definition, character.pools, { scopes: ["entity"] }) : [];
  const shared = [
    ...rows.map((row) => row.label),
    ...(["attributes", "abilities", "items", "background"] as const)
      .filter((section) => character[section] !== undefined)
      .flatMap((section) =>
        section === "attributes" && store.definition?.skills.length
          ? ["attributes", "skills"]
          : [sectionLabel(store.definition, section).toLowerCase()],
      ),
  ];
  const player = playerName(store.lobby, character.id);
  if (character.mine && !gm.value) {
    return { character, rows, sub: sharing.value, private: false, own: true, unclaimed: false };
  }
  const unclaimed = Boolean(store.lobby) && !player;
  const who = unclaimed ? "No player yet" : (player ?? "");
  // The GM receives everything, so what arrived says nothing about what is shared.
  const shares = !gm.value && shared.length ? `Shares ${list(shared)}` : "";
  return {
    own: false,
    unclaimed,
    character,
    rows,
    sub: [who, shares].filter(Boolean).join(". "),
    private: !gm.value && !unclaimed && !shares && !rows.length,
  };
}
/** The reader's own first, then those with a player, then those nobody plays yet. */
const mates = computed(() =>
  (store.view?.characters ?? [])
    .map(mate)
    .sort((a, b) => Number(b.own) - Number(a.own) || Number(a.unclaimed) - Number(b.unclaimed)),
);
/** Stands in where a sheet has no portrait. */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");

/** The invitation covers the screen. */
const inviting = ref(false);
const seats = computed(() =>
  (store.lobby?.characters ?? []).map((c) => ({ id: c.id, name: c.name, player: c.heldBy, away: false })),
);

const sharing = computed(() => {
  const own = Object.entries(mine.value?.sharing ?? {})
    .filter(([section, audience]) => section !== "intro" && audience !== "owner")
    .map(
      ([section, audience]) =>
        `${sectionLabel(store.definition, section, mine.value?.pools)} with ${audience === "party" ? "the party" : "chosen players"}`,
    );
  return own.length ? `You share ${list(own)}.` : "You share nothing beyond your card.";
});

const scene = computed(() => store.view?.scenes.find((s) => s.current));

/** As on the character cards: a longer introduction starts cut to a few lines. */
const LONG_INTRO = 90;
const isLong = (intro: string) => intro.length > LONG_INTRO || intro.split("\n").length > 3;
const opened = ref(new Set<string>());
const toggle = (id: string) => {
  const next = new Set(opened.value);
  if (!next.delete(id)) next.add(id);
  opened.value = next;
};

const logging = ref(false);
const tally = computed(() => store.view?.tally ?? []);
/** By name, with a count: thirty numbered enemies would push everything else off the screen. */
const inScene = computed(() => {
  const counts = new Map<string, number>();
  for (const npc of store.view?.npcs ?? []) {
    const name = npc.label.replace(/ \d+$/, "");
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return list([...counts].map(([name, count]) => (count > 1 ? `${count} × ${name}` : name)));
});
const canLog = computed(() => store.definition?.pools.some((p) => p.scope === "entity" && p.role === "harm"));

const subtitle = computed(() => {
  const all = store.lobby?.characters ?? [];
  return all.length ? `${all.filter((c) => c.heldBy).length} of ${all.length} have a player` : undefined;
});
</script>

<template>
  <TableScreen
    title="Party"
    :subtitle="subtitle"
    current="party"
    :anchor-bottom="false"
    wide
  >
    <div class="party-columns">
      <div class="panel">
        <PoolBlock
          v-if="party.length"
          class="party-pool"
          :rows="party"
          :target="{ kind: 'shared' }"
        />
        <p
          v-if="store.view && !store.view.hasGm"
          class="scene-line"
        >
          <span>{{ scene ? `Scene: ${scene.name}` : "No active scene" }}</span>
          <RouterLink
            class="link"
            to="/scenes"
          >
            Scenes
          </RouterLink>
        </p>
        <section
          v-if="!gm"
          data-part="damage-dealt"
          class="section dealt"
          aria-labelledby="dealt"
        >
          <h2 id="dealt">
            {{ store.view?.hasGm ? "Damage you dealt" : "Damage the party dealt" }}
          </h2>
          <p
            v-if="inScene || !tally.length"
            class="sub"
          >
            <template v-if="inScene">
              In the scene: {{ inScene }}.
            </template>
            <template v-if="!tally.length">
              Nothing logged yet.
            </template>
          </p>
          <ul v-if="tally.length">
            <li
              v-for="entry in tally"
              :key="entry.against"
              class="hit-total"
            >
              <span>{{ entry.against }}</span><b>{{ entry.total }}</b>
            </li>
          </ul>
        </section>
      </div>
      <div class="panel">
        <section
          data-part="party"
          class="section"
          aria-labelledby="mates"
        >
          <h2 id="mates">
            {{ gm ? "The characters" : "You and what the others share with you" }}
          </h2>
          <p
            v-if="!mates.length"
            class="sub"
          >
            Nobody else has a character yet. The room code is {{ store.lobby?.campaign.roomCode }}.
          </p>
          <template v-if="mates.length">
            <ul class="mates">
              <li
                v-for="{ character, rows, sub, private: hidden, own, unclaimed } in mates"
                :key="character.id"
                :class="{ free: unclaimed }"
              >
                <div class="mate">
                  <span
                    class="mate-face"
                    aria-hidden="true"
                  ><img
                    v-if="ownPicture(character.portrait)"
                    :src="ownPicture(character.portrait)"
                    alt=""
                  ><template v-else>{{ initials(character.name) }}</template></span>
                  <div>
                    <h3>{{ character.name }}</h3>
                    <p class="sub">
                      {{ sub }}
                    </p>
                  </div>
                  <ul
                    v-if="rows.length"
                    class="mate-pools"
                  >
                    <li
                      v-for="row in rows"
                      :key="row.id"
                      :class="['tag', `role-${row.role}`, { 'shade-2': row.shade === 2 }]"
                    >
                      <RoleIcon
                        :role="row.role"
                        :mark="row.mark"
                        :size="16"
                      />{{ row.label }} {{ row.value }} of {{ row.max }} {{ row.valueWord }}
                    </li>
                  </ul>
                  <span
                    v-else-if="hidden"
                    class="tag tone-plain"
                  ><AppIcon
                    name="lock"
                    :size="16"
                  />Private</span>
                </div>
                <template v-if="character.intro && !character.background">
                  <p
                    :id="`intro-${character.id}`"
                    class="sub intro"
                    :class="{ clamped: isLong(character.intro) && !opened.has(character.id) }"
                  >
                    {{ character.intro }}
                  </p>
                  <button
                    v-if="isLong(character.intro)"
                    type="button"
                    class="link"
                    :aria-controls="`intro-${character.id}`"
                    :aria-expanded="opened.has(character.id)"
                    @click="toggle(character.id)"
                  >
                    {{ opened.has(character.id) ? "Show less" : "Show more" }}<span class="sr">{{ ` of ${character.name}` }}</span>
                  </button>
                </template>
                <SheetDetails
                  v-if="!own"
                  :level="4"
                  :character="character"
                  :label="`Read what ${character.name} shares`"
                />
              </li>
            </ul>
          </template>
        </section>
        <section
          v-if="store.lobby"
          data-part="invite"
          class="section"
          aria-labelledby="invite-title"
        >
          <h2
            id="invite-title"
            class="sr"
          >
            Invite players
          </h2>
          <button
            type="button"
            class="btn line"
            @click="inviting = true"
          >
            <AppIcon
              name="people"
              :size="18"
            />Invite players
          </button>
        </section>
      </div>
    </div>

    <template
      v-if="inviting && store.lobby"
      #cover
    >
      <InvitePanel
        :code="store.lobby.campaign.roomCode"
        :seats="seats"
        @close="inviting = false"
      />
    </template>
    <template
      v-if="!gm"
      #action
    >
      <div class="party-actions">
        <button
          v-if="canLog || !store.definition"
          type="button"
          class="btn primary"
          :disabled="!store.online || !store.view"
          @click="logging = true"
        >
          Hurt
        </button>
        <button
          type="button"
          class="btn line"
          :disabled="!mine"
          @click="router.push('/share')"
        >
          Change what I share
        </button>
        <p
          v-if="canLog && !store.online"
          class="sr"
        >
          Hurting needs a connection.
        </p>
        <p
          v-if="store.view && !mine"
          class="sub why"
        >
          This phone holds no character, so there is nothing of yours to share.
        </p>
      </div>
    </template>

    <template
      v-if="logging"
      #overlay
    >
      <DamageLog @close="logging = false" />
    </template>
  </TableScreen>
</template>

<style>
.party-columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-3);
  min-width: 0;
  padding-block: var(--space-2);
}
/* What a panel starts with stands at the panel's own edge. */
.party-columns > .panel > :first-child {
  padding-top: 0;
}
@media (min-width: 53.75em) {
  .party-columns {
    grid-template-columns: minmax(0, 22rem) minmax(0, 1fr);
    align-items: start;
    gap: var(--space-4);
  }
}
@media (min-width: 68em) and (min-height: 40em) {
  .party-columns {
    padding-block: var(--space-4);
  }
}
.mates > li {
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--rule);
  overflow-wrap: anywhere;
}
[data-part="invite"] .btn {
  align-self: flex-start;
}
/* With room the characters stand side by side. */
@media (min-width: 48em) {
  .mates {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(20rem, 1fr));
    gap: 0 var(--space-6);
  }
}
.mates > li:last-child {
  border-bottom: 0;
}
.mates > li.free h3 {
  color: var(--soot);
}
.mate-face {
  flex: none;
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  overflow: hidden;
  color: var(--soot);
  background: var(--paper-sunken);
  border-radius: var(--radius-control);
  font: 700 1.0625rem/1 var(--font-serif);
}
.mate-face img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.mate {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2) var(--space-3);
}
.mate > div {
  flex: 1 1 10rem;
  min-width: 0;
}
.mate-pools {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}
.party-pool {
  padding-top: var(--space-3);
}
.scene-line {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2) var(--space-3);
  padding-top: var(--space-3);
  font-weight: 700;
}
.mate-pools .tag {
  color: var(--role);
}
.party-actions {
  width: 100%;
  max-width: 40rem;
  margin-inline: auto;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.party-actions .btn {
  flex: 1 1 7rem;
}
.party-actions .why {
  flex: 1 1 100%;
}
.hit-total {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
  border-bottom: 1px solid var(--rule);
  padding: var(--space-2) 0;
  overflow-wrap: anywhere;
}
</style>
