import type { Command } from "@hireling/shared";
import { expect, test } from "vitest";
import { CommandError } from "../src/session/commands.js";
import type { SessionState } from "../src/session/state.js";
import { gm, newGame, osk, run, view, wren } from "./session-fixtures.js";

const WARDEN = { kind: "character", id: "wren" } as const;

/** Wren holds the fragment's ward and is a WARDEN; Osk is neither. */
function table(): SessionState {
  const state = newGame();
  const wrenData = state.characters["wren"]?.data;
  if (wrenData) wrenData.fields["keywords"] = ["WARDEN"];
  const oskData = state.characters["osk"]?.data;
  if (oskData) oskData.abilities = [];
  return state;
}
const declare = (character: string): Command => ({ type: "test.declare", who: { character }, test: "saving-throw" });
const reasonOf = (work: () => unknown): string => {
  try {
    work();
    return "allowed";
  } catch (error) {
    return error instanceof CommandError ? error.reason : "crashed";
  }
};

test("an ally's test raises the reminder on the owner's phone only, asking for the range", () => {
  const state = table();
  run(state, osk, declare("osk"));
  expect(view(state, wren).reminders).toEqual([
    {
      id: expect.any(String),
      ability: "Lamplight Ward",
      actor: "Osk",
      type: "informational",
      text: "Add 1d4 to the saving throw if within 10 m.",
      range: { distance: 10, unit: "m" },
    },
  ]);
  expect(view(state, osk).reminders).toEqual([]);
  expect(view(state, gm).reminders).toEqual([]);
});

test("one's own test asks for no range, and a missing keyword raises nothing", () => {
  const state = table();
  run(state, wren, declare("wren"));
  expect(view(state, wren).reminders[0]).not.toHaveProperty("range");

  const unkeyed = table();
  const data = unkeyed.characters["wren"]?.data;
  if (data) data.fields["keywords"] = [];
  run(unkeyed, osk, declare("osk"));
  expect(view(unkeyed, wren).reminders).toEqual([]);
});

test("a failed outcome raises the spend prompt, and answering it pays once", () => {
  const state = table();
  run(state, wren, declare("wren"));
  const declared = view(state, wren).tests[0]?.id as string;
  run(state, wren, { type: "test.outcome", declared, outcome: "failed" });
  const prompt = view(state, wren).reminders.find((r) => r.type === "cta");
  expect(prompt).toMatchObject({ cost: { pool: "spell-slots", amount: 1 } });

  const answer: Command = { type: "reminder.answer", reminder: prompt?.id as string, yes: true };
  expect(reasonOf(() => run(state, osk, answer))).toBe("not-found");
  run(state, wren, answer);
  expect(view(state, wren).characters[0]?.pools["spell-slots"]?.value).toBe(0);
  expect(reasonOf(() => run(state, wren, answer))).toBe("not-found");
  expect(reasonOf(() => run(state, wren, { type: "test.outcome", declared, outcome: "passed" }))).toBe("invalid");
});

test("no prompt to spend what is not there", () => {
  const state = table();
  run(state, wren, { type: "pool.change", target: WARDEN, pool: "spell-slots", delta: -1 });
  run(state, wren, declare("wren"));
  run(state, wren, { type: "test.outcome", declared: view(state, wren).tests[0]?.id as string, outcome: "failed" });
  expect(view(state, wren).reminders.filter((r) => r.type === "cta")).toEqual([]);
});

test("the GM sends a test to everyone and sees who did what; players see only their own", () => {
  const state = table();
  run(state, gm, { type: "test.declare", who: { table: true }, test: "saving-throw" });
  expect(view(state, gm).tests).toHaveLength(2);
  expect(view(state, osk).tests).toEqual([expect.objectContaining({ character: "osk", mine: true })]);
  expect(view(state, wren).reminders).toHaveLength(2);
});

test("crossing a threshold reminds once, on the way up", () => {
  const state = table();
  run(state, wren, {
    type: "triggers.set",
    ability: "lamplight-ward",
    triggers: [{ event: { threshold: "hit-points" }, scope: { kind: "self" }, condition: null, type: "informational", text: "Badly hurt." }],
  });
  const data = state.characters["wren"]?.data;
  if (data) data.pools["hit-points"] = { value: 10, max: 20 };
  run(state, wren, { type: "pool.change", target: WARDEN, pool: "hit-points", delta: 1 });
  run(state, wren, { type: "pool.change", target: WARDEN, pool: "hit-points", delta: 1 });
  expect(view(state, wren).reminders.map((r) => r.text)).toEqual(["Badly hurt."]);
});

test("only a holder or the GM writes an ability's triggers, and only sound ones", () => {
  const state = table();
  const set = (triggers: unknown): Command => ({ type: "triggers.set", ability: "lamplight-ward", triggers: triggers as never });
  expect(reasonOf(() => run(state, osk, set([])))).toBe("not-allowed");
  const bad = [{ event: { test: "nope", on: "declared" }, scope: { kind: "self" }, condition: null, type: "informational", text: "x" }];
  expect(reasonOf(() => run(state, wren, set(bad)))).toBe("not-found");
  run(state, wren, set([]));
  run(state, osk, declare("osk"));
  expect(view(state, wren).reminders).toEqual([]);
});

test("a test can go to chosen characters, and an ability can be turned down or off", () => {
  const state = table();
  run(state, gm, { type: "test.declare", who: { characters: ["osk"] }, test: "saving-throw" });
  expect(view(state, gm).tests.map((t) => t.character)).toEqual(["osk"]);

  const set = (setting: "quiet" | "off"): Command => ({ type: "reminder.setting", character: "wren", ability: "lamplight-ward", setting });
  expect(reasonOf(() => run(state, osk, set("off")))).toBe("not-allowed");
  run(state, wren, set("quiet"));
  run(state, osk, declare("osk"));
  expect(view(state, wren).reminders.at(-1)).toMatchObject({ quiet: true });

  const open = view(state, wren).reminders.length;
  run(state, wren, set("off"));
  run(state, osk, declare("osk"));
  expect(view(state, wren).reminders).toHaveLength(open);
  expect(view(state, wren).abilityRules).toContainEqual(
    expect.objectContaining({ ability: "lamplight-ward", setting: "off" }),
  );
  expect(view(state, osk).abilityRules).toEqual([]);
});

test("a player cannot write a rule that tells them another character's hidden values", () => {
  const rule = (over: object): Command => ({
    type: "triggers.set",
    ability: "lamplight-ward",
    triggers: [{ event: { test: "saving-throw", on: "declared" }, scope: { kind: "party" }, condition: null, type: "informational", text: "x", ...over }],
  });
  const peek = { not: { pool: { subject: "actor", id: "hit-points", atLeast: 5 } } };
  const state = table();
  expect(reasonOf(() => run(state, wren, rule({ condition: peek })))).toBe("not-allowed");
  expect(reasonOf(() => run(state, wren, rule({ event: { threshold: "hit-points" } })))).toBe("not-allowed");
  expect(reasonOf(() => run(state, wren, rule({ scope: { kind: "self" }, condition: peek })))).toBe("allowed");
  expect(reasonOf(() => run(state, gm, rule({ condition: peek })))).toBe("allowed");
});

const mine = (text: string): Command => ({
  type: "triggers.set",
  ability: "lamplight-ward",
  triggers: [{ event: { test: "saving-throw", on: "declared" }, scope: { kind: "party" }, condition: null, type: "informational", text }],
});

test("a player's rule changes only their own reminders, the GM's changes the table's", () => {
  const state = table();
  run(state, osk, { type: "entry.add", character: "osk", kind: "ability", label: "Lamplight Ward", ref: "lamplight-ward" });
  run(state, osk, mine("Mine only."));
  run(state, osk, declare("osk"));
  expect(view(state, osk).reminders.map((r) => r.text)).toEqual(["Mine only."]);
  expect(view(state, wren).reminders.map((r) => r.text)).toEqual(["Add 1d4 to the saving throw if within 10 m."]);

  run(state, gm, mine("For all."));
  run(state, wren, declare("wren"));
  expect(view(state, wren).reminders.at(-1)?.text).toBe("For all.");
});

test("a talent a player added cannot be used to read another character's values", () => {
  const state = table();
  run(state, gm, {
    type: "triggers.set",
    ability: "lamplight-ward",
    triggers: [{ event: { test: "saving-throw", on: "declared" }, scope: { kind: "party" }, condition: { pool: { subject: "actor", id: "hit-points", atLeast: 1 } }, type: "informational", text: "Peek." }],
  });
  run(state, osk, { type: "entry.add", character: "osk", kind: "ability", label: "Lamplight Ward", ref: "lamplight-ward" });
  run(state, wren, declare("wren"));
  expect(view(state, osk).reminders).toEqual([]);
  expect(view(state, wren).reminders).toHaveLength(1);
});
