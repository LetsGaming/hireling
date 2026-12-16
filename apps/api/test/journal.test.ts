import { expect, test } from "vitest";
import { journal } from "../src/session/journal.js";
import { apply, emptyState, type SessionEvent } from "../src/session/state.js";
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
    undo: (actor) => viewer.kind === "gm" || actor === viewer.seat,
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
  const made = run(state, wren, { type: "test.declare", who: { character: "wren" }, test: "skill-test", skill: "stealth" });
  const declared = (made[0] as Extract<SessionEvent, { type: "tests-declared" }>).tests[0]?.id ?? "";
  const outcome = run(state, wren, { type: "test.outcome", declared, outcome: "passed" });
  const events = [
    { type: "character-added", id: "wren", seat: wren.seat, data: newGame().characters["wren"]?.data },
    ...made,
    ...outcome,
  ].map((payload, i) => ({ id: `e${i}`, position: i, at: "2026-01-01T20:00:00Z", actor: wren.seat, payload }));
  const lines = journal(events, wren, { notes: new Set(), partyPools: new Set(), undo: () => false });
  expect(lines.map((l) => [l.ref, l.skill, l.what])).toEqual([
    ["skill-test", "stealth", "declared"],
    ["skill-test", "stealth", "passed"],
  ]);
});

test("starts from nothing", () => {
  const state = emptyState();
  apply(state, { type: "session-paused" });
  expect(journal([], wren, { notes: new Set(), partyPools: new Set(), undo: () => false })).toEqual([]);
});
