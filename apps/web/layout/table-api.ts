import type { Command, SessionView } from "@hireling/shared";
import type { Page } from "@playwright/test";
import { definition, gmView, lobby, playerView } from "../test/table-data.ts";

export interface TableScenario {
  seat?: "player" | "gm" | "none" | "unjoined";
  /** The connection drops after the first view and does not come back. */
  offline?: boolean;
  /** The server refuses every command. */
  refuse?: boolean;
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
      },
      { ...osk, abilities: [{ id: "a", label: "Ferry Sense" }] },
    ],
    facts: [{ id: "f1", text: WORDS, ...(seat === "gm" ? { to: ["seat-wren"] } : {}) }],
    notes: [
      ...base.notes,
      { id: "n2", text: WORDS, author: base.me.seat, mine: true, audience: ["seat-osk"] },
      { id: "n3", text: "Supercalifragilisticexpialidocious".repeat(3), author: base.me.seat, mine: true, audience: "owner" },
    ],
  };
}

/** Answers REST and the socket as the server would, so the table screens can be laid out without one. */
export async function mockTableApi(page: Page, { seat = "player", offline = false, refuse = false }: TableScenario = {}) {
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
    if (path === "/api/systems") return route.fulfill({ json: [{ id: "demo", name: "Demo system" }] });
    if (seat === "unjoined") return route.fulfill({ status: 401, json: { error: "Join with a room code first." } });
    if (path === "/api/table") return route.fulfill({ json: table });
    if (path === "/api/table/definition") return route.fulfill({ json: definition });
    return route.fulfill({ status: 403, json: { error: "wrong-pin" } });
  });
  let connections = 0;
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
    socket.send(JSON.stringify({ type: "view", revision: 1, view: view(seat) }));
    if (offline) setTimeout(() => void socket.close(), 200);
  });
}
