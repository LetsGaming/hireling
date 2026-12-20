import { expect, test } from "vitest";
import type { SessionView, Command } from "@hireling/shared";
import { CommandError, MAX_NOTES, resolve } from "../src/session/commands.js";
import type { Viewer } from "../src/session/project.js";
import { apply } from "../src/session/state.js";
import { definition, gm, newGame, osk, run, view, wren } from "./session-fixtures.js";

const refusal = (viewer: Viewer, command: Command, prepare = newGame()): string => {
  try {
    run(prepare, viewer, command);
    return "allowed";
  } catch (error) {
    return error instanceof CommandError ? error.reason : "crashed";
  }
};
const own = { kind: "character", id: "wren" } as const;
const shared = { kind: "shared" } as const;

test.each<[string, Viewer, Command, string]>([
  ["own pool", wren, { type: "pool.change", target: own, pool: "hit-points", delta: 1 }, "allowed"],
  ["another's pool", osk, { type: "pool.change", target: own, pool: "hit-points", delta: 1 }, "not-allowed"],
  ["any pool by the GM", gm, { type: "pool.change", target: own, pool: "hit-points", delta: 1 }, "allowed"],
  ["above the maximum", wren, { type: "pool.change", target: own, pool: "hit-points", delta: 7 }, "out-of-bounds"],
  ["below zero", wren, { type: "pool.change", target: own, pool: "spell-slots", delta: -2 }, "out-of-bounds"],
  ["a party pool", osk, { type: "pool.change", target: shared, pool: "resolve-dice", delta: 1 }, "allowed"],
  ["the GM's pool by a player", osk, { type: "pool.change", target: shared, pool: "gloom", delta: 1 }, "not-found"],
  ["adding an NPC as a player", wren, { type: "npc.add", label: "x", count: 1, listed: true }, "not-allowed"],
  ["adding a fact as a player", wren, { type: "fact.add", text: "x", to: [] }, "not-allowed"],
  ["saying as a player who a fact is for", wren, { type: "fact.meant", fact: "f", character: "wren" }, "not-allowed"],
  ["saying who a missing fact is for", gm, { type: "fact.meant", fact: "f", character: "wren" }, "not-found"],
  ["a condition without content", wren, { type: "condition.add", target: own }, "invalid"],
  ["an unknown condition", wren, { type: "condition.add", target: own, condition: "nope" }, "not-found"],
])("%s", (_name, viewer, command, expected) => {
  expect(refusal(viewer, command)).toBe(expected);
});

test("a hidden NPC and a missing one are refused alike", () => {
  const state = newGame();
  const [added] = run(state, gm, { type: "npc.add", label: "Hidden", count: 1, listed: false });
  const hit = (npc: string): Command => ({ type: "damage.log", against: "x", npc, pool: "hit-points", amount: 1 });
  expect(refusal(wren, hit((added as { id: string }).id), state)).toBe("not-found");
  expect(refusal(wren, hit("no-such-npc"), state)).toBe("not-found");
});

test("only the author can share or remove a note", () => {
  const state = newGame();
  const [added] = run(state, wren, { type: "note.add", text: "mine", audience: "party" });
  const note = (added as { id: string }).id;
  expect(refusal(osk, { type: "note.remove", note }, state)).toBe("not-found");
  expect(refusal(gm, { type: "note.share", note, audience: "party" }, state)).toBe("not-found");
  run(state, wren, { type: "note.remove", note });
  expect(view(state, wren).notes).toEqual([]);
});

/**
 * The leak property: whatever the GM and another player do out of a player's sight, that player's
 * view does not change at all.
 */
test("random hidden activity never changes what a player sees", () => {
  let seed = 42;
  const random = (limit: number): number => {
    seed = (seed * 48271) % 2147483647;
    return seed % limit;
  };
  const state = newGame();
  const before = JSON.stringify(view(state, wren));
  const hidden: string[] = [];
  const facts: string[] = [];
  const oskId = { kind: "character", id: "osk" } as const;

  for (let step = 0; step < 400; step++) {
    const npc = hidden[random(hidden.length || 1)] ?? "none";
    const attempts: [Viewer, () => Command][] = [
      [gm, () => ({ type: "npc.add", label: `H${step}`, count: 1 + random(3), pool: { id: "hit-points", max: 9 }, listed: false })],
      [gm, () => ({ type: "pool.change", target: { kind: "npc", id: npc }, pool: "hit-points", delta: random(5) - 2 })],
      [gm, () => ({ type: "npc.down", npc, down: random(2) === 0 })],
      [gm, () => ({ type: "condition.add", target: { kind: "npc", id: npc }, text: `c${step}` })],
      [gm, () => ({ type: "pool.change", target: shared, pool: "gloom", delta: random(3) - 1 })],
      [gm, () => ({ type: "fact.add", text: `f${step}`, to: random(2) ? [osk.seat] : [] })],
      [gm, () => ({ type: "fact.reveal", fact: facts[random(facts.length || 1)] ?? "none", to: [osk.seat] })],
      [gm, () => ({ type: "pool.change", target: oskId, pool: "hit-points", delta: random(3) - 1 })],
      [osk, () => ({ type: "note.add", text: `n${step}`, audience: "owner" })],
      [osk, () => ({ type: "pool.change", target: oskId, pool: "spell-slots", delta: random(3) - 1 })],
      [osk, () => ({ type: "condition.add", target: oskId, text: `o${step}` })],
    ];
    const [viewer, command] = attempts[random(attempts.length)] as [Viewer, () => Command];
    try {
      for (const event of run(state, viewer, command())) {
        if (event.type === "npc-added") hidden.push(event.id);
        if (event.type === "fact-added") facts.push(event.id);
      }
    } catch (error) {
      if (!(error instanceof CommandError)) throw error;
    }
  }

  expect(hidden.length).toBeGreaterThan(20);
  expect(JSON.stringify(view(state, wren))).toBe(before);
});

// Ids come from clients, and every plain object answers to these names.
test.each(["__proto__", "constructor", "prototype", "toString", "hasOwnProperty"])(
  "the id %s is not found anywhere and changes nothing",
  (name) => {
    const state = newGame();
    const npc = { kind: "npc", id: name } as const;
    const commands: Command[] = [
      { type: "pool.change", target: own, pool: name, delta: 1 },
      { type: "pool.change", target: shared, pool: name, delta: 1 },
      { type: "pool.change", target: { kind: "character", id: name }, pool: "hit-points", delta: 1 },
      { type: "pool.change", target: npc, pool: "hit-points", delta: 1 },
      { type: "condition.add", target: npc, text: "x" },
      { type: "npc.down", npc: name, down: true },
      { type: "fact.reveal", fact: name, to: [wren.seat] },
      { type: "note.remove", note: name },
      { type: "damage.log", against: "x", npc: name, pool: "hit-points", amount: 1 },
    ];
    for (const command of commands) expect(refusal(gm, command, state)).toBe("not-found");
    apply(state, { type: "pool-changed", target: own, pool: name, delta: 1 });
    apply(state, { type: "npc-down", npc: name, down: true });
    expect(({} as Record<string, unknown>)["value"]).toBeUndefined();
    expect(({} as Record<string, unknown>)["down"]).toBeUndefined();
  },
);

test("a player edits their own gear, talents and maximums, and no one else's", () => {
  const state = newGame();
  const gear = (): string[] => (view(state, wren).characters[0]?.items ?? []).map((i) => i.label);
  run(state, wren, { type: "entry.add", character: "wren", kind: "item", label: "Rope" });
  expect(gear()).toEqual(["Billhook", "Rope"]);
  run(state, wren, { type: "entry.remove", character: "wren", kind: "item", index: 0, label: "Billhook" });
  expect(gear()).toEqual(["Rope"]);
  run(state, wren, { type: "pool.max", character: "wren", pool: "hit-points", max: 1 });
  expect(view(state, wren).characters[0]?.pools["hit-points"]).toEqual({ value: 1, max: 1 });
  run(state, gm, { type: "attribute.set", character: "wren", attribute: "might", value: 4 });
  expect(view(state, wren).characters[0]?.attributes?.["might"]).toBe(4);

  expect(refusal(osk, { type: "entry.add", character: "wren", kind: "item", label: "x" }, state)).toBe("not-allowed");
  expect(refusal(wren, { type: "entry.remove", character: "wren", kind: "item", index: 0, label: "Other" }, state)).toBe("not-found");
  expect(refusal(wren, { type: "pool.max", character: "wren", pool: "gloom", max: 3 }, state)).toBe("not-found");
  expect(refusal(wren, { type: "entry.add", character: "wren", kind: "ability", label: "x", ref: "nope" }, state)).toBe("not-found");
});

test("a player writes every part of their own sheet, and no one else's", () => {
  const state = newGame();
  run(state, wren, { type: "character.name", character: "wren", name: "Wren Aldous" });
  run(state, wren, { type: "character.field", character: "wren", field: "calling", value: "Lamp Warden" });
  run(state, wren, { type: "character.field", character: "wren", field: "keywords", value: ["WARDEN", "Lampborn"] });
  run(state, wren, { type: "character.intro", character: "wren", text: "Keeps the vigil." });
  run(state, wren, { type: "character.background", character: "wren", sections: [{ heading: "Secret", text: "OWN" }] });
  run(state, wren, { type: "skill.set", character: "wren", skill: "climb", value: 3 });

  expect(view(state, wren).characters[0]).toMatchObject({
    name: "Wren Aldous",
    fields: { calling: "Lamp Warden", keywords: ["WARDEN", "Lampborn"] },
    intro: "Keeps the vigil.",
    background: [{ heading: "Secret", text: "OWN" }],
    skills: { climb: 3 },
  });
  expect(JSON.stringify(view(state, osk))).not.toContain("OWN");

  run(state, wren, { type: "character.field", character: "wren", field: "calling", value: "" });
  run(state, wren, { type: "character.intro", character: "wren", text: "" });
  expect(view(state, wren).characters[0]?.fields).not.toHaveProperty("calling");
  expect(view(state, wren).characters[0]).not.toHaveProperty("intro");

  expect(refusal(osk, { type: "character.name", character: "wren", name: "x" }, state)).toBe("not-allowed");
  expect(refusal(wren, { type: "character.field", character: "wren", field: "portrait", value: "x" }, state)).toBe("not-found");
  expect(refusal(wren, { type: "character.field", character: "wren", field: "__proto__", value: "x" }, state)).toBe("not-found");
  expect(refusal(wren, { type: "skill.set", character: "wren", skill: "nope", value: 1 }, state)).toBe("not-found");
});

test("the GM pauses and ends a session, and the next one resets what the table confirms", () => {
  const state = newGame();
  const session = () => view(state, wren).session;
  expect(session()).toEqual({ number: 1, status: "open" });
  run(state, gm, { type: "session.pause" });
  expect(session().status).toBe("paused");
  run(state, gm, { type: "session.resume" });
  run(state, wren, { type: "pool.change", target: { kind: "shared" }, pool: "resolve-dice", delta: -2 });
  run(state, gm, { type: "session.end" });
  expect(session()).toMatchObject({ number: 1, status: "ended" });

  expect(view(state, gm).resets).toEqual(["resolve-dice"]);
  run(state, gm, { type: "session.start", reset: ["resolve-dice"] });
  expect(session()).toMatchObject({ number: 2, status: "open" });
  expect(view(state, wren).sharedPools["resolve-dice"]?.value).toBe(0);

  expect(refusal(wren, { type: "session.pause" }, state)).toBe("not-allowed");
  expect(refusal(gm, { type: "session.start", reset: [] }, state)).toBe("invalid");
  run(state, wren, { type: "session.pause" }, false);
  expect(session().status).toBe("paused");
});

test("a pool a character does not use can be taken off their sheet", () => {
  const state = newGame();
  run(state, wren, { type: "pool.remove", character: "wren", pool: "spell-slots" });
  expect(view(state, wren).characters[0]?.pools).not.toHaveProperty("spell-slots");
  expect(refusal(osk, { type: "pool.remove", character: "wren", pool: "hit-points" }, state)).toBe("not-allowed");
});

test("a sheet holds what the book does not name: own scores, own pools, notes on talents and gear", () => {
  const state = newGame();
  const mine = () => view(state, wren).characters[0] as SessionView["characters"][number];
  run(state, wren, { type: "own.add", character: "wren", kind: "skill", label: "Knot lore", value: 2 });
  const id = mine().own?.[0]?.id as string;
  run(state, wren, { type: "own.set", character: "wren", id, value: 3 });
  expect(mine().own).toEqual([{ id, kind: "skill", label: "Knot lore", value: 3 }]);
  run(state, wren, { type: "own.set", character: "wren", id, value: null });
  expect(mine().own).toEqual([]);

  run(state, wren, { type: "pool.add", character: "wren", label: "Luck", max: 2 });
  const [pool, held] = Object.entries(mine().pools).find(([, p]) => p.label === "Luck") as [string, object];
  expect(held).toEqual({ value: 2, max: 2, label: "Luck" });
  run(state, wren, { type: "pool.change", target: { kind: "character", id: "wren" }, pool, delta: -1 });
  expect(mine().pools[pool]?.value).toBe(1);

  run(state, wren, { type: "entry.add", character: "wren", kind: "item", label: "Rope", note: "x2" });
  run(state, wren, { type: "entry.add", character: "wren", kind: "ability", label: "Night Eyes", note: "Sees in the dark." });
  expect(mine().items?.at(-1)).toMatchObject({ label: "Rope", note: "x2" });
  expect(mine().abilities?.at(-1)).toMatchObject({ label: "Night Eyes", text: "Sees in the dark." });

  run(state, wren, { type: "skill.set", character: "wren", skill: "climb", value: 2 });
  run(state, wren, { type: "skill.set", character: "wren", skill: "climb", value: null });
  expect(mine().skills).not.toHaveProperty("climb");
  expect(refusal(osk, { type: "own.add", character: "wren", kind: "attribute", label: "x", value: 1 }, state)).toBe("not-allowed");
});

test("an own pool's maximum can be changed like any other", () => {
  const state = newGame();
  run(state, wren, { type: "pool.add", character: "wren", label: "Luck", max: 2 });
  const pool = Object.keys(view(state, wren).characters[0]?.pools ?? {}).at(-1) as string;
  run(state, wren, { type: "pool.max", character: "wren", pool, max: 4 });
  expect(view(state, wren).characters[0]?.pools[pool]).toEqual({ value: 2, max: 4, label: "Luck" });
});

test("adding a pool during play starts it where the definition says, in one step", () => {
  const state = newGame();
  run(state, wren, { type: "pool.remove", character: "wren", pool: "spell-slots" });
  run(state, wren, { type: "pool.max", character: "wren", pool: "spell-slots", max: 3 });
  expect(view(state, wren).characters[0]?.pools["spell-slots"]).toEqual({ value: 3, max: 3 });
  run(state, wren, { type: "pool.remove", character: "wren", pool: "hit-points" });
  run(state, wren, { type: "pool.max", character: "wren", pool: "hit-points", max: 9 });
  expect(view(state, wren).characters[0]?.pools["hit-points"]).toEqual({ value: 0, max: 9 });
});

test("a new session leaves a shared pool empty unless the definition starts it full", () => {
  const state = newGame();
  run(state, gm, { type: "session.end" });
  run(state, gm, { type: "session.start", reset: ["resolve-dice"] });
  expect(view(state, wren).sharedPools["resolve-dice"]?.value).toBe(0);
});

test("a session keeps a line for next time and when it paused and ended; a scene keeps its notes", () => {
  const state = newGame();
  run(state, gm, { type: "session.pause" });
  expect(view(state, wren).session.since).toEqual(expect.any(String));
  run(state, gm, { type: "session.resume" });
  expect(view(state, wren).session).not.toHaveProperty("since");
  run(state, gm, { type: "session.end", note: "The ferry leaves at dawn." });
  run(state, gm, { type: "session.start", reset: [] });
  expect(view(state, wren).session).toMatchObject({ number: 2, note: "The ferry leaves at dawn.", lastPlayed: expect.any(String) });

  run(state, gm, { type: "scene.add", name: "Dock", notes: "SCENE-SECRET" });
  expect(view(state, gm).scenes[0]?.notes).toBe("SCENE-SECRET");
  expect(JSON.stringify(view(state, wren))).not.toContain("SCENE-SECRET");
});

test("an enemy can come with several pools at once", () => {
  const state = newGame();
  run(state, gm, { type: "npc.add", label: "Wight", count: 1, listed: false, pool: { id: "hit-points", max: 9 }, extra: [{ id: "spell-slots", max: 2 }] });
  expect(view(state, gm).npcs[0]?.pools).toEqual({ "hit-points": { value: 0, max: 9 }, "spell-slots": { value: 0, max: 2 } });
});

test("a scene set up from a source is found by it again", () => {
  const state = newGame();
  apply(state, { type: "scene-added", id: "s1", name: "Gate", source: "adventure:0" });
  expect(view(state, gm).scenes).toEqual([expect.objectContaining({ source: "adventure:0" })]);
});

test("the text of a block with options is what is kept of them, and it stays owner only", () => {
  const state = newGame();
  run(state, wren, {
    type: "character.background",
    character: "wren",
    sections: [
      {
        heading: "Aims",
        text: "stale",
        choose: 1,
        choices: [
          { text: "Light the beacon.", kept: true },
          { text: "Find the keeper.", kept: false },
          { text: "Keep the bell.", kept: true },
        ],
      },
    ],
  });
  expect(view(state, wren).characters[0]?.background).toMatchObject([
    { heading: "Aims", text: "Light the beacon.\nKeep the bell.", choose: 1 },
  ]);
  expect(JSON.stringify(view(state, osk))).not.toContain("Light the beacon");
});

test("a test for the whole table leaves out a character nobody has taken", () => {
  const state = newGame();
  apply(state, { type: "character-added", id: "pre", seat: null, data: state.characters["wren"]?.data as never });
  const [event] = run(state, wren, { type: "test.declare", who: { table: true }, test: "saving-throw" });
  expect(event?.type === "tests-declared" && event.tests.map((t) => t.character)).toEqual(["wren", "osk"]);
});

test("a player cannot write over the notes of a scene they are not shown them of", () => {
  const state = newGame();
  apply(state, { type: "scene-added", id: "book", name: "Toll House", notes: "GM" });
  apply(state, { type: "scene-added", id: "own", name: "Camp", table: true });
  const write = (scene: string) => () =>
    resolve({ type: "scene.rename", scene, name: "x", notes: "mine" }, wren, state, {
      definition,
      hasGm: false,
      gmSecrets: true,
    });
  expect(write("book")).toThrow(CommandError);
  expect(write("own")).not.toThrow();
});

test("a seat cannot add notes without end", () => {
  const state = newGame();
  for (let i = 0; i < MAX_NOTES; i++) state.notes[`n${i}`] = { author: wren.seat, text: "x", audience: "owner" };
  expect(refusal(wren, { type: "note.add", text: "one more", audience: "owner" }, state)).toBe("out-of-bounds");
  expect(run(state, osk, { type: "note.add", text: "mine", audience: "owner" })).toHaveLength(1);
});

test("a held pool that a newer definition no longer names stays on the sheet and can be changed", () => {
  const state = newGame();
  const newer = { ...definition, pools: definition.pools.filter((p: { id: string }) => p.id !== "spell-slots") };
  const held = (viewer: Viewer) => view(state, viewer, { definition: newer }).characters[0]?.pools["spell-slots"];
  expect(held(wren)).toMatchObject({ value: 1, label: "Spell slots" });
  const change = (command: Exclude<Command, { type: "undo" }>) => {
    for (const event of resolve(command, wren, state, { definition: newer, hasGm: true })) apply(state, event);
  };
  change({ type: "pool.change", target: own, pool: "spell-slots", delta: -1 });
  change({ type: "pool.max", character: "wren", pool: "spell-slots", max: 4 });
  expect(held(gm)).toMatchObject({ value: 0, max: 4 });
  change({ type: "pool.remove", character: "wren", pool: "spell-slots" });
  expect(held(wren)).toBeUndefined();
});
