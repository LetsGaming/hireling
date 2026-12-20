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

test("a fact nobody knows can be changed and removed, one that is known cannot", () => {
  const state = newGame();
  run(state, gm, { type: "fact.add", text: "The bridge is out", to: [] });
  run(state, gm, { type: "fact.add", text: "The tax is a lie", to: [] });
  const [first, second] = view(state, gm).facts.map((fact) => fact.id) as [string, string];
  run(state, gm, { type: "fact.edit", fact: first, text: "The bridge is mined" });
  expect(view(state, gm).facts.find((fact) => fact.id === first)?.text).toBe("The bridge is mined");
  run(state, gm, { type: "fact.remove", fact: second });
  expect(view(state, gm).facts.map((fact) => fact.id)).toEqual([first]);

  run(state, gm, { type: "fact.reveal", fact: first, to: [wren.seat] });
  expect(reasonOf(() => run(state, gm, { type: "fact.edit", fact: first, text: "Other" }))).toBe("not-allowed");
  expect(reasonOf(() => run(state, gm, { type: "fact.remove", fact: first }))).toBe("not-allowed");
  expect(reasonOf(() => run(state, osk, { type: "fact.remove", fact: first }))).toBe("not-allowed");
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
