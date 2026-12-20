import { type Command, MAX_ZONES } from "@hireling/shared";
import { expect, test } from "vitest";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import { CommandError } from "../src/session/commands.js";
import { journal } from "../src/session/journal.js";
import type { Viewer } from "../src/session/project.js";
import { createSessions } from "../src/session/service.js";
import type { SessionState } from "../src/session/state.js";
import { createSystemStore } from "../src/systems/store.js";
import { testDb } from "./helpers.js";
import { definition, gm, newGame, osk, run, view, wren } from "./session-fixtures.js";

const reasonOf = (work: () => unknown): string => {
  try {
    work();
    return "allowed";
  } catch (error) {
    return error instanceof CommandError ? error.reason : "crashed";
  }
};

/** A scene with three zones: the gate is next to the yard, the loft next to nothing. */
function zoned() {
  const state = newGame();
  const data = state.characters["wren"]?.data;
  if (data) data.fields["keywords"] = ["WARDEN"];
  const other = state.characters["osk"]?.data;
  if (other) other.abilities = [];
  run(state, gm, { type: "scene.add", name: "HIDDEN-SCENE", notes: "HIDDEN-NOTES" });
  const scene = state.scene as string;
  for (const name of ["Gate", "Yard", "Loft"]) run(state, gm, { type: "zone.add", scene, name });
  const [gate, yard, loft] = view(state, gm).zones.map((zone) => zone.id) as [string, string, string];
  run(state, gm, { type: "zone.link", scene, zone: gate, other: yard, next: true });
  return { state, scene, gate, yard, loft };
}

const place = (state: SessionState, character: string, zone: string | null, viewer: Viewer = gm) =>
  run(state, viewer, { type: "character.place", character, zone });

/** Osk tests while Wren holds the aura. */
function raised(state: SessionState) {
  state.reminders = {};
  run(state, osk, { type: "test.declare", who: { character: "osk" }, test: "saving-throw" });
  return view(state, wren).reminders;
}

test("the zones decide whether an aura is in range, asked about or out of it", () => {
  const { state, gate, yard, loft } = zoned();
  const asked = [expect.objectContaining({ range: { distance: 10, unit: "m" } })];
  const near = [expect.not.objectContaining({ range: expect.anything() })];

  expect(raised(state)).toEqual(asked);
  place(state, "wren", gate);
  expect(raised(state)).toEqual(asked);
  place(state, "osk", gate);
  expect(raised(state)).toEqual(near);
  place(state, "osk", yard);
  expect(raised(state)).toEqual(asked);
  place(state, "osk", loft);
  expect(raised(state)).toEqual([]);
  place(state, "wren", null);
  expect(raised(state)).toEqual(asked);
});

test("only the current scene's zones count", () => {
  const { state, scene, gate, loft } = zoned();
  place(state, "wren", gate);
  place(state, "osk", loft);
  run(state, gm, { type: "scene.add", name: "Elsewhere" });
  expect(view(state, wren).zones).toEqual([]);
  expect(raised(state)).toHaveLength(1);
  run(state, gm, { type: "scene.open", scene });
  expect(raised(state)).toEqual([]);
});

test("players see zone names and who is where, and nothing else of the scene", () => {
  const { state, gate } = zoned();
  place(state, "osk", gate);
  const seen = view(state, wren);
  expect(seen.zones[0]).toEqual({ id: gate, name: "Gate", characters: ["osk"] });
  expect(seen.scenes).toEqual([]);
  expect(JSON.stringify(seen)).not.toContain("HIDDEN");
  expect(view(state, gm).zones[0]?.next).toHaveLength(1);
  expect(view(state, wren, { hasGm: false }).zones[0]?.next).toHaveLength(1);
});

test("who may keep zones and who may place whom", () => {
  const { state, scene, gate, yard } = zoned();
  const commands: Command[] = [
    { type: "zone.add", scene, name: "Cellar" },
    { type: "zone.link", scene, zone: gate, other: yard, next: false },
    { type: "zone.remove", scene, zone: gate },
  ];
  for (const command of commands) expect(reasonOf(() => run(state, wren, command))).toBe("not-allowed");
  expect(reasonOf(() => place(state, "osk", gate, wren))).toBe("not-allowed");
  expect(reasonOf(() => place(state, "wren", gate, wren))).toBe("allowed");
  expect(reasonOf(() => place(state, "constructor", gate))).toBe("not-found");
  expect(reasonOf(() => place(state, "wren", "constructor"))).toBe("not-found");
  expect(reasonOf(() => run(state, wren, { type: "character.place", character: "osk", zone: gate }, false))).toBe("allowed");
  for (const command of commands) expect(reasonOf(() => run(state, wren, command, false))).toBe("allowed");
});

test("a scene takes no more than its zones, and a zone is not next to itself", () => {
  const { state, scene, gate } = zoned();
  for (let n = 3; n < MAX_ZONES; n++) run(state, gm, { type: "zone.add", scene, name: `Zone ${n}` });
  expect(reasonOf(() => run(state, gm, { type: "zone.add", scene, name: "One more" }))).toBe("out-of-bounds");
  expect(reasonOf(() => run(state, gm, { type: "zone.link", scene, zone: gate, other: gate, next: true }))).toBe("invalid");
});

test("removing a zone takes its placements and its neighbours with it", () => {
  const { state, scene, gate, yard } = zoned();
  place(state, "wren", gate);
  place(state, "osk", yard);
  run(state, gm, { type: "zone.remove", scene, zone: gate });
  expect(state.scenes[scene]?.places).toEqual({ osk: yard });
  expect(view(state, gm).zones[0]).toMatchObject({ id: yard, next: [] });
});

test("the journal says nothing about zones", () => {
  const { state, scene, gate } = zoned();
  const events = [
    { type: "zone-added", scene, id: gate, name: "Gate" },
    ...place(state, "wren", gate),
  ].map((payload, i) => ({ id: `e${i}`, position: i + 1, at: "2026-01-01T20:00:00Z", actor: null, payload }));
  expect(journal(events, gm, { notes: new Set(), partyPools: new Set(), undo: () => false })).toEqual([]);
});

test("a player takes back their own placement, and deleting a character takes it from the record", async () => {
  const db = await testDb();
  const app = await buildApp({ db });
  await createSystemStore(db).save(definition);
  const auth = createAdminAuth(db);
  const admin = `hireling_admin=${(await auth.claim((await auth.issueSetupCode()) ?? "", "correct horse battery"))?.session}`;
  const created = await app.inject({
    method: "POST",
    url: "/api/campaigns",
    headers: { cookie: admin },
    payload: { name: "Demo", systemId: "emberdeep", password: "the lantern road" },
  });
  const cookie = `hireling_table=${created.cookies.find((c) => c.name === "hireling_table")?.value}`;
  await app.inject({
    method: "POST",
    url: "/api/table/claim",
    headers: { cookie },
    payload: { playerName: "p", newCharacter: { name: "Ash", pools: { "hit-points": 8 } } },
  });
  const sessions = createSessions(db);
  const sessionId = (await db.query<{ id: string }>("SELECT id FROM game_sessions")).rows[0]?.id as string;
  const seat = (await db.query<{ id: string }>("SELECT id FROM seats")).rows[0]?.id as string;
  const player: Viewer = { seat, kind: "player" };
  const send = (command: Command) => sessions.command(sessionId, crypto.randomUUID(), player, command);
  const seen = () => sessions.view(sessionId, player);
  const character = (await seen()).characters[0]?.id as string;

  // With a GM at the table, a placement is still the player's to take back.
  await db.query("INSERT INTO seats (id, campaign_id, kind, display_name) SELECT gen_random_uuid(), id, 'gm', 'g' FROM campaigns");
  await sessions.system(sessionId, [
    { type: "scene-added", id: "s", name: "Ford" },
    { type: "zone-added", scene: "s", id: "a", name: "Bank" },
  ]);
  const { events } = await send({ type: "character.place", character, zone: "a" });
  expect((await seen()).zones[0]?.characters).toEqual([character]);
  await send({ type: "undo", event: events[0] as string });
  expect((await seen()).zones[0]?.characters).toEqual([]);

  await send({ type: "character.place", character, zone: "a" });
  expect(await sessions.erase(sessionId, character)).toBe(true);
  expect(JSON.stringify((await db.query("SELECT payload FROM events")).rows)).not.toContain(character);
  expect((await sessions.view(sessionId, player)).zones[0]?.characters).toEqual([]);
});
