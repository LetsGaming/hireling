import type { CharacterView, NpcView, SessionView, ShareAudience, TallyView } from "@hireling/shared";
import type { CharacterState, NpcState, SessionState } from "./state.js";

export interface Viewer {
  seat: string;
  kind: "player" | "gm";
}

export interface Table {
  hasGm: boolean;
  /** Shared pools players may see. Anything not listed is the GM's. */
  partyPools: ReadonlySet<string>;
}

/**
 * The only way session data reaches a client. It builds each view from nothing, naming what is
 * included, so a new field stays hidden until someone decides who may see it.
 */
export function project(state: SessionState, viewer: Viewer, { hasGm, partyPools }: Table): SessionView {
  const gm = viewer.kind === "gm";
  return {
    me: { seat: viewer.seat, kind: viewer.kind },
    hasGm,
    characters: Object.entries(state.characters).map(([id, character]) => characterView(id, character, viewer)),
    npcs: Object.entries(state.npcs)
      // Only who is in the current scene is at the table.
      .filter(([, npc]) => npc.scene === state.scene && (gm || npc.listed))
      .map(([id, npc]) => npcView(id, npc, gm)),
    scenes:
      gm || !hasGm
        ? Object.entries(state.scenes).map(([id, { name }]) => ({ id, name, current: id === state.scene }))
        : [],
    sharedPools: Object.fromEntries(
      Object.entries(state.sharedPools)
        .filter(([pool]) => gm || partyPools.has(pool))
        .map(([pool, value]) => [pool, { ...value }]),
    ),
    tally: tally(state, viewer, hasGm),
    facts: Object.entries(state.facts)
      .filter(([, fact]) => gm || fact.to.includes(viewer.seat))
      .map(([id, fact]) => ({ id, text: fact.text, ...(gm ? { to: [...fact.to] } : {}) })),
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

function characterView(id: string, character: CharacterState, viewer: Viewer): CharacterView {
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
    ...(may("abilities") ? { abilities: structuredClone(data.abilities) } : {}),
    ...(may("items") ? { items: structuredClone(data.items) } : {}),
    ...(may("background") ? { background: structuredClone(data.background) } : {}),
    pools: Object.fromEntries(
      Object.entries(data.pools)
        .filter(([pool]) => may(`pool:${pool}`))
        .map(([pool, value]) => [pool, { ...value }]),
    ),
    ...(all ? { conditions: structuredClone(character.conditions) } : {}),
    ...(mine ? { sharing: structuredClone(sharing) } : {}),
  };
}

function npcView(id: string, npc: NpcState, gm: boolean): NpcView {
  if (!gm) return { id, label: npc.label };
  return {
    id,
    label: npc.label,
    listed: npc.listed,
    pools: structuredClone(npc.pools),
    conditions: structuredClone(npc.conditions),
    down: npc.down,
    suggestDown: !npc.down && Object.values(npc.pools).some((pool) => pool.value >= pool.max),
  };
}

function tally(state: SessionState, viewer: Viewer, hasGm: boolean): TallyView[] {
  const visible = state.damage.filter((hit) => viewer.kind === "gm" || !hasGm || hit.by === viewer.seat);
  const totals = new Map<string, number>();
  for (const hit of visible) totals.set(hit.against, (totals.get(hit.against) ?? 0) + hit.amount);
  return [...totals].map(([against, total]) => ({ against, total }));
}
