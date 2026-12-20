import type { Lobby, PublicDefinition, SessionView } from "@hireling/shared";

/** Invented, and shaped like a system with two harm pools, a pool to spend and a party pool. */
export const definition: PublicDefinition = {
  system: { id: "demo", name: "Demo system" },
  attributes: [{ id: "nerve", label: "Nerve", ruleEntry: "nerve" }],
  skills: [{ id: "rowing", label: "Rowing", ruleEntry: "rowing" }],
  pools: [
    { id: "vigour", label: "Vigour", scope: "entity", role: "harm", mark: "slash", valueWord: "lost", min: 0, maxFrom: "sheet", reset: "rest" },
    {
      id: "daze",
      label: "Daze",
      scope: "entity",
      role: "harm",
      mark: "cross",
      ruleEntry: "daze",
      valueWord: "taken",
      min: 0,
      maxFrom: "sheet",
      thresholds: [{ above: 4, label: "Spent" }],
      reset: "rest",
    },
    { id: "spark", label: "Spark", scope: "entity", role: "own", valueWord: "held", min: 0, maxFrom: "sheet", reset: "rest" },
    { id: "resolve-dice", label: "Resolve dice", scope: "party", role: "party", valueWord: "held", min: 0, max: 5, reset: "none" },
  ],
  conditions: [{ id: "shaken", label: "Shaken", ruleEntry: "shaken", modifiers: [{ target: "nerve", value: -1 }] }],
  testCategories: [
    { id: "saving-throw", label: "Saving Throw", attribute: "nerve", outcomes: ["passed", "failed"] },
    { id: "skill-test", label: "Skill Test", picksSkill: true, outcomes: ["passed"] },
  ],
  abilities: [{ id: "ferry-sense", label: "Ferry Sense", ruleEntry: "ferry-sense" }],
  items: [{ id: "boat-hook", label: "Boat hook", ruleEntry: "boat-hook" }],
  keywords: [{ id: "warden", label: "Warden", ruleEntry: "warden" }],
  cardFields: [
    { id: "portrait", label: "Portrait", kind: "image" },
    { id: "calling", label: "Calling", kind: "text" },
    { id: "keywords", label: "Keywords", kind: "list" },
    { id: "introduction", label: "Introduction", kind: "intro" },
  ],
};

const pools = (vigour: number) => ({
  vigour: { value: vigour, max: 8 },
  daze: { value: 1, max: 6 },
  spark: { value: 1, max: 2 },
});

export function playerView({ vigour = 2, seat = "seat-wren" } = {}): SessionView {
  return {
    session: { number: 1, status: "open" },
    resets: [],
    me: { seat, kind: "player" },
    hasGm: true,
    characters: [
      {
        id: "wren",
        seat,
        mine: true,
        name: "Wren Aldous",
        fields: { calling: "Lamp Warden" },
        intro: "Keeps the vigil.",
        attributes: { nerve: 3 },
        abilities: [],
        items: [],
        background: [],
        pools: pools(vigour),
        conditions: [],
        sharing: {},
      },
      { id: "osk", seat: "seat-osk", mine: false, name: "Osk Ferrow", fields: {}, pools: { vigour: { value: 3, max: 8 } } },
    ],
    npcs: [],
    scenes: [],
    zones: [],
    reminders: [],
    tests: [],
    abilityRules: [],
    sharedPools: { "resolve-dice": { value: 3, max: 5 } },
    sharedChanges: {},
    tally: [],
    facts: [],
    notes: [{ id: "n1", text: "The keeper wants a token.", author: "seat-osk", mine: false }],
  };
}

export function gmView(): SessionView {
  const player = playerView();
  return {
    ...player,
    me: { seat: "seat-gm", kind: "gm" },
    characters: player.characters.map((c) => ({ ...c, mine: false, conditions: [], pools: pools(2) })),
    npcs: [
      { id: "w1", label: "Wight 1", listed: false, pools: { vigour: { value: 3, max: 3 } }, conditions: [], down: true },
      {
        id: "w2",
        label: "Wight 2",
        listed: false,
        pools: { vigour: { value: 1, max: 3 } },
        conditions: [{ instance: "c1", condition: "shaken" }],
        down: false,
      },
      {
        id: "keeper",
        label: "Toll keeper",
        listed: true,
        pools: { vigour: { value: 6, max: 6 } },
        conditions: [],
        down: false,
        suggestDown: true,
      },
    ],
    facts: [{ id: "f1", text: "The toll is a ruse.", to: ["seat-wren"] }],
    notes: [],
  };
}

export function lobby(over: Partial<Lobby> = {}): Lobby {
  return {
    campaign: { id: "c1", name: "Demo campaign", roomCode: "ABC234" },
    manages: false,
    hasPassword: true,
    hasGm: true,
    mine: "seat-wren",
    characters: [
      { id: "wren", name: "Wren Aldous", fields: { calling: "Lamp Warden" }, intro: "Keeps the vigil.", heldBy: "Ana", pin: false, mine: true },
      { id: "osk", name: "Osk Ferrow", fields: {}, heldBy: "Mira", pin: true },
    ],
    ...over,
  };
}
