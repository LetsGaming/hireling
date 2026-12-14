import type { Command, SessionView } from "@hireling/shared";
import type { Page } from "@playwright/test";
import { definition, gmView, lobby, playerView } from "../test/table-data.ts";

export interface TableScenario {
  /** A server without a rulebook. */
  fresh?: boolean;
  seat?: "player" | "gm" | "none" | "unjoined";
  /** The connection drops after the first view and does not come back. */
  offline?: boolean;
  /** The server refuses every command. */
  refuse?: boolean;
  /** Further untouched entries in the GM's roster. */
  npcs?: number;
  /** Keeps only so many of the player's conditions. */
  conditions?: number;
  /** Adds so many more, for a strip that cannot show them all. */
  more?: number;
}

const LONG = "Wren Aldous-Carrow of the Seventh Stair";
const WORDS = "A keeper of the causeway lamps who has a great deal to say about each one of them and will not stop.";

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
        background: [{ heading: "Secrets", text: WORDS }],
        sharing: seat === "player" ? { "pool:vigour": "party" } : {},
        items: [{ label: "Brass lamp with a shutter that sticks in wet weather", note: "3" }],
        skills: { rowing: 2 },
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
    tally: seat === "gm" ? [] : [{ against: "Toll keeper", total: 12 }],
    facts: [{ id: "f1", text: WORDS, ...(seat === "gm" ? { to: ["seat-wren"] } : {}) }],
    notes: [
      ...base.notes,
      { id: "n2", text: WORDS, author: base.me.seat, mine: true, audience: ["seat-osk"] },
      { id: "n3", text: "Supercalifragilisticexpialidocious".repeat(3), author: base.me.seat, mine: true, audience: "owner" },
    ],
  };
}

const ENTRY = {
  id: "daze",
  title: "Daze above the Poise of a creature that has walked the causeway",
  summary: WORDS,
  text: `${WORDS}\n\n${"Supercalifragilisticexpialidocious".repeat(3)}`,
  page: 112,
  changed: true,
  off: true,
  original: { title: "Daze", summary: WORDS, text: WORDS },
  partOf: { id: "harm", title: "Harm and recovery" },
  sections: [{ id: "above", title: "Daze above Poise" }],
  connected: [{ type: "modifies", direction: "from", id: "spent", title: "Spent" }],
};
const HITS = [
  { id: "daze", title: ENTRY.title, summary: WORDS, page: 112, changed: true, off: true },
  { id: "spent", title: "Spent", summary: WORDS },
];

/** Answers REST and the socket as the server would, so the table screens can be laid out without one. */
export async function mockTableApi(page: Page, { seat = "player", offline = false, refuse = false, npcs = 0, conditions, more = 0, fresh = false }: TableScenario = {}) {
  const table = lobby(
    seat === "gm"
      ? { owner: true, mine: "seat-gm" }
      : seat === "none"
        ? {
            mine: null,
            owner: true,
            hasGm: false,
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
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/admin/state") return route.fulfill({ json: { hasAdmin: true, signedIn: false } });
    if (path === "/api/systems") return route.fulfill({ json: fresh ? [] : [{ id: "demo", name: "Demo system" }] });
    if (path === "/api/campaigns") return route.fulfill({ status: 201, json: { id: "c1", roomCode: "ABC234" } });
    if (seat === "unjoined") return route.fulfill({ status: 401, json: { error: "Join with a room code first." } });
    if (path === "/api/table") return route.fulfill({ json: table });
    if (path === "/api/table/definition") return route.fulfill({ json: definition });
    if (path === "/api/table/rules") {
      const q = new URL(route.request().url()).searchParams.get("q");
      return route.fulfill({ json: q === "grapnel" ? [] : HITS });
    }
    if (path.startsWith("/api/table/rules/")) return route.fulfill({ json: ENTRY });
    return route.fulfill({ status: 403, json: { error: "wrong-pin" } });
  });
  let connections = 0;
  let current: { socket: { send(data: string): void }; view: SessionView } | undefined;
  /** A change made by someone else arrives: a new view with `change` applied. */
  const push = (change: (view: SessionView) => void) => {
    if (!current) throw new Error("no connection yet");
    change(current.view);
    current.socket.send(JSON.stringify({ type: "view", revision: 2, view: current.view }));
  };
  await page.routeWebSocket(/\/api\/table\/socket$/, (socket) => {
    connections += 1;
    if (seat === "unjoined" || seat === "none") return void socket.close({ code: 4401 });
    if (offline && connections > 1) return void socket.close();
    let position = 0;
    socket.onMessage((data) => {
      const message = JSON.parse(String(data)) as { type: string; id?: string; command?: Command };
      if (message.type === "ping") return socket.send('{"type":"pong"}');
      socket.send(
        JSON.stringify(
          refuse
            ? { type: "refused", id: message.id, reason: "out-of-bounds" }
            : { type: "ack", id: message.id, positions: [++position] },
        ),
      );
    });
    const shown = view(seat);
    const mine = shown.characters[0];
    if (mine && conditions !== undefined) mine.conditions = mine.conditions?.slice(0, conditions) ?? [];
    for (let n = 1; n <= npcs; n++) {
      shown.npcs.push({ id: `x${n}`, label: `Extra ${n}`, listed: false, pools: { vigour: { value: 0, max: 6 } }, conditions: [] });
    }
    for (let n = 1; n <= more; n++) mine?.conditions?.push({ instance: `more${n}`, text: `Condition number ${n}` });
    current = { socket, view: shown };
    socket.send(JSON.stringify({ type: "view", revision: 1, view: shown }));
    if (offline) setTimeout(() => void socket.close(), 200);
  });
  return { push };
}
