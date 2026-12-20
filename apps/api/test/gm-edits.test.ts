import { expect, test } from "vitest";
import { CommandError } from "../src/session/commands.js";
import { journal } from "../src/session/journal.js";
import { gm, newGame, osk, run, view, wren } from "./session-fixtures.js";

const reasonOf = (work: () => unknown): string => {
  try {
    work();
    return "allowed";
  } catch (error) {
    return error instanceof CommandError ? error.reason : "crashed";
  }
};

test("a fact is meant for a character who exists, or for nobody in particular", () => {
  const state = newGame();
  run(state, gm, { type: "fact.add", text: "The bridge is out", to: [] });
  const fact = view(state, gm).facts[0]?.id as string;
  expect(reasonOf(() => run(state, gm, { type: "fact.meant", fact, character: "nobody" }))).toBe("not-found");
  expect(reasonOf(() => run(state, gm, { type: "fact.meant", fact, character: "constructor" }))).toBe("not-found");
});

test("a fact nobody knows can be removed, one that is known only reworded or taken back", () => {
  const state = newGame();
  run(state, gm, { type: "fact.add", text: "The bridge is out", to: [] });
  run(state, gm, { type: "fact.add", text: "The tax is a lie", to: [] });
  const [first, second] = view(state, gm).facts.map((fact) => fact.id) as [string, string];
  run(state, gm, { type: "fact.edit", fact: first, text: "The bridge is mined" });
  expect(view(state, gm).facts.find((fact) => fact.id === first)?.text).toBe("The bridge is mined");
  run(state, gm, { type: "fact.remove", fact: second });
  expect(view(state, gm).facts.map((fact) => fact.id)).toEqual([first]);
  expect(reasonOf(() => run(state, gm, { type: "fact.withdraw", fact: first }))).toBe("invalid");

  run(state, gm, { type: "fact.reveal", fact: first, to: [wren.seat] });
  run(state, gm, { type: "fact.edit", fact: first, text: "The bridge is gone" });
  expect(view(state, wren).facts).toEqual([{ id: first, text: "The bridge is gone" }]);
  expect(view(state, osk).facts).toEqual([]);
  expect(reasonOf(() => run(state, gm, { type: "fact.remove", fact: first }))).toBe("not-allowed");

  for (const player of [wren, osk]) {
    expect(reasonOf(() => run(state, player, { type: "fact.withdraw", fact: first }))).toBe("not-allowed");
    expect(reasonOf(() => run(state, player, { type: "fact.edit", fact: first, text: "Other" }))).toBe("not-allowed");
    expect(reasonOf(() => run(state, player, { type: "fact.remove", fact: first }))).toBe("not-allowed");
  }
  expect(reasonOf(() => run(state, gm, { type: "fact.withdraw", fact: "constructor" }))).toBe("not-found");

  run(state, gm, { type: "fact.withdraw", fact: first });
  expect(view(state, wren).facts).toEqual([]);
  expect(view(state, gm).facts).toEqual([{ id: first, text: "The bridge is gone", to: [] }]);
  run(state, gm, { type: "fact.remove", fact: first });
  expect(view(state, gm).facts).toEqual([]);
});

test("the journal names who got a fact and who lost it, to the GM alone", () => {
  const state = newGame();
  const events: { id: string; position: number; at: string; actor: string | null; payload: unknown }[] = [];
  const add = (made: unknown[]) =>
    made.forEach((payload) => events.push({ id: `e${events.length + 1}`, position: events.length + 1, at: "2026-01-01T20:00:00Z", actor: gm.seat, payload }));
  for (const [id, character] of Object.entries(state.characters)) {
    add([{ type: "character-added", id, seat: character.seat, data: character.data }]);
  }
  add(run(state, gm, { type: "fact.add", text: "THE-CLUE", to: [wren.seat] }));
  const fact = view(state, gm).facts[0]?.id as string;
  add(run(state, gm, { type: "fact.reveal", fact, to: [osk.seat] }));
  add(run(state, gm, { type: "fact.withdraw", fact }));
  const may = { notes: new Set<string>(), partyPools: new Set<string>(), gm: gm.seat, undo: () => true };
  expect(journal(events, gm, may).map(({ kind, what, text, to, undo }) => ({ kind, what, text, to, undo }))).toEqual([
    { kind: "reveal", what: undefined, text: "THE-CLUE", to: "Wren", undo: undefined },
    { kind: "reveal", what: undefined, text: "THE-CLUE", to: "Osk", undo: undefined },
    { kind: "reveal", what: "removed", text: "THE-CLUE", to: "Wren, Osk", undo: undefined },
  ]);
  for (const player of [wren, osk]) expect(journal(events, player, may)).toEqual([]);
});

test("a test carries a name only the GM gives and reads", () => {
  const state = newGame();
  const declare = { type: "test.declare", who: { character: "wren" }, test: "saving-throw", name: "NAMED-DREAD" } as const;
  expect(reasonOf(() => run(state, wren, declare))).toBe("not-allowed");
  const made = run(state, gm, declare);
  const declared = (made[0] as { tests: { id: string }[] }).tests[0]?.id as string;
  expect(view(state, gm).tests[0]).toMatchObject({ name: "NAMED-DREAD" });
  expect(view(state, wren).tests).toHaveLength(1);
  expect(JSON.stringify(view(state, wren))).not.toContain("NAMED-DREAD");

  const events = [
    { type: "character-added", id: "wren", seat: wren.seat, data: newGame().characters["wren"]?.data },
    ...made,
    ...run(state, wren, { type: "test.outcome", declared, outcome: "passed" }),
  ].map((payload, i) => ({ id: `e${i}`, position: i, at: "2026-01-01T20:00:00Z", actor: gm.seat, payload }));
  const may = { notes: new Set<string>(), partyPools: new Set<string>(), gm: gm.seat, undo: () => false };
  expect(journal(events, gm, may).map((line) => line.name)).toEqual(["NAMED-DREAD", "NAMED-DREAD"]);
  expect(JSON.stringify(journal(events, wren, may))).not.toContain("NAMED-DREAD");
});

test("a scene's notes are changed with its name, and an empty text clears them", () => {
  const state = newGame();
  run(state, gm, { type: "scene.add", name: "Ferry", notes: "Rain" });
  const scene = state.scene as string;
  run(state, gm, { type: "scene.rename", scene, name: "Ferry", notes: "Fog" });
  expect(view(state, gm).scenes[0]?.notes).toBe("Fog");
  run(state, gm, { type: "scene.rename", scene, name: "Ferry landing" });
  expect(view(state, gm).scenes[0]).toMatchObject({ name: "Ferry landing", notes: "Fog" });
  run(state, gm, { type: "scene.rename", scene, name: "Ferry landing", notes: "" });
  expect(view(state, gm).scenes[0]?.notes).toBeUndefined();
});

test("a zone is renamed and keeps who stands in it", () => {
  const state = newGame();
  run(state, gm, { type: "scene.add", name: "Ferry" });
  const scene = state.scene as string;
  run(state, gm, { type: "zone.add", scene, name: "Gat" });
  const zone = view(state, gm).zones[0]?.id as string;
  run(state, gm, { type: "character.place", character: "wren", zone });
  run(state, gm, { type: "zone.rename", scene, zone, name: "Gate" });
  expect(view(state, gm).zones[0]).toMatchObject({ name: "Gate", characters: ["wren"] });
  expect(reasonOf(() => run(state, wren, { type: "zone.rename", scene, zone, name: "X" }))).toBe("not-allowed");
});

test("damage totals start again with a new session", () => {
  const state = newGame();
  run(state, gm, { type: "damage.log", against: "Toll keeper", pool: "hit-points", amount: 5 });
  expect(view(state, gm).tally).toEqual([{ against: "Toll keeper", total: 5 }]);
  run(state, gm, { type: "session.end" });
  run(state, gm, { type: "session.start", reset: [] });
  expect(view(state, gm).tally).toEqual([]);
});

test("the GM's journal names a scene and a reveal, without undo", () => {
  const state = newGame();
  const events = [] as { id: string; position: number; at: string; actor: string | null; payload: unknown }[];
  const add = (made: unknown[]) =>
    made.forEach((payload) => events.push({ id: `e${events.length + 1}`, position: events.length + 1, at: "2026-01-01T20:00:00Z", actor: gm.seat, payload }));
  add(run(state, gm, { type: "scene.add", name: "Ferry" }));
  add(run(state, gm, { type: "fact.add", text: "The bridge is out", to: [] }));
  const fact = view(state, gm).facts[0]?.id as string;
  add(run(state, gm, { type: "fact.reveal", fact, to: [wren.seat] }));
  const lines = journal(events, gm, { notes: new Set(), partyPools: new Set(), gm: gm.seat, undo: () => true });
  expect(lines.map(({ kind, what, text, undo }) => ({ kind, what, text, undo }))).toEqual([
    { kind: "scene", what: "added", text: "Ferry", undo: undefined },
    { kind: "reveal", what: undefined, text: "The bridge is out", undo: undefined },
  ]);
});
