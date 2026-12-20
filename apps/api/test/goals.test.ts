import type { CharacterData, Command } from "@hireling/shared";
import { expect, test } from "vitest";
import { CommandError, resolve } from "../src/session/commands.js";
import { journal } from "../src/session/journal.js";
import { project, type Viewer } from "../src/session/project.js";
import { apply, emptyState, replay, type SessionEvent, type SessionState } from "../src/session/state.js";
import { undoRule } from "../src/session/undo.js";
import { definition, gm, osk, run, table, view, wren } from "./session-fixtures.js";

const OPTIONS = ["GOAL-ALPHA", "GOAL-BETA", "GOAL-GAMMA"];
const vows = (...kept: string[]) => ({
  heading: "Vows",
  text: kept.join("\n"),
  choices: OPTIONS.map((text) => ({ text, kept: kept.includes(text) })),
  choose: 1,
});

const sheet = (name: string, over: Partial<CharacterData> = {}): CharacterData => ({
  name,
  fields: { calling: "Warden" },
  attributes: {},
  abilities: [],
  items: [],
  background: [],
  pools: { "spell-slots": { value: 0, max: 2 } },
  ...over,
});
const premade = (over: Partial<CharacterData> = {}) => sheet("Wren", { origin: "imported", background: [vows()], ...over });
const entered = (over: Partial<CharacterData> = {}) => sheet("Osk", { origin: "entered", ...over });

/** Wren plays a pre-made, Osk a sheet of their own. The history is kept, so that it can be replayed. */
function game(wrenData = premade(), oskData = entered()) {
  const history: SessionEvent[] = [
    { type: "character-added", id: "wren", seat: wren.seat, data: wrenData },
    { type: "character-added", id: "osk", seat: osk.seat, data: oskData },
  ];
  const actors: (string | null)[] = [null, null];
  const state = replay(history);
  const play = (viewer: Viewer, command: Command, hasGm = true): SessionEvent[] => {
    const made = run(state, viewer, command, hasGm);
    history.push(...made);
    actors.push(...made.map(() => viewer.seat));
    return made;
  };
  const recorded = () =>
    history.map((payload, i) => ({ id: `e${i}`, position: i + 1, at: "2026-01-01T20:00:00Z", actor: actors[i] ?? null, payload }));
  return { state, history, play, recorded };
}

const reasonOf = (work: () => unknown): string => {
  try {
    work();
    return "allowed";
  } catch (error) {
    return error instanceof CommandError ? error.reason : "crashed";
  }
};

const seen = (state: SessionState, viewer: Viewer, id: string, hasGm = true) =>
  view(state, viewer, { hasGm }).characters.find((c) => c.id === id);
const slots = (state: SessionState, id: string) => state.characters[id]?.data.pools["spell-slots"]?.value;
const pick = (text: string): Command => ({ type: "goal.pick", character: "wren", text });
const achieve = (character: string): Command => ({ type: "goal.achieve", character });
const allow: Command = { type: "goal.allow", character: "wren" };
const save = (...background: CharacterData["background"]): Command => ({
  type: "character.background",
  character: "wren",
  sections: background,
});

test("a pre-made picks once, and the pick ticks its option", () => {
  const { state, play } = game();
  expect(reasonOf(() => play(gm, pick("GOAL-ALPHA")))).toBe("not-allowed");
  expect(reasonOf(() => play(osk, pick("GOAL-ALPHA")))).toBe("not-allowed");
  expect(reasonOf(() => play(wren, pick("something else")))).toBe("not-found");
  play(wren, pick("GOAL-ALPHA"));
  expect(seen(state, wren, "wren")?.goal).toEqual({ text: "GOAL-ALPHA", source: "sheet" });
  expect(seen(state, wren, "wren")?.background).toEqual([vows("GOAL-ALPHA")]);
  expect(reasonOf(() => play(wren, pick("GOAL-BETA")))).toBe("not-allowed");
});

test("the goal block of a pre-made cannot be rewritten through the sheet", () => {
  const notes = { heading: "Notes", text: "n" };
  const { state, play } = game(premade({ background: [notes, vows()] }));
  const renamed = { ...vows(), heading: "Old vows" };
  const reworded = { ...vows(), choices: vows().choices.map((c) => ({ ...c, text: `${c.text} again` })) };
  for (const attempt of [
    [notes, vows("GOAL-BETA")],
    [notes],
    [notes, renamed],
    [notes, reworded],
    [notes, vows(), vows("GOAL-BETA")],
    [notes, { heading: "Vows", text: "" }],
  ]) {
    expect(reasonOf(() => play(wren, save(...attempt)))).toBe("not-allowed");
  }
  // Everything else on the sheet stays theirs to write, the block's place and secrecy included.
  play(wren, save({ ...vows(), gmHidden: true }, { heading: "Notes", text: "changed" }));
  play(gm, save({ heading: "Notes", text: "by the GM" }));
  expect(state.characters["wren"]?.data.background.map((s) => s.heading)).toEqual(["Vows", "Notes"]);
});

test("a sheet of one's own keeps its blocks to write, and so does one in a system without goals", () => {
  const { play } = game(premade(), entered({ background: [vows()] }));
  expect(reasonOf(() => play(osk, { type: "character.background", character: "osk", sections: [vows("GOAL-BETA")] }))).toBe("allowed");
  const plain = { ...definition };
  delete plain.goal;
  delete plain.goalTables;
  const state = replay([{ type: "character-added", id: "wren", seat: wren.seat, data: premade() }]);
  expect(() => resolve(save(vows("GOAL-BETA")) as never, wren, state, { definition: plain, hasGm: true })).not.toThrow();
});

test("an older imported sheet cannot shed its blocks to count as one of its own", () => {
  const old = premade();
  delete old.origin;
  const { state, play } = game(old);
  expect(reasonOf(() => play(wren, save()))).toBe("not-allowed");
  expect(reasonOf(() => play(wren, { type: "goal.set", character: "wren", text: "my own" }))).toBe("not-allowed");
  play(wren, pick("GOAL-ALPHA"));
  expect(state.characters["wren"]?.goal?.text).toBe("GOAL-ALPHA");
});

test("an older sheet of one's own stays one after it gains a block with options", () => {
  const old = entered();
  delete old.origin;
  const { play } = game(premade(), old);
  play(osk, { type: "character.background", character: "osk", sections: [vows("GOAL-BETA")] });
  play(osk, { type: "goal.set", character: "osk", text: "Still my own" });
});

test("an existing tick on an imported sheet is its current goal", () => {
  const { state, play } = game(premade({ background: [vows("GOAL-BETA")] }));
  expect(seen(state, wren, "wren")?.goal).toEqual({ text: "GOAL-BETA", source: "sheet" });
  expect(reasonOf(() => play(wren, pick("GOAL-ALPHA")))).toBe("not-allowed");
  play(gm, achieve("wren"));
  expect(slots(state, "wren")).toBe(1);
  expect(seen(state, wren, "wren")?.goalsAchieved).toEqual(["GOAL-BETA"]);
});

test("after an achieved goal the GM allows another, never one already achieved", () => {
  const { state, play } = game();
  expect(reasonOf(() => play(gm, achieve("wren")))).toBe("invalid");
  expect(reasonOf(() => play(gm, allow))).toBe("invalid");
  play(wren, pick("GOAL-ALPHA"));
  expect(reasonOf(() => play(wren, achieve("wren")))).toBe("not-allowed");
  play(gm, achieve("wren"));
  expect(reasonOf(() => play(gm, achieve("wren")))).toBe("invalid");
  expect(seen(state, wren, "wren")?.goal).toEqual({ text: "GOAL-ALPHA", source: "sheet", achieved: true });
  expect(reasonOf(() => play(wren, pick("GOAL-BETA")))).toBe("not-allowed");
  expect(reasonOf(() => play(wren, allow))).toBe("not-allowed");
  play(gm, allow);
  expect(reasonOf(() => play(gm, allow))).toBe("invalid");
  expect(seen(state, wren, "wren")?.goalAllowed).toBe(true);
  expect(reasonOf(() => play(wren, pick("GOAL-ALPHA")))).toBe("not-allowed");
  play(wren, pick("GOAL-BETA"));
  expect(seen(state, wren, "wren")?.goalAllowed).toBeUndefined();
  expect(seen(state, wren, "wren")?.background).toEqual([vows("GOAL-BETA")]);
  expect(reasonOf(() => play(wren, pick("GOAL-GAMMA")))).toBe("not-allowed");
});

test("allowing also frees a wrong tap, and the allowance ends with the achievement", () => {
  const { play } = game();
  play(wren, pick("GOAL-ALPHA"));
  play(gm, allow);
  play(wren, pick("GOAL-BETA"));
  play(gm, allow);
  play(gm, achieve("wren"));
  expect(reasonOf(() => play(wren, pick("GOAL-GAMMA")))).toBe("not-allowed");
});

test("without a GM in the seat the owner marks and allows, and nobody else", () => {
  const { state, play } = game();
  play(wren, pick("GOAL-ALPHA"), false);
  expect(reasonOf(() => play(osk, achieve("wren"), false))).toBe("not-allowed");
  expect(reasonOf(() => play(osk, allow, false))).toBe("not-allowed");
  play(wren, achieve("wren"), false);
  play(wren, allow, false);
  expect(slots(state, "wren")).toBe(1);
});

test("the reward stops at the pool's maximum, and undo takes back exactly what was paid", () => {
  const full = premade({ pools: { "spell-slots": { value: 2, max: 2 } }, background: [vows("GOAL-ALPHA")] });
  const clamped = game(full);
  clamped.play(gm, achieve("wren"));
  expect(slots(clamped.state, "wren")).toBe(2);
  expect(replay(clamped.history.slice(0, -1)).characters["wren"]?.data.pools["spell-slots"]?.value).toBe(2);

  const paid = game();
  paid.play(wren, pick("GOAL-ALPHA"));
  paid.play(gm, achieve("wren"));
  const back = replay(paid.history.slice(0, -1));
  expect(back.characters["wren"]?.data.pools["spell-slots"]?.value).toBe(0);
  expect(back.characters["wren"]?.goal).toEqual({ text: "GOAL-ALPHA", source: "sheet" });
  expect(back.characters["wren"]?.achieved).toBeUndefined();
});

test("a reward from a shared pool goes to that pool", () => {
  const goal = definition.goal ?? { label: "", block: "", pool: "", amount: 1, die: 6, field: "" };
  const shared = { ...definition, goal: { ...goal, pool: "resolve-dice" } };
  const state = replay([
    { type: "character-added", id: "wren", seat: wren.seat, data: premade({ background: [vows("GOAL-ALPHA")] }) },
    { type: "shared-pool-added", pool: "resolve-dice", value: 3, max: 5 },
  ]);
  for (const event of resolve({ type: "goal.achieve", character: "wren" }, gm, state, { definition: shared, hasGm: true }))
    apply(state, event);
  expect(state.sharedPools["resolve-dice"]?.value).toBe(4);
});

test("a sheet of one's own sets a goal by number or words until it is achieved", () => {
  const { state, play } = game();
  const set = (over: { roll?: number; text?: string }): Command => ({ type: "goal.set", character: "osk", ...over });
  expect(reasonOf(() => play(wren, set({ roll: 1 })))).toBe("not-allowed");
  expect(reasonOf(() => play(gm, set({ roll: 1 })))).toBe("not-allowed");
  expect(reasonOf(() => play(osk, set({})))).toBe("invalid");
  expect(reasonOf(() => play(osk, set({ roll: 1, text: "both" })))).toBe("invalid");
  expect(reasonOf(() => play(osk, set({ roll: 7 })))).toBe("out-of-bounds");
  expect(reasonOf(() => play(osk, set({ roll: 3 })))).toBe("not-found");
  play(osk, set({ roll: 1 }));
  expect(seen(state, osk, "osk")?.goal).toEqual({ text: "Keep a lamp burning until dawn.", source: "roll" });
  play(osk, set({ roll: 2 }));
  play(osk, set({ text: "  Find the ferry. " }));
  expect(seen(state, osk, "osk")?.goal).toEqual({ text: "Find the ferry.", source: "typed" });
  play(gm, achieve("osk"));
  expect(slots(state, "osk")).toBe(1);
  expect(reasonOf(() => play(osk, set({ roll: 1 })))).toBe("not-allowed");
  expect(reasonOf(() => play(gm, { type: "goal.allow", character: "osk" }))).toBe("not-allowed");
  expect(reasonOf(() => play(osk, { type: "goal.pick", character: "osk", text: "GOAL-ALPHA" }))).toBe("not-allowed");
});

test("the table is chosen by the card value, and there may be none", () => {
  const { play } = game(premade(), entered({ fields: { calling: "Ferrier" } }));
  expect(reasonOf(() => play(osk, { type: "goal.set", character: "osk", roll: 1 }))).toBe("not-found");
  play(osk, { type: "character.field", character: "osk", field: "calling", value: " warden " });
  play(osk, { type: "goal.set", character: "osk", roll: 1 });
});

test("a new session ends a goal of one's own and leaves a pre-made's", () => {
  const { state, play } = game();
  play(wren, pick("GOAL-ALPHA"));
  play(osk, { type: "goal.set", character: "osk", text: "Tonight only" });
  play(gm, achieve("osk"));
  play(gm, { type: "session.end" });
  expect(seen(state, osk, "osk")?.goal?.achieved).toBe(true);
  play(gm, { type: "session.start", reset: [] });
  expect(seen(state, osk, "osk")?.goal).toBeUndefined();
  expect(seen(state, wren, "wren")?.goal?.text).toBe("GOAL-ALPHA");
  play(osk, { type: "goal.set", character: "osk", text: "Another night" });
});

test("others read a goal only once that part of the sheet is shared, and a hidden block stays hidden", () => {
  const { state, play } = game();
  play(wren, pick("GOAL-ALPHA"));
  play(gm, allow);
  play(wren, pick("GOAL-BETA"));
  play(gm, achieve("wren"));
  play(gm, allow);
  expect(seen(state, gm, "wren")).toMatchObject({ goal: { text: "GOAL-BETA" }, goalsAchieved: ["GOAL-BETA"], goalAllowed: true });
  expect(JSON.stringify(view(state, osk))).not.toContain("GOAL-");
  play(wren, { type: "share.set", section: "background", audience: "party" });
  expect(seen(state, osk, "wren")).toMatchObject({ goal: { text: "GOAL-BETA" }, goalsAchieved: ["GOAL-BETA"] });
  expect(seen(state, osk, "wren")?.goalAllowed).toBeUndefined();
  expect(seen(state, gm, "wren")?.origin).toBe("imported");
  expect(seen(state, osk, "wren")?.origin).toBeUndefined();
  expect(seen(state, gm, "wren")?.goalHidden).toBeUndefined();
  play(wren, save({ ...vows("GOAL-BETA"), gmHidden: true }));
  expect(seen(state, gm, "wren")?.goalHidden).toBe("achieved");
  expect(seen(state, osk, "wren")?.goalHidden).toBeUndefined();
  expect(seen(state, wren, "wren")?.goalHidden).toBeUndefined();
  for (const viewer of [gm, osk]) expect(JSON.stringify(view(state, viewer))).not.toContain("GOAL-BETA");
  expect(seen(state, wren, "wren")?.goal?.text).toBe("GOAL-BETA");
});

test("a system without goals shows none and takes no goal command", () => {
  const plain = { ...definition };
  delete plain.goal;
  delete plain.goalTables;
  const state = replay([{ type: "character-added", id: "wren", seat: wren.seat, data: premade({ background: [vows("GOAL-ALPHA")] }) }]);
  const seenPlain = project(state, wren, { ...table, definition: plain }).characters[0];
  expect(seenPlain).not.toHaveProperty("goal");
  for (const command of [pick("GOAL-ALPHA"), achieve("wren"), allow, { type: "goal.set", character: "wren", text: "x" } as const]) {
    expect(reasonOf(() => resolve(command as never, wren, state, { definition: plain, hasGm: false }))).toBe("not-found");
  }
});

test("a stored record from before goals replays and takes them", () => {
  const state = emptyState();
  apply(state, { type: "character-added", id: "wren", seat: wren.seat, data: sheet("Wren") });
  apply(state, { type: "session-started", values: [] });
  expect(seen(state, wren, "wren")).not.toHaveProperty("goal");
  run(state, wren, { type: "goal.set", character: "wren", text: "Start now" });
  expect(seen(state, wren, "wren")?.goal?.text).toBe("Start now");
});

const lines = (made: ReturnType<typeof game>, viewer: Viewer, hasGm = true) =>
  journal(made.recorded(), viewer, {
    notes: new Set(),
    partyPools: new Set(),
    gm: gm.seat,
    ...(definition.goal ? { goal: definition.goal } : {}),
    undo: undoRule(viewer, made.recorded(), hasGm),
  });

test("the journal tells the owner and the GM, and keeps the words from everyone else", () => {
  const made = game();
  made.play(wren, pick("GOAL-ALPHA"));
  made.play(gm, allow);
  made.play(wren, pick("GOAL-BETA"));
  made.play(gm, achieve("wren"));
  made.play(wren, { type: "share.set", section: "background", audience: "party" });
  expect(lines(made, wren).map((e) => [e.kind, e.what, e.text, e.amount])).toEqual([
    ["goal", "set", "GOAL-ALPHA", undefined],
    ["goal", "allowed", undefined, undefined],
    ["goal", "set", "GOAL-BETA", undefined],
    ["goal", "achieved", "GOAL-BETA", 1],
  ]);
  expect(lines(made, gm)[3]).toMatchObject({ who: "Wren", ref: "spell-slots", amount: 1, undo: true });
  expect(lines(made, osk)).toEqual([]);

  made.play(wren, save({ ...vows("GOAL-BETA"), gmHidden: true }));
  expect(JSON.stringify(lines(made, gm))).not.toContain("GOAL-");
  expect(JSON.stringify(lines(made, wren))).toContain("GOAL-BETA");
});

test("no player takes back a pick or an allowance, and only without a GM an achievement", () => {
  const made = game();
  made.play(wren, pick("GOAL-ALPHA"), false);
  made.play(wren, achieve("wren"), false);
  made.play(wren, allow, false);
  const last = made.recorded().slice(-3);
  const may = (viewer: Viewer, hasGm: boolean) => last.map(undoRule(viewer, made.recorded(), hasGm));
  expect(may(wren, true)).toEqual([false, false, false]);
  expect(may(wren, false)).toEqual([false, true, false]);
  // A later save of the sheet holds the tick, so taking a pick back would not free it: "allow" does.
  expect(may(gm, true)).toEqual([false, true, true]);
});

test("an achievement waits until the sheet holds the pool it pays", () => {
  const { state, play } = game(premade({ pools: {}, background: [vows("GOAL-ALPHA")] }));
  expect(reasonOf(() => play(gm, achieve("wren")))).toBe("invalid");
  expect(state.characters["wren"]?.achieved).toBeUndefined();
  play(wren, { type: "pool.max", character: "wren", pool: "spell-slots", max: 2 });
  play(gm, achieve("wren"));
  expect(state.characters["wren"]?.achieved).toEqual(["GOAL-ALPHA"]);
});

/** The fragment, with a goal paying into `pool` and an ability of Osk that reacts to it rising above nothing. */
function paying(pool: string) {
  const goal = { ...(definition.goal ?? { label: "", block: "", die: 6, field: "" }), pool, amount: 1 };
  const trigger = {
    event: { threshold: pool },
    scope: { kind: "party" as const },
    condition: null,
    type: "informational" as const,
    text: "Look up.",
  };
  return {
    ...definition,
    goal,
    pools: definition.pools.map((p) => (p.id === pool ? { ...p, thresholds: [{ above: 0, label: "Lit" }] } : p)),
    abilities: [{ id: "watcher", label: "Watcher", triggers: [trigger] }],
  };
}

test("a reward that crosses a threshold raises reminders, which go with it when undone", () => {
  const history: SessionEvent[] = [
    { type: "character-added", id: "wren", seat: wren.seat, data: premade({ background: [vows("GOAL-ALPHA")] }) },
    { type: "character-added", id: "osk", seat: osk.seat, data: entered({ abilities: [{ id: "watcher", label: "Watcher" }] }) },
  ];
  const state = replay(history);
  const made = resolve({ type: "goal.achieve", character: "wren" }, gm, state, {
    definition: paying("spell-slots"),
    hasGm: true,
  });
  expect(made).toHaveLength(1);
  const after = replay([...history, ...made]);
  expect(Object.values(after.reminders)).toMatchObject([{ owner: "osk", actor: "wren", text: "Look up." }]);
  expect(replay(history).reminders).toEqual({});
});

test("a reward from a pool players may not see leaves its name and number out of their journal", () => {
  const made = game(premade({ background: [vows("GOAL-ALPHA")] }));
  const hidden = paying("resolve-dice");
  made.history.push({ type: "shared-pool-added", pool: "resolve-dice", value: 0, max: 5 });
  apply(made.state, made.history.at(-1) as SessionEvent);
  made.history.push(...resolve({ type: "goal.achieve", character: "wren" }, gm, made.state, { definition: hidden, hasGm: true }));
  const achieved = (viewer: Viewer) => lines(made, viewer).find((e) => e.what === "achieved");
  expect(achieved(gm)).toMatchObject({ ref: "resolve-dice", amount: 1 });
  expect(achieved(wren)?.text).toBe("GOAL-ALPHA");
  expect(achieved(wren)).not.toHaveProperty("ref");
  expect(achieved(wren)).not.toHaveProperty("amount");
});
