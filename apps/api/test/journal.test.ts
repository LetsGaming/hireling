import { expect, test } from "vitest";
import { journal } from "../src/session/journal.js";
import { apply, emptyState, type SessionEvent } from "../src/session/state.js";
import { undoRule } from "../src/session/undo.js";
import { gm, newGame, osk, run, view, wren } from "./session-fixtures.js";

/** The events that set the fixture up, then what the commands add. */
function played() {
  const state = newGame();
  const events: SessionEvent[] = [];
  const actors: (string | null)[] = [];
  for (const [id, character] of Object.entries(state.characters)) {
    events.push({ type: "character-added", id, seat: character.seat, data: structuredClone(character.data) });
  }
  events.push({ type: "shared-pool-added", pool: "resolve-dice", value: 3, max: 5 });
  events.push({ type: "shared-pool-added", pool: "gloom", value: 2, max: 6 });
  actors.push(...events.map(() => null));
  const play = (as: typeof wren, command: Parameters<typeof run>[2]) => {
    const made = run(state, as, command);
    events.push(...made);
    actors.push(...made.map(() => as.seat));
  };
  play(wren, { type: "pool.change", target: { kind: "character", id: "wren" }, pool: "hit-points", delta: -1 });
  play(wren, { type: "pool.change", target: { kind: "shared" }, pool: "resolve-dice", delta: -1 });
  play(gm, { type: "pool.change", target: { kind: "shared" }, pool: "gloom", delta: 1 });
  play(wren, { type: "note.add", text: "PRIVATE-NOTE", audience: "owner" });
  play(osk, { type: "note.add", text: "Open to all", audience: "party" });
  play(gm, { type: "npc.add", label: "HIDDEN-FOE", count: 1, listed: false, pool: { id: "hit-points", max: 4 } });
  play(gm, { type: "session.end" });
  return { state, events, actors };
}

const read = (viewer: typeof wren) => {
  const { state, events, actors } = played();
  const notes = new Set(view(state, viewer).notes.map((n) => n.id));
  const recorded = events.map((payload, i) => ({
    id: `e${i + 1}`,
    position: i + 1,
    at: "2026-01-01T20:00:00Z",
    actor: actors[i] ?? null,
    payload,
  }));
  return journal(recorded, viewer, {
    notes,
    partyPools: new Set(["resolve-dice"]),
    gm: gm.seat,
    undo: ({ actor }) => viewer.kind === "gm" || actor === viewer.seat,
  });
};

test("each reads their own part of what happened, and nothing of the others' or the GM's", () => {
  const mine = read(wren);
  expect(mine.map((e) => e.kind)).toEqual(["pool", "pool", "note", "note", "session"]);
  expect(mine[0]).toMatchObject({ who: "Wren", ref: "hit-points", amount: -1, session: 1 });

  const theirs = JSON.stringify(read(osk));
  expect(theirs).not.toContain("PRIVATE-NOTE");
  // Osk reads that Wren changed the shared pool, and nothing that happened to Wren.
  expect(theirs).not.toContain('"who":"Wren"');
  expect(theirs).not.toContain("gloom");
  expect(theirs).not.toContain("HIDDEN-FOE");

  // Who changed a shared thing is said; one's own sheet changed by oneself needs no name.
  expect(mine.find((e) => e.ref === "hit-points")?.by).toBeUndefined();
  expect(mine.find((e) => e.ref === "resolve-dice")?.by).toBe("Wren");
  expect(read(osk).find((e) => e.ref === "resolve-dice")).toMatchObject({ by: "Wren" });
  expect(read(osk).find((e) => e.kind === "session")?.by).toBe("GM");

  const keeper = read(gm);
  // A note is taken away by its author, never from the list.
  expect(keeper.filter((e) => e.kind === "note" && e.undo)).toEqual([]);
  expect(keeper.filter((e) => e.kind !== "note").every((e) => e.undo)).toBe(true);
  expect(keeper.filter((e) => e.kind === "pool")).toHaveLength(3);
  expect(JSON.stringify(keeper)).not.toContain("PRIVATE-NOTE");
});

test("a test line names the skill it uses", () => {
  const state = newGame();
  const made = run(state, wren, { type: "test.declare", who: { character: "wren" }, test: "skill-test", skill: "climb" });
  const declared = (made[0] as Extract<SessionEvent, { type: "tests-declared" }>).tests[0]?.id ?? "";
  const outcome = run(state, wren, { type: "test.outcome", declared, outcome: "passed" });
  const events = [
    { type: "character-added", id: "wren", seat: wren.seat, data: newGame().characters["wren"]?.data },
    ...made,
    ...outcome,
  ].map((payload, i) => ({ id: `e${i}`, position: i, at: "2026-01-01T20:00:00Z", actor: wren.seat, payload }));
  const lines = journal(events, wren, { notes: new Set(), partyPools: new Set(), undo: () => false });
  expect(lines.map((l) => [l.ref, l.skill, l.what])).toEqual([
    ["skill-test", "climb", "declared"],
    ["skill-test", "climb", "passed"],
  ]);
});

test("sheet edits and added enemies can be taken back by who may, and only reach who may read them", () => {
  const state = newGame();
  const target = { character: "wren" };
  const events = [{ type: "character-added", id: "wren", seat: wren.seat, data: structuredClone(state.characters["wren"]?.data) }] as SessionEvent[];
  const actors: (string | null)[] = [null];
  const play = (as: typeof wren, command: Parameters<typeof run>[2]) => {
    const made = run(state, as, command);
    events.push(...made);
    actors.push(...made.map(() => as.seat));
    return made;
  };
  play(wren, { type: "entry.add", ...target, kind: "item", label: "Grapnel", note: "ENTRY-NOTE" });
  play(wren, { type: "entry.remove", ...target, kind: "item", index: 0, label: "Billhook" });
  play(wren, { type: "attribute.set", ...target, attribute: "might", value: 4 });
  play(wren, { type: "skill.set", ...target, skill: "climb", value: 2 });
  play(wren, { type: "skill.set", ...target, skill: "climb", value: null });
  const [own] = play(wren, { type: "own.add", ...target, kind: "skill", label: "Whistling", value: 1 });
  play(wren, { type: "own.set", ...target, id: (own as { id: string }).id, value: null });
  play(wren, { type: "pool.max", ...target, pool: "hit-points", max: 9 });
  const [pool] = play(wren, { type: "pool.add", ...target, label: "Luck", max: 3 });
  play(wren, { type: "pool.remove", ...target, pool: (pool as { pool: string }).pool });
  play(wren, { type: "character.intro", ...target, text: "INTRO-TEXT" });
  play(wren, { type: "character.background", ...target, sections: [{ heading: "Secrets", text: "NEW-SECRET" }] });
  play(wren, { type: "character.name", ...target, name: "Wren the Second" });
  play(gm, { type: "npc.add", label: "HIDDEN-FOE", count: 2, listed: true });
  const recorded = events.map((payload, i) => ({ id: `e${i}`, position: i, at: "2026-01-01T20:00:00Z", actor: actors[i] ?? null, payload }));
  const lines = (viewer: typeof wren) =>
    journal(recorded, viewer, {
      notes: new Set(),
      partyPools: new Set(),
      gm: gm.seat,
      undo: undoRule(viewer, recorded, true),
    });

  const mine = lines(wren);
  expect(mine.map((l) => [l.part, l.what, l.text ?? l.ref, l.amount])).toEqual([
    ["entry", "added", "Grapnel", undefined],
    ["entry", "removed", "Billhook", undefined],
    ["attribute", undefined, "might", 4],
    ["skill", undefined, "climb", 2],
    ["skill", undefined, "climb", undefined],
    ["score", undefined, "Whistling", 1],
    ["score", undefined, "Whistling", undefined],
    ["maximum", undefined, "hit-points", 9],
    ["pool", "added", "Luck", undefined],
    ["pool", "removed", "Luck", undefined],
    ["intro", undefined, undefined, undefined],
    ["background", undefined, "Secrets", undefined],
    ["name", undefined, "Wren the Second", undefined],
  ]);
  expect(mine.every((l) => l.undo)).toBe(true);
  expect(JSON.stringify(mine)).not.toMatch(/NEW-SECRET|INTRO-TEXT|ENTRY-NOTE|HIDDEN-FOE/);
  // Another player learns nothing of it, the enemies included.
  expect(lines(osk)).toEqual([]);
  const keeper = lines(gm);
  expect(keeper.filter((l) => l.kind === "npc").map((l) => [l.what, l.text, l.undo])).toEqual([
    ["added", "HIDDEN-FOE 1", true],
    ["added", "HIDDEN-FOE 2", true],
  ]);
  expect(keeper.filter((l) => l.kind === "sheet")).toHaveLength(13);
});

test("nothing of a past session can be taken back from the record", () => {
  const { state, events, actors } = played();
  const next = run(state, gm, { type: "session.start", reset: [] });
  const after = run(state, wren, { type: "pool.change", target: { kind: "character", id: "wren" }, pool: "hit-points", delta: -1 });
  const recorded = [...events, ...next, ...after].map((payload, i) => ({
    id: `e${i}`,
    position: i,
    at: "2026-01-01T20:00:00Z",
    actor: i < actors.length ? (actors[i] ?? null) : i < actors.length + next.length ? gm.seat : wren.seat,
    payload,
  }));
  const lines = journal(recorded, gm, { notes: new Set(), partyPools: new Set(), undo: undoRule(gm, recorded, true) });
  expect(lines.filter((l) => l.session === 1 && l.undo)).toEqual([]);
  expect(lines.filter((l) => l.session === 2 && l.undo).length).toBeGreaterThan(0);
});

test("a note to the GM alone reaches the GM and no other player", () => {
  const state = newGame();
  run(state, wren, { type: "note.add", text: "FOR-THE-GM", audience: [gm.seat] });
  const held = { gm: gm.seat };
  expect(view(state, gm, held).notes).toMatchObject([{ text: "FOR-THE-GM", mine: false }]);
  expect(JSON.stringify(view(state, osk, held))).not.toContain("FOR-THE-GM");
  // The seat is named only while somebody runs the game.
  expect(view(state, wren, held).gmSeat).toBe(gm.seat);
  expect(view(state, wren, { ...held, hasGm: false }).gmSeat).toBeUndefined();
});

test("a skill the book does not name can be declared by who holds that sheet", () => {
  const state = newGame();
  const [added] = run(state, wren, { type: "own.add", character: "wren", kind: "skill", label: "Whistling", value: 1 });
  const skill = (added as { id: string }).id;
  const declare = { type: "test.declare", who: { character: "wren" }, test: "skill-test", skill } as const;
  expect(() => run(state, osk, declare)).toThrow();
  expect(() => run(state, gm, { ...declare, who: { table: true } })).toThrow();
  run(state, wren, declare);
  expect(view(state, wren).tests).toMatchObject([{ skill, skillName: "Whistling" }]);
  expect(JSON.stringify(view(state, osk))).not.toContain("Whistling");
});

test("says who changed the scene and who moved a character, and nothing for an older record", () => {
  const state = newGame();
  run(state, gm, { type: "scene.add", name: "Ford" });
  const scene = state.scene ?? "";
  run(state, gm, { type: "zone.add", scene, name: "Bank" });
  const zone = Object.keys(state.scenes[scene]?.zones ?? {})[0] ?? "";
  run(state, gm, { type: "character.place", character: "wren", zone });
  const seen = view(state, wren);
  expect(seen.sceneChange).toEqual({ count: 1, by: "GM", mine: false });
  expect(JSON.stringify(seen)).not.toContain(scene);
  expect(seen.placeChanges).toEqual({ wren: { by: "GM", mine: false } });
  // Players learn who, never what the scene is called.
  expect(JSON.stringify(seen)).not.toContain("Ford");
  expect(view(state, gm).sceneChange?.mine).toBe(true);
  run(state, gm, { type: "zone.remove", scene, zone });
  expect(view(state, wren).placeChanges).toEqual({});

  apply(state, { type: "scene-added", id: "old", name: "Older" });
  expect(view(state, wren).sceneChange).toBeUndefined();
});

test("starts from nothing", () => {
  const state = emptyState();
  apply(state, { type: "session-paused" });
  expect(journal([], wren, { notes: new Set(), partyPools: new Set(), undo: () => false })).toEqual([]);
});

test("a background line names the changed blocks, once for a run of them, and keeps a hidden heading from the GM", () => {
  const state = newGame();
  const events = [{ type: "character-added", id: "wren", seat: wren.seat, data: structuredClone(state.characters["wren"]?.data) }] as SessionEvent[];
  const actors: (string | null)[] = [null];
  const set = (sections: { heading: string; text: string; gmHidden?: true }[]) => {
    const made = run(state, wren, { type: "character.background", character: "wren", sections });
    events.push(...made);
    actors.push(...made.map(() => wren.seat));
  };
  const secrets = { heading: "Secrets", text: "NEW-SECRET" };
  set([secrets, { heading: "Aims", text: "one" }, { heading: "HIDDEN-HEADING", text: "a", gmHidden: true }]);
  set([secrets, { heading: "Aims", text: "two" }, { heading: "HIDDEN-HEADING", text: "a", gmHidden: true }]);
  set([secrets, { heading: "Aims", text: "three" }, { heading: "HIDDEN-HEADING", text: "a", gmHidden: true }]);
  set([secrets, { heading: "Aims", text: "three" }, { heading: "HIDDEN-HEADING", text: "b", gmHidden: true }]);
  const recorded = events.map((payload, i) => ({ id: `e${i}`, position: i, at: "2026-01-01T20:00:00Z", actor: actors[i] ?? null, payload }));
  const lines = (viewer: typeof wren) =>
    journal(recorded, viewer, { notes: new Set(), partyPools: new Set(), gm: gm.seat, undo: () => true });

  expect(lines(wren).map((l) => [l.id, l.text])).toEqual([
    ["e1", expect.stringContaining("Aims")],
    ["e3", "Aims"],
    ["e4", "HIDDEN-HEADING"],
  ]);
  expect(JSON.stringify(lines(gm))).not.toContain("HIDDEN-HEADING");
  expect(lines(osk)).toEqual([]);
});
