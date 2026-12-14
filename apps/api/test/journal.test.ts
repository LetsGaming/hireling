import { expect, test } from "vitest";
import { journal } from "../src/session/journal.js";
import { apply, emptyState, type SessionEvent } from "../src/session/state.js";
import { gm, newGame, osk, run, view, wren } from "./session-fixtures.js";

/** The events that set the fixture up, then what the commands add. */
function played() {
  const state = newGame();
  const events: SessionEvent[] = [];
  for (const [id, character] of Object.entries(state.characters)) {
    events.push({ type: "character-added", id, seat: character.seat, data: structuredClone(character.data) });
  }
  events.push({ type: "shared-pool-added", pool: "resolve-dice", value: 3, max: 5 });
  events.push({ type: "shared-pool-added", pool: "gloom", value: 2, max: 6 });
  const play = (as: typeof wren, command: Parameters<typeof run>[2]) => events.push(...run(state, as, command));
  play(wren, { type: "pool.change", target: { kind: "character", id: "wren" }, pool: "hit-points", delta: -1 });
  play(wren, { type: "pool.change", target: { kind: "shared" }, pool: "resolve-dice", delta: -1 });
  play(gm, { type: "pool.change", target: { kind: "shared" }, pool: "gloom", delta: 1 });
  play(wren, { type: "note.add", text: "PRIVATE-NOTE", audience: "owner" });
  play(osk, { type: "note.add", text: "Open to all", audience: "party" });
  play(gm, { type: "npc.add", label: "HIDDEN-FOE", count: 1, listed: false, pool: { id: "hit-points", max: 4 } });
  play(gm, { type: "session.end" });
  return { state, events };
}

const read = (viewer: typeof wren) => {
  const { state, events } = played();
  const notes = new Set(view(state, viewer).notes.map((n) => n.id));
  const recorded = events.map((payload, i) => ({ position: i + 1, at: "2026-01-01T20:00:00Z", payload }));
  return journal(recorded, viewer, { notes, partyPools: new Set(["resolve-dice"]) });
};

test("each reads their own part of what happened, and nothing of the others' or the GM's", () => {
  const mine = read(wren);
  expect(mine.map((e) => e.kind)).toEqual(["pool", "pool", "note", "note", "session"]);
  expect(mine[0]).toMatchObject({ who: "Wren", ref: "hit-points", amount: -1, session: 1 });

  const theirs = JSON.stringify(read(osk));
  expect(theirs).not.toContain("PRIVATE-NOTE");
  expect(theirs).not.toContain("Wren");
  expect(theirs).not.toContain("gloom");
  expect(theirs).not.toContain("HIDDEN-FOE");

  const keeper = read(gm);
  expect(keeper.filter((e) => e.kind === "pool")).toHaveLength(3);
  expect(JSON.stringify(keeper)).not.toContain("PRIVATE-NOTE");
});

test("starts from nothing", () => {
  const state = emptyState();
  apply(state, { type: "session-paused" });
  expect(journal([], wren, { notes: new Set(), partyPools: new Set() })).toEqual([]);
});
