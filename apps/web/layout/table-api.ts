import type { Command, SessionView } from "@hireling/shared";
import type { Page } from "@playwright/test";
import { definition, gmView, lobby, playerView } from "../test/table-data.ts";
import { serveByNetworkName } from "./network.ts";
import { picture, PICTURES } from "./pictures.ts";

const NOTICE =
  "This work includes material from a document by its publisher, available at https://example.com/a-long-address/that-does-not-wrap-by-itself/at-all. It is licensed under an open licence.";

export interface TableScenario {
  /** This phone has a character it has not finished adding. */
  draft?: boolean;
  /** A server without a rulebook. */
  fresh?: boolean;
  seat?: "player" | "gm" | "none" | "unjoined";
  /** The connection drops after the first view and does not come back. */
  offline?: boolean;
  /** The server refuses every command. */
  refuse?: boolean;
  /** A new table: nobody has joined, and there is no scene, enemy or test yet. */
  empty?: boolean;
  /** Further untouched entries in the GM's roster. */
  npcs?: number;
  /** Keeps only so many of the player's conditions. */
  conditions?: number;
  /** Adds so many more, for a strip that cannot show them all. */
  more?: number;
  /** The third session, paused or ended. */
  status?: "paused" | "ended";
  /** A table without a GM, with scenes. */
  noGm?: boolean;
  /** Before a seat is chosen, someone already runs the game. */
  gmTaken?: boolean;
  /** This phone gave the campaign's GM password. */
  manages?: boolean;
  /** This phone remembers several campaigns. */
  several?: boolean;
  /**
   * The system has goals. The player's character is a pre-made with one to pick or one picked, or a sheet
   * of their own with one to roll or one set. "hidden" keeps the words from the GM.
   */
  goal?: "pick" | "picked" | "roll" | "set" | "hidden";
  /** An adventure scene is running, with a fact to reveal and enemies without a tracker. */
  running?: boolean;
  /** Declarations of the player's that have no result yet. */
  openTest?: boolean;
  /** Milliseconds before REST answers and before the socket sends its first view, as on a slow network. */
  delay?: { rest?: number; socket?: number };
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

const LONG = "Wren Aldous-Carrow of the Seventh Stair";
/** Two weapons, so that the sheet's table of them is drawn with the numbers a book gives. */
const armed = (item: { id: string; label: string }) =>
  item.id === "boat-hook"
    ? { ...item, kind: "weapon-melee", stats: { Damage: "3+1d", AP: "0", Range: "1" }, traits: ["Hooking", "Two-handed"], skill: "rowing" }
    : item;
const SLING = { id: "sling", label: "Sling", kind: "weapon-ranged", stats: { Damage: "2+1d", AP: "0", Salvo: "1" }, skill: "rowing" };
const WORDS = "A keeper of the causeway lamps who has a great deal to say about each one of them and will not stop.";

const GOAL = { label: "Vow", block: "Vows", pool: "spark", amount: 1, die: 20, field: "calling" };
const GOAL_TABLES = [{ id: "warden", value: "Lamp Warden", rows: [{ roll: 1, text: WORDS }] }];

/** The player's character as a phone at a table with goals would get it. */
function withGoal(shown: SessionView, state: NonNullable<TableScenario["goal"]>, seat: "player" | "gm") {
  const mine = shown.characters[0];
  if (!mine) return;
  const premade = state === "pick" || state === "picked" || state === "hidden";
  mine.origin = premade ? "imported" : "entered";
  if (premade) {
    const picked = state !== "pick";
    const choices = [
      { text: "Light the beacon before the thaw.", kept: picked },
      { text: WORDS, kept: false },
      { text: "Find the keeper.", kept: false },
    ];
    if (!(state === "hidden" && seat === "gm")) {
      mine.background?.push({ heading: "Vows", text: picked ? (choices[0]?.text ?? "") : "", choose: 1, most: 1, choices });
    }
    mine.goalsAchieved = ["Find the keeper."];
  }
  if (state === "set") {
    mine.background?.push({ heading: "Vows", text: WORDS, choose: 1, most: 1, choices: [{ text: WORDS, kept: true }] });
  }
  if (state === "picked") mine.goal = { text: "Light the beacon before the thaw.", source: "sheet" };
  if (state === "set") mine.goal = { text: WORDS, source: "roll" };
  if (state === "hidden") mine.goalHidden = "set";
}

function view(seat: "player" | "gm"): SessionView {
  const base = seat === "gm" ? gmView() : playerView();
  const [wren, osk] = base.characters as [SessionView["characters"][number], SessionView["characters"][number]];
  return {
    ...base,
    characters: [
      {
        ...wren,
        name: LONG,
        conditions: [
          { instance: "c1", condition: "shaken" },
          { instance: "c2", text: "Soaked through from the long walk over the causeway" },
        ],
        abilities: [{ id: "a", label: "Lamplight Vow", text: WORDS }],
        background: [
          { heading: "Secrets", text: WORDS },
          {
            heading: "Aims",
            text: "Light the beacon.",
            choose: 1,
            choices: [
              { text: "Light the beacon.", kept: true },
              { text: WORDS, kept: false },
            ],
          },
        ],
        sharing: seat === "player" ? { "pool:vigour": "party" } : {},
        items: [{ label: "Brass lamp with a shutter that sticks in wet weather", note: "3" }, { id: "boat-hook", label: "Boat hook" }, { label: "Sling" }],
        skills: { rowing: 2 },
        derived: { pace: 6, guard: 4 },
        own: [
          { id: "own-1", kind: "attribute", label: "Standing with the ferry families", value: 2 },
          { id: "own-2", kind: "skill", label: "Whistling", value: 1 },
        ],
      },
      { ...osk, abilities: [{ id: "a", label: "Ferry Sense" }] },
    ],
    npcs: seat === "gm" ? base.npcs : [{ id: "keeper", label: "Toll keeper" }],
    abilityRules: [
      {
        character: wren.id,
        ability: "a",
        setting: "always",
        triggers: [
          {
            event: { test: "saving-throw", on: "declared" },
            scope: { kind: "ally-aura", range: 10, unit: "m" },
            condition: null,
            type: "informational",
            text: WORDS,
          },
        ],
      },
    ],
    tests:
      seat === "gm"
        ? [
            { id: "t1", character: wren.id, test: "saving-throw", outcome: "passed", mine: false },
            { id: "t2", character: osk.id, test: "skill-test", skill: "rowing", mine: false },
          ]
        : [],
    zones: [
      { id: "z1", name: "The long causeway below the toll house", characters: [wren.id, osk.id], ...(seat === "gm" ? { next: ["z2"] } : {}) },
      { id: "z2", name: "Supercalifragilisticexpialidocious".repeat(2), characters: [], ...(seat === "gm" ? { next: ["z1"] } : {}) },
      { id: "z3", name: "Loft", characters: [], ...(seat === "gm" ? { next: [] } : {}) },
    ],
    sharedChanges: {},
    tally: seat === "gm" ? [] : [{ against: "Toll keeper", total: 12 }],
    facts: [{ id: "f1", text: WORDS, ...(seat === "gm" ? { to: ["seat-wren"] } : {}) }],
    notes: [
      ...base.notes,
      { id: "n2", text: WORDS, author: base.me.seat, mine: true, audience: ["seat-osk"] },
      { id: "n3", text: "Supercalifragilisticexpialidocious".repeat(3), author: base.me.seat, mine: true, audience: "owner" },
    ],
  };
}

const at = "2026-03-02T19:30:00.000Z";
/** A value typed over, one calculated, one without a formula, and a pool's calculated maximum. */
const DERIVED = [
  { id: "guard", label: "Guard", ruleEntry: "nerve", formula: { terms: [{ attribute: "nerve" }] } },
  { id: "composure", label: "Composure under a sustained bombardment", formula: { terms: [{ attribute: "nerve", factor: 2 }] } },
  { id: "pace", label: "Pace" },
  { id: "most-vigour", label: "Vigour", pool: "vigour", formula: { terms: [{ attribute: "nerve" }] } },
];

const JOURNAL = [
  { id: "e1", at, session: 1, kind: "session", what: "ended" },
  { id: "e2", at, session: 3, kind: "session", what: "started" },
  { id: "e3", at, session: 3, kind: "condition", who: LONG, text: WORDS, what: "added" },
  { id: "e4", at, session: 3, kind: "pool", who: LONG, ref: "vigour", amount: -2, by: LONG, undo: true },
  { id: "e8", at, session: 3, kind: "npc", text: LONG, what: "removed", npc: "gone", undo: true },
  { id: "e5", at, session: 3, kind: "test", who: LONG, ref: "saving-throw", what: "failed" },
  { id: "e6", at, session: 3, kind: "note", text: WORDS },
  { id: "e9", at, session: 3, kind: "sheet", part: "maximum", who: LONG, ref: "vigour", amount: 9, undo: true },
  { id: "e10", at, session: 3, kind: "sheet", part: "score", who: LONG, text: "Standing with the ferry families", amount: 3 },
  { id: "e11", at, session: 3, kind: "npc", text: LONG, what: "added", undo: true },
  { id: "e12", at, session: 3, kind: "test", who: LONG, ref: "skill-test", skill: "rowing", what: "declared" },
  {
    id: "e13",
    at,
    session: 3,
    kind: "pool",
    who: LONG,
    ref: "vigour",
    amount: 3,
    steps: [
      { id: "e13", at, session: 3, kind: "pool", who: LONG, ref: "vigour", amount: 1, undo: true },
      { id: "e14", at, session: 3, kind: "pool", who: LONG, ref: "vigour", amount: 2, undo: true },
    ],
  },
  {
    id: "e15",
    at,
    session: 3,
    kind: "setup",
    who: LONG,
    steps: [{ id: "e15", at, session: 3, kind: "sheet", part: "background", who: LONG, text: "Secrets", picked: WORDS }],
  },
  { id: "e7", at, session: 2, kind: "damage", text: "Toll keeper", amount: 3 },
];

const SCENES = [
  { id: "s1", name: "The toll house at the far end of the causeway", current: true, notes: WORDS },
  { id: "s2", name: "Ferry landing", current: false, source: "adventure:1" },
];

const ADVENTURE = {
  scenes: [
    {
      title: LONG,
      page: 12,
      text: `${WORDS}\n\n${WORDS}`,
      npcs: [{ name: "Supercalifragilisticexpialidocious".repeat(2), count: 6, pools: { vigour: 9, daze: 4 }, entry: "daze" }],
      links: [
        { id: "daze", title: LONG },
        { id: "spent", title: "Supercalifragilisticexpialidocious".repeat(2) },
      ],
      tests: [
        { category: "saving-throw", difficulty: 3 },
        { category: "skill-test", skill: "rowing" },
        { category: "Supercalifragilisticexpialidocious".repeat(2), difficulty: 4 },
      ],
      facts: [
        { title: LONG, text: WORDS },
        { title: "A long one", text: `${WORDS} `.repeat(20) },
      ],
    },
    { title: "Ferry landing", page: 14, text: "", npcs: [], tests: [], facts: [] },
  ],
};

const ASSETS = [
  { id: "a1", kind: "enemy", name: `Toll keeper of ${LONG}`, version: 2, pools: { vigour: 9, daze: 4 }, note: WORDS },
  { id: "a2", kind: "item", name: "Supercalifragilisticexpialidocious".repeat(2), version: 1 },
  { kind: "enemy", name: "Toll hound", version: 1, pools: { vigour: 3 }, fromBook: true },
];

const node = (id: string, title: string, children: object[] = [], more: object = {}) => ({ id, title, page: 112, children, ...more });
/** A book's contents, with names too long for a line and a chapter that holds the entry being read. */
const CONTENTS = {
  sections: [
    node("chapter", "Supercalifragilisticexpialidocious chapter of harm", [
      node("harm", "Harm and recovery after a night on the causeway", [
        node("daze", "Daze above the Poise of a creature that has walked the causeway", [node("above", "Daze above Poise")]),
      ]),
      node("spent", "Spent", [], { audience: "gm" }),
    ]),
    node("gear", "Gear", [node("lamp", "Lamp")], { audience: "gm", picture: { id: "00000000-0000-4000-8000-000000000001", width: 900, height: 600 } }),
    node("alone", "A section that stands alone"),
  ],
  terms: [{ id: "zeal", title: "Zeal", children: [] }],
};

const ENTRY = {
  pictures: PICTURES,
  id: "daze",
  title: "Daze above the Poise of a creature that has walked the causeway",
  summary: WORDS,
  text: [
    `**Effect:** ${WORDS}`,
    "Supercalifragilisticexpialidocious".repeat(3),
    `- ${WORDS}\n- A short one`,
    "1.\tRoll\n2.\tAdd",
    // Wider than a phone, so that the table has to scroll by itself.
    "| Name of the weapon | Harm | Pierce | Reach | Traits |\n| --- | --- | --- | --- | --- |\n| Supercalifragilisticexpialidocious | 3+1d | 0 | 8/16/24 | Quiet, Reload |",
  ].join("\n\n"),
  page: 112,
  changed: true,
  off: true,
  source: { kind: "variant", name: "Supercalifragilisticexpialidocious".repeat(2).slice(0, 60), page: 112 },
  original: { title: "Daze", summary: WORDS, text: WORDS },
  partOf: { id: "harm", title: "Harm and recovery" },
  path: [
    { id: "chapter", title: "Supercalifragilisticexpialidocious chapter of harm" },
    { id: "harm", title: "Harm and recovery" },
  ],
  previous: { id: "harm", title: "Harm and recovery after a night on the causeway" },
  next: { id: "spent", title: "Supercalifragilisticexpialidocious" },
  mentions: [{ id: "spent", title: "Roll" }],
  parts: [
    {
      id: "above",
      title: "Daze above the Poise of a creature that has walked the causeway",
      summary: WORDS,
      text: `${WORDS}\n\n**Tier:** 2\n\n**Keywords:** ${"Supercalifragilisticexpialidocious".repeat(2)}\n\n**Gear:** ${WORDS}`,
      depth: 1,
      mentions: [],
      pictures: PICTURES,
    },
    { id: "deeper", title: "A deeper section", summary: WORDS, depth: 2, changed: true as const, mentions: [], pictures: [] },
  ],
  sections: [{ id: "above", title: "Daze above Poise" }],
  connected: [
    { type: "modifies", direction: "from", id: "spent", title: "Spent" },
    ...["Soaked", "Breather", "Dread", "Winded", "Recovery after a night of rest"].map((title, at) => ({
      type: "reference",
      direction: "to",
      id: `more-${at}`,
      title,
    })),
  ],
};
const HITS = [
  { id: "daze", title: ENTRY.title, summary: WORDS, page: 112, changed: true, off: true },
  { id: "spent", title: "Spent", summary: WORDS },
];

/** Answers REST and the socket as the server would, so the table screens can be laid out without one. */
/** A sheet half copied, in the longest words. */
export const DRAFT = {
  name: LONG,
  fields: { calling: "Lamp Warden", keywords: ["Warden", "Supercalifragilisticexpialidocious"] },
  intro: WORDS,
  attributes: { nerve: 3 },
  skills: { rowing: 2 },
  own: [{ id: "own-1", kind: "attribute", label: "Standing with the ferry families", value: 2 }],
  abilities: [{ id: "free-1", label: "Lamplight Vow", text: WORDS }],
  items: [{ label: "Brass lamp with a shutter that sticks in wet weather", note: "3" }, { id: "boat-hook", label: "Boat hook" }, { label: "Sling" }],
  background: [
    { heading: "Secrets", text: WORDS },
    { heading: "Bonds", text: "", choose: 1, most: 1, choices: [{ text: WORDS, kept: false }] },
  ],
  pools: { vigour: { value: 0, max: 8 }, "own-2": { value: 2, max: 2, label: "Favours owed by the ferry families" } },
};

export async function mockTableApi(page: Page, { seat = "player", offline = false, refuse = false, npcs = 0, conditions, more = 0, fresh = false, status, noGm = false, gmTaken = false, manages = false, running = false, openTest = false, several = false, draft = false, empty = false, goal, delay }: TableScenario = {}) {
  const table = lobby(
    seat === "gm"
      ? { manages: true, mine: "seat-gm" }
      : seat === "none"
        ? {
            mine: null,
            manages,
            hasGm: gmTaken,
            characters: [
              {
                id: "wren",
                name: LONG,
                fields: { calling: "Lamp Warden", keywords: ["Warden", "Lampborn", "Causeway"] },
                intro: WORDS,
                heldBy: null,
                pin: false,
              },
              { id: "osk", name: "Osk Ferrow", fields: { calling: "Guild Runner" }, heldBy: "Mira", pin: true },
              { id: "bryn", name: "Bryn Cotter", fields: {}, heldBy: "Jo", pin: false },
            ],
          }
        : {},
  );
  if (empty) {
    table.characters = table.characters.map((character) => {
      const free = { ...character, heldBy: null };
      delete free.mine;
      return free;
    });
  }
  /**
   * The offline scenario loses its connection once the phone has its view. A phone asks the lobby when it
   * starts and again when a view arrives, shows the view only after that second answer, and drops a view
   * whose connection closes before it. So the view waits for the first answer, and the connection for the
   * one after the view.
   */
  let answered = false;
  let held: (() => void) | undefined;
  let lose: (() => void) | undefined;
  let losing: ReturnType<typeof setTimeout> | undefined;
  await serveByNetworkName(page);
  await page.route("**/api/**", async (route) => {
    if (delay?.rest) await sleep(delay.rest);
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/admin/state") return route.fulfill({ json: { hasAdmin: true, signedIn: false } });
    if (path === "/api/systems") return route.fulfill({ json: fresh ? [] : [{ id: "demo", name: "Demo system", attribution: NOTICE }] });
    if (path === "/api/campaigns") return route.fulfill({ status: 201, json: { id: "c1", roomCode: "ABC234" } });
    if (path === "/api/table/campaigns") {
      const remembered = [
        { id: "c1", name: LONG, active: true, seat: "player", character: LONG },
        { id: "c2", name: "Supercalifragilisticexpialidocious".repeat(2), active: false, seat: "gm" },
        { id: "c3", name: "Ferry", active: false, seat: null },
      ];
      return route.fulfill({ json: several ? remembered : [] });
    }
    // The library is read without a seat.
    if (path.includes("/pictures/")) return picture(route);
    if (path.startsWith("/api/library/")) {
      if (path.endsWith("/contents")) return route.fulfill({ json: CONTENTS });
      const [, id] = path.split("/rules");
      if (id === "/hidden") return route.fulfill({ status: 404, json: { error: "Not found." } });
      // The book as it is: nothing a campaign did to the entry.
      const campaign = ["off", "changed", "source", "original"];
      const read = Object.fromEntries(Object.entries(ENTRY).filter(([key]) => !campaign.includes(key)));
      if (id) return route.fulfill({ json: { ...read, book: false } });
      const q = new URL(route.request().url()).searchParams.get("q");
      return route.fulfill({ json: q === "grapnel" ? [] : HITS.map(({ id, title, summary, page }) => ({ id, title, summary, page, audience: "gm" })) });
    }
    if (seat === "unjoined") return route.fulfill({ status: 401, json: { error: "Join with a room code first." } });
    if (path === "/api/table") {
      clearTimeout(losing);
      await route.fulfill({ json: table });
      answered = true;
      const send = held;
      held = undefined;
      if (send) send();
      else if (lose) losing = setTimeout(lose, 200);
      return;
    }
    if (path === "/api/table/draft") {
      const sent = route.request().method() === "PUT" ? (route.request().postDataJSON() as object) : null;
      // As the server does, a new draft holds only what was sent.
      if (sent) return route.fulfill({ json: { ...(draft ? DRAFT : { name: "" }), ...sent } });
      return draft ? route.fulfill({ json: DRAFT }) : route.fulfill({ status: 404, json: { error: "not-found" } });
    }
    if (path === "/api/table/characters/wren/preview") {
      return route.fulfill({ json: { ...DRAFT, id: "wren", background: undefined, derived: { pace: 6 } } });
    }
    if (path === "/api/table/definition") {
      const presets = [{ id: "reed", label: "Supercalifragilisticexpialidocious reed walker of the causeway" }];
      const goals = goal ? { goal: GOAL, goalTables: GOAL_TABLES } : {};
      const items = [...definition.items.map(armed), SLING];
      return route.fulfill({
        json: { ...definition, ...goals, items, presets, derived: DERIVED, system: { ...definition.system, attribution: NOTICE } },
      });
    }
    if (path === "/api/table/journal") return route.fulfill({ json: JOURNAL });
    if (path === "/api/table/adventure") {
      return seat === "gm" ? route.fulfill({ json: ADVENTURE }) : route.fulfill({ status: 404, json: { error: "Not found." } });
    }
    if (path.startsWith("/api/table/adventure/scenes/")) return route.fulfill({ status: 204 });
    if (path === "/api/table/assets") {
      if (route.request().method() === "POST") return route.fulfill({ status: 201, json: { id: "a3" } });
      // As the server does it: the book and the numbers are the GM's.
      const asked = new URL(route.request().url()).searchParams.get("q");
      const seen = ASSETS.filter((asset) => (asset.fromBook ? seat === "gm" && asked : true));
      return route.fulfill({ json: seat === "gm" ? seen : seen.map((asset) => ({ ...asset, pools: undefined })) });
    }
    if (path === "/api/table/rules") {
      const q = new URL(route.request().url()).searchParams.get("q");
      return route.fulfill({ json: q === "grapnel" ? [] : HITS });
    }
    if (path === "/api/table/contents") return route.fulfill({ json: CONTENTS });
    if (path.startsWith("/api/table/rules/")) return route.fulfill({ json: ENTRY });
    return route.fulfill({ status: 403, json: { error: "wrong-pin" } });
  });
  let connections = 0;
  let dropped = false;
  let current: { socket: { send(data: string): void; close(): Promise<void> | void }; view: SessionView } | undefined;
  /** A change made by someone else arrives: a new view with `change` applied. */
  const push = (change: (view: SessionView) => void) => {
    if (!current) throw new Error("no connection yet");
    change(current.view);
    current.socket.send(JSON.stringify({ type: "view", revision: 2, view: current.view }));
  };
  /** The connection is lost now and does not come back. */
  const drop = () => {
    if (!current) throw new Error("no connection yet");
    dropped = true;
    void current.socket.close();
  };
  await page.routeWebSocket(/\/api\/table\/socket$/, (socket) => {
    connections += 1;
    if (seat === "unjoined" || seat === "none") return void socket.close({ code: 4401 });
    if (dropped || (offline && connections > 1)) return void socket.close();
    let position = 0;
    socket.onMessage((data) => {
      const message = JSON.parse(String(data)) as { type: string; id?: string; command?: Command };
      if (message.type === "ping") return socket.send('{"type":"pong"}');
      socket.send(
        JSON.stringify(
          refuse
            ? { type: "refused", id: message.id, reason: "out-of-bounds" }
            : { type: "ack", id: message.id, events: [`e${++position}`] },
        ),
      );
    });
    const shown = view(seat);
    shown.session = { number: 3, status: status ?? "open" };
    shown.resets = definition.pools.filter((pool) => pool.scope === "entity").map((pool) => pool.id);
    if (seat === "gm" || noGm) shown.scenes = SCENES;
    // One player's phone is away, so that its mark is drawn at every size.
    if (seat === "gm") shown.connected = ["seat-gm", "seat-osk"];
      if (running) {
        shown.scenes = SCENES.map((scene, index) => (index ? scene : { ...scene, source: "adventure:0" }));
        shown.facts.push({ id: "f2", text: WORDS, to: [], meant: "wren" });
        for (const n of [1, 2]) shown.npcs.push({ id: `b${n}`, label: `Reed stalker ${n}`, listed: false, pools: {}, conditions: [] });
      }
    if (noGm) {
      shown.hasGm = false;
      shown.zones = shown.zones.map((zone) => ({ ...zone, next: [] }));
    }
    if (seat === "player" && !noGm) shown.gmSeat = "seat-gm";
    if (openTest) shown.tests.push({ id: "t3", character: "wren", test: "skill-test", skill: "own-2", skillName: "Whistling", mine: true });
    const mine = shown.characters[0];
    if (mine && conditions !== undefined) mine.conditions = mine.conditions?.slice(0, conditions) ?? [];
    for (let n = 1; n <= npcs; n++) {
      shown.npcs.push({ id: `x${n}`, label: `Extra ${n}`, listed: false, pools: { vigour: { value: 0, max: 6 } }, conditions: [] });
    }
    if (empty) Object.assign(shown, { scenes: [], npcs: [], zones: [], tests: [], connected: ["seat-gm"] });
    for (let n = 1; n <= more; n++) mine?.conditions?.push({ instance: `more${n}`, text: `Condition number ${n}` });
    if (goal) withGoal(shown, goal, seat === "gm" ? "gm" : "player");
    const first = () => {
      current = { socket, view: shown };
      socket.send(JSON.stringify({ type: "view", revision: 1, view: shown }));
      if (offline) {
        lose = () => {
          lose = undefined;
          void socket.close();
        };
      }
    };
    if (delay?.socket) setTimeout(first, delay.socket);
    else if (offline && !answered) held = first;
    else first();
  });
  return { push, drop };
}
