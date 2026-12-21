import {
  type BackgroundSection,
  type CharacterView,
  type NpcView,
  originOf,
  type SessionView,
  type ShareAudience,
  type SystemDefinition,
  type TallyView,
  type ZoneView,
} from "@hireling/shared";
import { resettable } from "./commands.js";
import { currentGoal, hiddenFromGm } from "./goals.js";
import { triggersOf } from "./reminders.js";
import { type CharacterState, type NpcState, own, type SessionState, ownSkill, settingKey } from "./state.js";

export interface Viewer {
  seat: string;
  kind: "player" | "gm";
}

const RECENT_TESTS = 20;

export interface Table {
  hasGm: boolean;
  /** A GM seat exists, so there may be things only a GM was meant to read. */
  gmSecrets: boolean;
  /** The GM's seat, if the table has one. */
  gm?: string;
  /** Shared pools players may see. Anything not listed is the GM's. */
  partyPools: ReadonlySet<string>;
  definition: SystemDefinition;
}

/**
 * The only way session data reaches a client. It builds each view from nothing, naming what is
 * included, so a new field stays hidden until someone decides who may see it.
 */
export function project(
  state: SessionState,
  viewer: Viewer,
  { hasGm, gmSecrets, gm: gmSeat, partyPools, definition }: Table,
): SessionView {
  const gm = viewer.kind === "gm";
  /** Who made a change, as the others are told; nobody for somebody who has left the table. */
  const changedBy = (by: string): { by: string; mine: boolean } | undefined => {
    const name = by === "gm" ? "GM" : Object.values(state.characters).find((c) => c.seat === by)?.data.name;
    const mine = by === (gm ? "gm" : viewer.seat);
    return name === undefined && !mine ? undefined : { by: name ?? "GM", mine };
  };
  const moved = state.scene === null ? undefined : own(state.scenes, state.scene)?.movedBy;
  const sceneChange = state.sceneBy === undefined ? undefined : changedBy(state.sceneBy);
  return {
    me: { seat: viewer.seat, kind: viewer.kind },
    hasGm,
    ...(hasGm && gmSeat !== undefined ? { gmSeat } : {}),
    session: { ...state.session },
    // Pools only the GM knows are not named to players.
    resets: resettable(definition).filter((pool) => gm || !definition.pools.some((p) => p.id === pool && p.scope === "gm")),
    characters: Object.entries(state.characters).map(([id, character]) => characterView(id, character, viewer, definition)),
    reminders: Object.values(state.reminders)
      .filter((reminder) => state.characters[reminder.owner]?.seat === viewer.seat)
      .map(({ id, ability, actor, type, text, range, cost, quiet }) => ({
        id,
        ability,
        actor: state.characters[actor]?.data.name ?? "",
        type,
        text,
        ...(range ? { range } : {}),
        ...(cost ? { cost } : {}),
        ...(quiet ? { quiet } : {}),
      })),
    abilityRules: Object.entries(state.characters)
      .filter(([, character]) => gm || character.seat === viewer.seat)
      .flatMap(([id, character]) =>
        character.data.abilities.map((ability) => ({
          character: id,
          ability: ability.id,
          setting: own(state.reminderSettings, settingKey(id, ability.id)) ?? ("always" as const),
          triggers: triggersOf(state, definition, id, ability.id),
        })),
      ),
    tests: Object.entries(state.tests)
      .map(([id, test]) => {
        const mine = test.by === viewer.seat || state.characters[test.character]?.seat === viewer.seat;
        return { id, ...test, mine, skillName: ownSkill(state, test) };
      })
      .filter((test) => gm || test.mine)
      // The table looks at what just happened, not at the evening's history.
      .slice(-RECENT_TESTS)
      .map(({ id, character, test, skill, skillName, name, outcome, mine }) => ({
        id,
        character,
        test,
        ...(skill !== undefined ? { skill } : {}),
        ...(skillName !== undefined ? { skillName } : {}),
        ...(gm && name !== undefined ? { name } : {}),
        ...(outcome !== undefined ? { outcome } : {}),
        mine,
      })),
    npcs: Object.entries(state.npcs)
      // Only who is in the current scene is at the table.
      .filter(([, npc]) => npc.scene === state.scene && (gm || npc.listed))
      .map(([id, npc]) => npcView(id, npc, gm, definition)),
    scenes:
      gm || !hasGm
        ? Object.entries(state.scenes)
            // While a GM seat exists, players get the running scene and their own, never the GM's others.
            .filter(([id, scene]) => gm || !gmSecrets || scene.table || id === state.scene)
            .map(([id, { name, notes, source, table }]) => ({
              id,
              name,
              current: id === state.scene,
              ...(notes !== undefined && (gm || !gmSecrets || table) ? { notes } : {}),
              ...(source !== undefined && (gm || !gmSecrets) ? { source } : {}),
              ...(!gm && gmSecrets && !table ? { sealed: true as const } : {}),
            }))
        : [],
    zones: zones(state, gm || !hasGm),
    sharedPools: Object.fromEntries(
      Object.entries(state.sharedPools)
        .filter(([pool]) => gm || partyPools.has(pool))
        .map(([pool, value]) => [pool, { ...value }]),
    ),
    sharedChanges: Object.fromEntries(
      Object.entries(state.sharedBy)
        .filter(([pool]) => gm || partyPools.has(pool))
        .flatMap(([pool, by]) => {
          const change = changedBy(by);
          return change ? [[pool, change] as const] : [];
        }),
    ),
    ...(sceneChange ? { sceneChange: { ...sceneChange, count: state.sceneChanges } } : {}),
    placeChanges: Object.fromEntries(
      Object.entries(moved ?? {}).flatMap(([character, by]) => {
        const change = changedBy(by);
        return change ? [[character, change] as const] : [];
      }),
    ),
    tally: tally(state, viewer, gmSecrets),
    facts: Object.entries(state.facts)
      .filter(([, fact]) => gm || fact.to.includes(viewer.seat))
      .map(([id, fact]) => ({
        id,
        text: fact.text,
        ...(gm ? { to: [...fact.to], ...(fact.meant !== undefined ? { meant: fact.meant } : {}) } : {}),
      })),
    notes: Object.entries(state.notes)
      .filter(([, note]) => note.author === viewer.seat || includes(note.audience, viewer.seat))
      .map(([id, note]) => {
        const mine = note.author === viewer.seat;
        return { id, text: note.text, author: note.author, mine, ...(mine ? { audience: note.audience } : {}) };
      }),
  };
}

const includes = (audience: ShareAudience | undefined, seat: string): boolean =>
  audience === "party" || (Array.isArray(audience) && audience.includes(seat));

/** A newer definition may no longer name a pool a sheet holds. It then reads as one of the sheet's own. */
function heldPools(pools: CharacterState["data"]["pools"], definition: SystemDefinition): CharacterState["data"]["pools"] {
  const named = new Set(definition.pools.map((pool) => pool.id));
  return Object.fromEntries(
    Object.entries(pools).map(([id, held]) => {
      const words = id.replaceAll("-", " ");
      const label = words.charAt(0).toUpperCase() + words.slice(1);
      return [id, held.label === undefined && !named.has(id) ? { ...held, label } : { ...held }];
    }),
  );
}

function characterView(id: string, character: CharacterState, viewer: Viewer, definition: SystemDefinition): CharacterView {
  const mine = character.seat === viewer.seat;
  const all = mine || viewer.kind === "gm";
  const { data, sharing } = character;
  const may = (section: string): boolean => all || includes(sharing[section], viewer.seat);
  // The introduction is the one section that is public until its owner hides it.
  const intro = all || sharing["intro"] === undefined || includes(sharing["intro"], viewer.seat);

  return {
    id,
    seat: character.seat,
    mine,
    name: data.name,
    fields: structuredClone(data.fields),
    ...(data.portrait ? { portrait: data.portrait } : {}),
    ...(data.intro && intro ? { intro: data.intro } : {}),
    ...(may("attributes") ? { attributes: { ...data.attributes } } : {}),
    ...(may("attributes") && data.skills ? { skills: { ...data.skills } } : {}),
    ...(may("attributes") && data.derived ? { derived: { ...data.derived } } : {}),
    ...(may("attributes") && data.own ? { own: structuredClone(data.own) } : {}),
    ...(may("abilities") ? { abilities: structuredClone(data.abilities) } : {}),
    ...(may("items") ? { items: structuredClone(data.items) } : {}),
    ...(may("background")
      ? { background: mine ? structuredClone(data.background) : readByOthers(data.background) }
      : {}),
    ...(all ? { origin: originOf(data) } : {}),
    ...(may("background") ? goalOf(character, definition, mine, all) : {}),
    pools: Object.fromEntries(
      Object.entries(heldPools(data.pools, definition)).filter(([pool]) => may(`pool:${pool}`)),
    ),
    ...(all ? { conditions: structuredClone(character.conditions) } : {}),
    ...(mine ? { sharing: structuredClone(sharing) } : {}),
  };
}

function goalOf(
  character: CharacterState,
  { goal }: SystemDefinition,
  mine: boolean,
  all: boolean,
): Pick<CharacterView, "goal" | "goalHidden" | "goalsAchieved" | "goalAllowed"> {
  if (!goal) return {};
  const current = currentGoal(character, goal);
  if (!mine && hiddenFromGm(character, goal)) {
    // `all` without `mine` is the GM.
    return all
      ? {
          goalHidden: current ? (current.achieved ? "achieved" : "set") : "none",
          ...(character.allowed ? { goalAllowed: true as const } : {}),
        }
      : {};
  }
  return {
    ...(current ? { goal: { ...current } } : {}),
    ...(character.achieved ? { goalsAchieved: [...character.achieved] } : {}),
    ...(all && character.allowed ? { goalAllowed: true as const } : {}),
  };
}

/** The blocks for anyone but the owner: no block kept from the GM, and of options only the kept ones. */
function readByOthers(sections: BackgroundSection[]): BackgroundSection[] {
  return sections
    .filter((section) => !section.gmHidden)
    .map(({ heading, text, choices }) => {
      if (!choices) return { heading, text };
      const kept = choices.filter((choice) => choice.kept).map((choice) => ({ text: choice.text, kept: true }));
      return { heading, text: kept.map((choice) => choice.text).join("\n"), choices: kept };
    });
}

/** In the definition's order: a state read back from a stored snapshot has lost the order its keys were set in. */
function inOrder(pools: NpcState["pools"], definition: SystemDefinition): NpcState["pools"] {
  const at = new Map(definition.pools.map((pool, index) => [pool.id, index]));
  const last = definition.pools.length;
  return Object.fromEntries(
    Object.entries(pools).sort(([a], [b]) => (at.get(a) ?? last) - (at.get(b) ?? last) || a.localeCompare(b)),
  );
}

function npcView(id: string, npc: NpcState, gm: boolean, definition: SystemDefinition): NpcView {
  if (!gm) return { id, label: npc.label };
  return {
    id,
    label: npc.label,
    listed: npc.listed,
    pools: inOrder(structuredClone(npc.pools), definition),
    conditions: structuredClone(npc.conditions),
    down: npc.down,
    suggestDown: !npc.down && Object.values(npc.pools).some((pool) => pool.value >= pool.max),
  };
}

function zones(state: SessionState, keeps: boolean): ZoneView[] {
  const scene = state.scene === null ? undefined : own(state.scenes, state.scene);
  return Object.entries(scene?.zones ?? {}).map(([id, { name, next }]) => ({
    id,
    name,
    characters: Object.keys(state.characters).filter((character) => own(scene?.places ?? {}, character) === id),
    ...(keeps ? { next: [...next] } : {}),
  }));
}

function tally(state: SessionState, viewer: Viewer, hasGm: boolean): TallyView[] {
  const visible = state.damage.filter((hit) => viewer.kind === "gm" || !hasGm || hit.by === viewer.seat);
  const totals = new Map<string, number>();
  for (const hit of visible) totals.set(hit.against, (totals.get(hit.against) ?? 0) + hit.amount);
  return [...totals].map(([against, total]) => ({ against, total }));
}
