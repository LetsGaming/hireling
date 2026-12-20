import type { Command, SystemDefinition } from "@hireling/shared";
import { expect, test } from "vitest";
import { CommandError, resolve } from "../src/session/commands.js";
import { undoRule } from "../src/session/undo.js";
import { apply, type SessionEvent } from "../src/session/state.js";
import type { Viewer } from "../src/session/project.js";
import { definition, newGame, osk, view, wren } from "./session-fixtures.js";

const derived: SystemDefinition["derived"] = [
  { id: "guard", label: "Guard", formula: { terms: [{ attribute: "might" }] } },
  { id: "pace", label: "Pace" },
  { id: "most-hits", label: "Hits", pool: "hit-points", formula: { terms: [{ attribute: "might" }] } },
];
const with_ = { ...definition, derived };
const run = (state: ReturnType<typeof newGame>, viewer: Viewer, command: Exclude<Command, { type: "undo" }>) => {
  const events = resolve(command, viewer, state, { definition: with_, hasGm: true });
  for (const event of events) apply(state, event);
  return events;
};
const refusal = (viewer: Viewer, id: string): string => {
  try {
    run(newGame(), viewer, { type: "derived.set", character: "wren", id, value: 4 });
    return "allowed";
  } catch (error) {
    return error instanceof CommandError ? error.reason : "crashed";
  }
};

test("a typed value stays on the sheet until the formula is asked for again", () => {
  const state = newGame();
  const mine = () => view(state, wren).characters.find((c) => c.id === "wren");
  run(state, wren, { type: "derived.set", character: "wren", id: "guard", value: 7 });
  run(state, wren, { type: "derived.set", character: "wren", id: "pace", value: 6 });
  run(state, wren, { type: "attribute.set", character: "wren", attribute: "might", value: 5 });
  expect(mine()?.derived).toEqual({ guard: 7, pace: 6 });
  run(state, wren, { type: "derived.set", character: "wren", id: "guard", value: null });
  expect(mine()?.derived).toEqual({ pace: 6 });
});

test("only a value of the system that stands on its own is set, and only on a sheet one may change", () => {
  expect(refusal(wren, "guard")).toBe("allowed");
  expect(refusal(wren, "nope")).toBe("not-found");
  expect(refusal(wren, "most-hits")).toBe("not-found");
  expect(refusal(osk, "guard")).toBe("not-allowed");
});

test("another player sees the values only when the attributes are shared", () => {
  const state = newGame();
  run(state, wren, { type: "derived.set", character: "wren", id: "pace", value: 9 });
  const theirs = () => view(state, osk).characters.find((c) => c.id === "wren");
  expect(theirs()).not.toHaveProperty("derived");
  run(state, wren, { type: "share.set", section: "attributes", audience: "party" });
  expect(theirs()?.derived).toEqual({ pace: 9 });
});

test("a player may take their own change back", () => {
  const event = { position: 1, actor: wren.seat, payload: { type: "derived-set" } as SessionEvent };
  expect(undoRule(wren, [event], true)(event)).toBe(true);
});
