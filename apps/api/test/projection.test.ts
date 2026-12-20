import { describe, expect, test } from "vitest";
import { apply, type SessionState } from "../src/session/state.js";
import { definition, gm, newGame, osk, run, view, wren } from "./session-fixtures.js";

const json = (value: unknown) => JSON.stringify(value);
const addNpcs = (state: SessionState, listed = true) =>
  run(state, gm, { type: "npc.add", label: "Wight", count: 2, pool: { id: "hit-points", max: 22 }, listed }).map(
    (event) => (event as { id: string }).id,
  );

describe("characters", () => {
  test("the owner and the GM see the whole sheet", () => {
    const state = newGame();
    for (const viewer of [wren, gm]) {
      expect(view(state, viewer).characters[0]).toMatchObject({
        background: [{ text: "WREN-SECRET" }],
        pools: { "hit-points": { value: 2, max: 8 } },
      });
    }
  });

  test("another player sees the public card only", () => {
    const other = view(newGame(), osk).characters[0];
    expect(other).toEqual({
      id: "wren",
      seat: wren.seat,
      mine: false,
      name: "Wren",
      fields: { calling: "Warden" },
      intro: "Wren keeps the lamp.",
      pools: {},
    });
  });

  test("sharing opens exactly the shared section to exactly the chosen people", () => {
    const state = newGame();
    run(state, wren, { type: "share.set", section: "pool:hit-points", audience: [osk.seat] });
    run(state, wren, { type: "share.set", section: "intro", audience: "owner" });
    const seen = view(state, osk).characters[0];
    expect(seen?.pools).toEqual({ "hit-points": { value: 2, max: 8 } });
    expect(seen?.intro).toBeUndefined();
    expect(json(view(state, osk))).not.toContain("WREN-SECRET");
    expect(view(state, { seat: "seat-third", kind: "player" }).characters[0]?.pools).toEqual({});
  });
});

describe("NPCs", () => {
  test("keep their pools in the definition's order, whatever order the stored state came back in", () => {
    const state = newGame();
    const [first] = addNpcs(state);
    const npc = state.npcs[first as string];
    const [one, two] = definition.pools.map((pool) => pool.id);
    if (!npc || !one || !two) throw new Error("fixture");
    npc.pools = { [two]: { value: 0, max: 3 }, extra: { value: 0, max: 1 }, [one]: { value: 0, max: 3 } };
    expect(Object.keys(view(state, gm).npcs[0]?.pools ?? {})).toEqual([one, two, "extra"]);
  });

  test("players see the names of listed ones and nothing else", () => {
    const state = newGame();
    const [first] = addNpcs(state);
    run(state, gm, { type: "pool.change", target: { kind: "npc", id: first as string }, pool: "hit-points", delta: 22 });
    run(state, gm, { type: "npc.down", npc: first as string, down: true });
    expect(view(state, wren).npcs).toEqual([
      { id: first, label: "Wight 1" },
      { id: expect.any(String), label: "Wight 2" },
    ]);
  });

  test("an unlisted one does not exist for players", () => {
    const state = newGame();
    const before = view(state, wren);
    addNpcs(state, false);
    expect(view(state, wren)).toEqual(before);
    expect(view(state, gm).npcs).toHaveLength(2);
  });

  test("a full pool only suggests down, to the GM", () => {
    const state = newGame();
    const [first] = addNpcs(state);
    run(state, gm, { type: "pool.change", target: { kind: "npc", id: first as string }, pool: "hit-points", delta: 22 });
    expect(view(state, gm).npcs[0]).toMatchObject({ suggestDown: true, down: false });
  });

  test("an enemy going down changes nothing a player sees", () => {
    const state = newGame();
    const [first] = addNpcs(state);
    const before = view(state, wren);
    run(state, gm, { type: "npc.down", npc: first as string, down: true });
    expect(view(state, wren)).toEqual(before);
  });
});

describe("damage and tally", () => {
  test("a player sees their own hits, the GM sees the pool fill, nobody else learns anything", () => {
    const state = newGame();
    const [first] = addNpcs(state);
    const osksView = view(state, osk);
    run(state, wren, { type: "damage.log", against: "x", npc: first as string, pool: "hit-points", amount: 7 });
    expect(view(state, wren).tally).toEqual([{ against: "Wight 1", total: 7 }]);
    expect(view(state, gm).npcs[0]?.pools).toEqual({ "hit-points": { value: 7, max: 22 } });
    expect(view(state, osk)).toEqual(osksView);
    expect(view(state, wren).npcs[0]).toEqual({ id: first, label: "Wight 1" });
  });

  test("without a GM the party shares the tally and no pool total exists", () => {
    const state = newGame();
    run(state, wren, { type: "damage.log", against: "Toll keeper", pool: "hit-points", amount: 9 }, false);
    run(state, osk, { type: "damage.log", against: "Toll keeper", pool: "hit-points", amount: 6 }, false);
    expect(view(state, osk, { hasGm: false }).tally).toEqual([{ against: "Toll keeper", total: 15 }]);
  });
});

describe("facts, notes and shared pools", () => {
  test("a fact reaches only the players it was revealed to", () => {
    const state = newGame();
    const [added] = run(state, gm, { type: "fact.add", text: "THE-CLUE", to: [] });
    expect(json(view(state, wren))).not.toContain("THE-CLUE");
    run(state, gm, { type: "fact.reveal", fact: (added as { id: string }).id, to: [wren.seat] });
    expect(view(state, wren).facts).toEqual([{ id: expect.any(String), text: "THE-CLUE" }]);
    expect(json(view(state, osk))).not.toContain("THE-CLUE");
  });

  test("who a fact is meant for is told to the GM alone, even once it is revealed", () => {
    const state = newGame();
    const [added] = run(state, gm, { type: "fact.add", text: "THE-CLUE", to: [] });
    const fact = (added as { id: string }).id;
    run(state, gm, { type: "fact.meant", fact, character: "wren" });
    expect(view(state, gm).facts[0]?.meant).toBe("wren");
    for (const player of [wren, osk]) expect(view(state, player).facts).toEqual([]);
    run(state, gm, { type: "fact.reveal", fact, to: [wren.seat, osk.seat] });
    for (const player of [wren, osk]) {
      expect(view(state, player).facts).toEqual([{ id: fact, text: "THE-CLUE" }]);
      expect(json(view(state, player))).not.toContain("meant");
    }
    run(state, gm, { type: "fact.meant", fact, character: null });
    expect(view(state, gm).facts[0]).not.toHaveProperty("meant");
  });

  test("a private note stays with its author, even from the GM", () => {
    const state = newGame();
    run(state, wren, { type: "note.add", text: "PRIVATE-NOTE", audience: "owner" });
    expect(json(view(state, gm))).not.toContain("PRIVATE-NOTE");
    expect(json(view(state, osk))).not.toContain("PRIVATE-NOTE");
    expect(view(state, wren).notes).toHaveLength(1);
  });

  test("the GM's pool is not sent to players, and an unlisted pool counts as the GM's", () => {
    const state = newGame();
    expect(Object.keys(view(state, wren).sharedPools)).toEqual(["resolve-dice"]);
    expect(Object.keys(view(state, wren, { partyPools: new Set() }).sharedPools)).toEqual([]);
    expect(Object.keys(view(state, gm).sharedPools)).toEqual(["resolve-dice", "gloom"]);
  });
});

test("an event whose subject was undone is ignored on replay", () => {
  const state = newGame();
  apply(state, { type: "pool-changed", target: { kind: "npc", id: "gone" }, pool: "hit-points", delta: 3 });
  apply(state, { type: "note-shared", note: "gone", audience: "party" });
  expect(view(state, gm).npcs).toEqual([]);
});

describe("scenes", () => {
  test("hold who is at the table, and keep their names from players while there is a GM", () => {
    const state = newGame();
    run(state, gm, { type: "scene.add", name: "THE-HIDDEN-ROOM" });
    addNpcs(state);
    expect(view(state, wren).scenes).toEqual([]);
    expect(json(view(state, wren))).not.toContain("THE-HIDDEN-ROOM");
    expect(view(state, gm).scenes).toEqual([{ id: expect.any(String), name: "THE-HIDDEN-ROOM", current: true }]);

    run(state, gm, { type: "scene.add", name: "Next" });
    expect(view(state, gm).npcs).toEqual([]);
    expect(view(state, wren).npcs).toEqual([]);
    run(state, gm, { type: "scene.open", scene: view(state, gm).scenes[0]?.id as string });
    expect(view(state, wren).npcs).toHaveLength(2);
  });

  test("belong to the whole party when there is no GM", () => {
    const state = newGame();
    run(state, wren, { type: "scene.add", name: "The ferry" }, false);
    expect(view(state, osk, { hasGm: false }).scenes).toMatchObject([{ name: "The ferry", current: true }]);
    expect(() => run(state, wren, { type: "scene.add", name: "x" })).toThrow();
  });
});

test("the first scene keeps who was already at the table", () => {
  const state = newGame();
  addNpcs(state);
  run(state, gm, { type: "scene.add", name: "First" });
  expect(view(state, gm).npcs).toHaveLength(2);
});

test("the GM renames and removes enemies and scenes, and gives an enemy a pool later", () => {
  const state = newGame();
  run(state, gm, { type: "scene.add", name: "Dock" });
  run(state, gm, { type: "npc.add", label: "Wight", count: 2, listed: false });
  const [first, second] = view(state, gm).npcs;
  run(state, gm, { type: "npc.rename", npc: first?.id as string, label: "Toll keeper" });
  run(state, gm, { type: "npc.pool", npc: first?.id as string, pool: "hit-points", max: 9 });
  run(state, gm, { type: "npc.remove", npc: second?.id as string });
  expect(view(state, gm).npcs).toEqual([expect.objectContaining({ label: "Toll keeper", pools: { "hit-points": { value: 0, max: 9 } } })]);

  const scene = view(state, gm).scenes[0]?.id as string;
  run(state, gm, { type: "scene.rename", scene, name: "Ferry" });
  expect(view(state, gm).scenes[0]?.name).toBe("Ferry");
  run(state, gm, { type: "scene.remove", scene });
  expect(view(state, gm).scenes).toEqual([]);
  expect(view(state, gm).npcs).toEqual([]);
  expect(() => run(state, wren, { type: "npc.remove", npc: first?.id as string })).toThrow();
});

test("an emptied GM seat lets players keep scenes without reading what the GM wrote", () => {
  const state = newGame();
  run(state, gm, { type: "scene.add", name: "The ferry", notes: "THE-SECRET" });
  const seen = view(state, wren, { hasGm: false, gmSecrets: true });
  expect(seen.scenes).toMatchObject([{ name: "The ferry" }]);
  expect(json(seen)).not.toContain("THE-SECRET");
});

test("an emptied GM seat shows players the running scene and their own, not the GM's other scenes", () => {
  const state = newGame();
  run(state, gm, { type: "scene.add", name: "THE-AMBUSH" });
  run(state, gm, { type: "scene.add", name: "The ferry" });
  run(state, wren, { type: "scene.add", name: "Our camp" }, false);
  run(state, wren, { type: "scene.open", scene: String(Object.keys(state.scenes)[1]) }, false);
  const seen = view(state, wren, { hasGm: false, gmSecrets: true });
  expect(seen.scenes.map((scene) => scene.name)).toEqual(["The ferry", "Our camp"]);
});

describe("blocks with options", () => {
  const seeded = () => {
    const state = newGame();
    run(state, wren, {
      type: "character.background",
      character: "wren",
      sections: [
        { heading: "Secrets", text: "PLAIN-SECRET" },
        {
          heading: "Aims",
          text: "",
          choose: 1,
          note: "NOTE-TEXT",
          choices: [
            { text: "PICKED-AIM", kept: true },
            { text: "UNPICKED-AIM", kept: false },
          ],
        },
        { heading: "Vault", text: "VAULT-SECRET", gmHidden: true },
        {
          heading: "Oaths",
          text: "",
          gmHidden: true,
          choices: [
            { text: "HIDDEN-PICK", kept: true },
            { text: "HIDDEN-REST", kept: false },
          ],
        },
      ],
    });
    return state;
  };
  const never = ["UNPICKED-AIM", "NOTE-TEXT", "Vault", "VAULT-SECRET", "Oaths", "HIDDEN-PICK", "HIDDEN-REST"];

  test("the owner reads every block and option", () => {
    const seen = json(view(seeded(), wren));
    for (const part of [...never, "PICKED-AIM", "PLAIN-SECRET"]) expect(seen).toContain(part);
  });

  test("the GM reads the picked options only, and nothing of a block kept from the GM", () => {
    const state = seeded();
    const seen = view(state, gm);
    expect(seen.characters[0]?.background).toEqual([
      { heading: "Secrets", text: "PLAIN-SECRET" },
      { heading: "Aims", text: "PICKED-AIM", choices: [{ text: "PICKED-AIM", kept: true }] },
    ]);
    for (const part of never) expect(json(seen)).not.toContain(part);
  });

  test("another player with the background shared gets no more than the GM", () => {
    const state = seeded();
    expect(json(view(state, osk))).not.toContain("PICKED-AIM");
    run(state, wren, { type: "share.set", section: "background", audience: "party" });
    const seen = json(view(state, osk));
    expect(seen).toContain("PICKED-AIM");
    for (const part of never) expect(seen).not.toContain(part);
  });

  test("a GM who edits the text does not wipe what the GM cannot see", () => {
    const state = seeded();
    const sent = view(state, gm).characters[0]?.background ?? [];
    run(state, gm, {
      type: "character.background",
      character: "wren",
      sections: [
        ...sent.map((part) => (part.choices ? part : { ...part, text: "GM-EDIT" })),
        { heading: "Added", text: "NEW", gmHidden: true },
      ],
    });
    const stored = view(state, wren).characters[0]?.background;
    expect(stored?.map((part) => part.heading)).toEqual(["Secrets", "Aims", "Vault", "Oaths", "Added"]);
    expect(stored?.[0]?.text).toBe("GM-EDIT");
    expect(stored?.[1]?.choices).toHaveLength(2);
    expect(stored?.[1]?.note).toBe("NOTE-TEXT");
    expect(stored?.[3]?.choices).toHaveLength(2);
    // What the GM adds must stay readable by the GM.
    expect(stored?.[4]?.gmHidden).toBeUndefined();
  });

  test("a GM removing every plain block leaves the others", () => {
    const state = seeded();
    run(state, gm, { type: "character.background", character: "wren", sections: [] });
    expect(view(state, wren).characters[0]?.background?.map((part) => part.heading)).toEqual(["Aims", "Vault", "Oaths"]);
  });
});
