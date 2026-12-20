// A deterministic table built through the public API and live channel, for tests.
// Every string in MARKERS must reach only the seats named beside it.
import type { Command, SessionView } from "@hireling/shared";

export const ADMIN_PASSWORD = "e2e admin password";
export const GM_PASSWORD = "e2e gm password";
export const PINS = { wren: "246810", tamsin: "135790" } as const;

export const MARKERS = {
  wrenBackground: "MARK-WREN-BACKGROUND", // Wren, GM
  wrenNote: "MARK-WREN-PRIVATE-NOTE", // Wren
  oskNote: "MARK-OSK-PARTY-NOTE", // everyone
  factForWren: "MARK-FACT-FOR-WREN", // Wren, GM
  factUnrevealed: "MARK-FACT-UNREVEALED", // GM
  hiddenNpc: "MARK-HIDDEN-NPC", // GM
  sceneName: "MARK-SCENE-NAME", // GM
  sceneNotes: "MARK-SCENE-NOTES", // GM
  listedNpc: "Toll keeper",
} as const;

export interface Actor {
  /** The `name=value` cookie pair of the seat. */
  cookie: string;
  /** The address this actor claims, so that rate limits count actors apart. */
  address: string;
}

export interface Table {
  campaignId: string;
  roomCode: string;
  gm: Actor | null;
  wren: Actor;
  osk: Actor;
  characters: { wren: string; osk: string; tamsin: string; brann: string };
}

let addresses = 0;
const nextAddress = () => `198.51.${Math.floor(++addresses / 250) % 250}.${(addresses % 250) + 1}`;

export async function call(
  base: string,
  actor: Actor | { cookie: string; address: string },
  method: string,
  path: string,
  body?: unknown,
): Promise<Response> {
  const response = await fetch(new URL(path, base), {
    method,
    headers: {
      cookie: actor.cookie,
      "x-forwarded-for": actor.address,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const set = response.headers.getSetCookie().map((entry) => entry.split(";")[0] as string);
  if (set.length > 0) {
    const jar = new Map(
      [...actor.cookie.split("; ").filter(Boolean), ...set].map((pair) => [pair.split("=")[0] as string, pair]),
    );
    actor.cookie = [...jar.values()].join("; ");
  }
  return response;
}

async function ok(response: Response): Promise<Response> {
  if (!response.ok) throw new Error(`${response.url} answered ${response.status}: ${await response.text()}`);
  return response;
}

export const newActor = (cookie = ""): Actor => ({ cookie, address: nextAddress() });

/** Signs in the instance admin, creating it first when a setup code is given. */
export async function admin(base: string, setupCode?: string): Promise<Actor> {
  const actor = newActor();
  const state = (await (await call(base, actor, "GET", "/api/admin/state")).json()) as { hasAdmin: boolean };
  if (!state.hasAdmin) {
    if (!setupCode) throw new Error("The instance has no admin and no setup code was given.");
    await ok(await call(base, actor, "POST", "/api/admin/setup", { code: setupCode, password: ADMIN_PASSWORD }));
  } else {
    await ok(await call(base, actor, "POST", "/api/admin/login", { password: ADMIN_PASSWORD }));
  }
  return actor;
}

/** One live connection that sends commands in order and keeps the last view. */
export async function connect(base: string, actor: Actor) {
  const url = new URL("/api/table/socket", base);
  url.protocol = url.protocol.replace("http", "ws");
  const socket = new WebSocket(url, {
    headers: { cookie: actor.cookie, origin: new URL(base).origin },
  } as unknown as string[]);
  const received: string[] = [];
  const waiting = new Map<string, (refused?: string) => void>();
  let view: SessionView | undefined;
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener("message", ({ data }) => {
      received.push(String(data));
      const message = JSON.parse(String(data)) as { type: string; id?: string; reason?: string; view?: SessionView };
      if (message.type === "view") {
        view = message.view;
        resolve();
      }
      if (message.id) waiting.get(message.id)?.(message.type === "refused" ? message.reason : undefined);
    });
    socket.addEventListener("close", ({ code }) => reject(new Error(`closed ${code}`)));
  });
  return {
    received,
    view: () => view as SessionView,
    send(command: Command): Promise<void> {
      const id = crypto.randomUUID();
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`no answer to ${command.type}`)), 10_000);
        waiting.set(id, (refused) => {
          clearTimeout(timer);
          if (refused) reject(new Error(`${command.type} refused: ${refused}`));
          else resolve();
        });
        socket.send(JSON.stringify({ type: "command", id, command }));
      });
    },
    close: () => socket.close(),
  };
}

export async function seedTable(
  base: string,
  asAdmin: Actor,
  { name, systemId = "emberdeep", withGm = true }: { name: string; systemId?: string; withGm?: boolean },
): Promise<Table> {
  const owner = newActor(asAdmin.cookie);
  const created = (await (
    await ok(await call(base, owner, "POST", "/api/campaigns", { name, systemId, password: GM_PASSWORD }))
  ).json()) as { id: string; roomCode: string };
  // The owner keeps only the seat cookie: a GM is not an admin.
  owner.cookie = owner.cookie
    .split("; ")
    .filter((pair) => pair.startsWith("hireling_table="))
    .join("; ");

  const definition = (await (await ok(await call(base, owner, "GET", "/api/table/definition"))).json()) as {
    pools: { id: string; scope: string; max?: number }[];
  };
  const pools = Object.fromEntries(definition.pools.filter((p) => p.scope === "entity").map((p) => [p.id, p.max ?? 8]));

  const join = async () => {
    const actor = newActor();
    await ok(await call(base, actor, "POST", "/api/join", { roomCode: created.roomCode }));
    return actor;
  };
  const player = async (playerName: string, character: string, pin?: string) => {
    const actor = await join();
    await ok(
      await call(base, actor, "POST", "/api/table/claim", {
        playerName,
        newCharacter: { name: character, pools },
        ...(pin ? { pin } : {}),
      }),
    );
    return actor;
  };

  if (withGm) await ok(await call(base, owner, "POST", "/api/table/claim", { playerName: "Gwen", gm: true }));
  const wren = await player("Ana", "Wren", PINS.wren);
  const osk = await player("Mira", "Osk");
  const tamsin = await player("Ben", "Tamsin", PINS.tamsin);
  const brann = await player("Cleo", "Brann");

  const sockets = { wren: await connect(base, wren), osk: await connect(base, osk) };
  const mine = (socket: Awaited<ReturnType<typeof connect>>) => {
    const found = socket.view().characters.find((c) => c.mine);
    if (!found) throw new Error("no character of their own");
    return found.id;
  };
  const idByName = (wanted: string) => {
    const found = sockets.wren.view().characters.find((c) => c.name === wanted);
    if (!found) throw new Error(`no character ${wanted}`);
    return found.id;
  };
  const characters = {
    wren: mine(sockets.wren),
    osk: mine(sockets.osk),
    tamsin: idByName("Tamsin"),
    brann: idByName("Brann"),
  };
  // The absent players have gone home.
  await ok(await call(base, tamsin, "POST", "/api/table/leave"));
  await ok(await call(base, brann, "POST", "/api/table/leave"));

  await sockets.wren.send({
    type: "character.background",
    character: characters.wren,
    sections: [{ heading: "Secrets", text: MARKERS.wrenBackground }],
  });
  await sockets.wren.send({ type: "note.add", text: MARKERS.wrenNote, audience: "owner" });
  await sockets.osk.send({ type: "note.add", text: MARKERS.oskNote, audience: "party" });

  let gm: Actor | null = null;
  const director = withGm ? await connect(base, owner) : sockets.wren;
  if (withGm) {
    gm = owner;
    const wrenSeat = director.view().characters.find((c) => c.id === characters.wren)?.seat;
    if (!wrenSeat) throw new Error("Wren has no seat");
    await director.send({ type: "fact.add", text: MARKERS.factForWren, to: [wrenSeat] });
    await director.send({ type: "fact.add", text: MARKERS.factUnrevealed, to: [] });
  }
  await director.send({ type: "scene.add", name: MARKERS.sceneName, notes: MARKERS.sceneNotes });
  const pool = { id: "hit-points", max: 9 };
  // Only a GM may put enemies on the table.
  if (withGm) await director.send({ type: "npc.add", label: MARKERS.listedNpc, count: 1, pool, listed: true });
  if (withGm) await director.send({ type: "npc.add", label: MARKERS.hiddenNpc, count: 2, pool, listed: false });
  const scene = director.view().scenes.find((s) => s.current);
  if (scene) {
    for (const zone of ["Near bank", "Far bank"]) await director.send({ type: "zone.add", scene: scene.id, name: zone });
  }

  sockets.wren.close();
  sockets.osk.close();
  if (withGm) director.close();
  return { campaignId: created.id, roomCode: created.roomCode, gm, wren, osk, characters };
}
