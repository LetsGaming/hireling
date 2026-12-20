import type { Command, SessionView } from "@hireling/shared";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ApiError } from "../src/admin/api.ts";
import { createSessionStore, type SocketLike, uuid } from "../src/table/store.ts";
import { definition, gmView, lobby, playerView } from "./table-data.ts";

class FakeSocket implements SocketLike {
  sent: { type: string; id?: string; command?: Command }[] = [];
  closed = false;
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  send(data: string) {
    this.sent.push(JSON.parse(data) as FakeSocket["sent"][number]);
  }
  close() {
    this.closed = true;
  }
  receive(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
  view(view: SessionView = playerView()) {
    this.receive({ type: "view", revision: 1, view });
  }
  ack(events = ["e1"], id = this.commands().at(-1)?.id) {
    this.receive({ type: "ack", id, events });
  }
  drop(code = 1006) {
    this.onclose?.({ code });
  }
  commands() {
    return this.sent.filter((m) => m.type === "command");
  }
}

const memory = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
};

let sockets: FakeSocket[];
let storage: ReturnType<typeof memory>;
let ids = 0;

/** What the server says about this phone's seat. */
let seat: Parameters<typeof lobby>[0] = {};

function start() {
  seat = {};
  const store = createSessionStore({
    connect: () => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket;
    },
    storage,
    load: { lobby: async () => lobby(seat), definition: async () => definition },
    newId: () => `id-${++ids}`,
  });
  store.start();
  return store;
}
const socket = () => sockets.at(-1) as FakeSocket;
const mine = (store: ReturnType<typeof start>, pool = "vigour") =>
  store.view?.characters.find((c) => c.mine)?.pools[pool]?.value;
const hurt = (delta = 1, pool = "vigour"): Command => ({
  type: "pool.change",
  target: { kind: "character", id: "wren" },
  pool,
  delta,
});
const label = { done: "Vigour now 3 of 8 lost", short: "Vigour +1" };

beforeEach(() => {
  vi.useFakeTimers();
  sockets = [];
  storage = memory();
  ids = 0;
});
afterEach(() => vi.useRealTimers());

describe("connection", () => {
  test("is synced once the first view arrives", () => {
    const store = start();
    expect(store.status).toBe("connecting");
    socket().view();
    expect(store.status).toBe("synced");
    expect(mine(store)).toBe(2);
  });

  test("pings every 10 seconds and reconnects when nothing answers", () => {
    const store = start();
    socket().view();
    vi.advanceTimersByTime(10_000);
    expect(socket().sent).toEqual([{ type: "ping" }]);
    socket().receive({ type: "pong" });
    vi.advanceTimersByTime(10_000);
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(10_000);
    expect(socket().closed).toBe(true);
    expect(store.status).toBe("offline");
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(2);
  });

  test("backs off between attempts and starts over after a view", () => {
    start();
    socket().drop();
    vi.advanceTimersByTime(1000);
    socket().drop();
    vi.advanceTimersByTime(1999);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(3);
    socket().view();
    socket().drop();
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(4);
  });

  test("resyncs on wake with a fresh socket, without showing offline", () => {
    const store = start();
    socket().view();
    store.wake();
    expect(sockets[0]?.closed).toBe(true);
    expect(sockets).toHaveLength(2);
    expect(store.status).toBe("synced");
  });

  test("stops and forgets everything when the seat is gone", async () => {
    const store = start();
    socket().view();
    seat = { mine: null };
    socket().drop(4401);
    await vi.advanceTimersByTimeAsync(0);
    expect(store.status).toBe("unseated");
    expect(store.view).toBeNull();
    expect([...storage.data.keys()]).toEqual([]);
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(1);
  });

  test("says how many unsent changes went with a lost seat", async () => {
    const store = start();
    socket().view();
    socket().drop();
    store.send(hurt(), label);
    vi.advanceTimersByTime(1000);
    seat = { mine: null };
    socket().drop(4401);
    await vi.advanceTimersByTimeAsync(0);
    expect(store.dropped).toBe(1);
  });

  test("shows the last view of this phone when there is no network", () => {
    const first = start();
    socket().view();
    first.stop();
    const again = start();
    expect(mine(again)).toBe(2);
    socket().drop();
    expect(again.status).toBe("offline");
  });
});

describe("commands", () => {
  test("sends one at a time, in order, each with its own id", () => {
    const store = start();
    socket().view();
    store.send(hurt(), label);
    store.send(hurt(), label);
    expect(socket().commands()).toHaveLength(1);
    socket().ack();
    expect(socket().commands().map((m) => m.id)).toEqual(["id-1", "id-2"]);
  });

  test("shows a change at once and keeps it between the ack and the view", () => {
    const store = start();
    socket().view();
    store.send(hurt(), label);
    expect(mine(store)).toBe(3);
    socket().ack();
    expect(mine(store)).toBe(3);
    socket().view(playerView({ vigour: 3 }));
    expect(mine(store)).toBe(3);
  });

  test("offers undo after an ack, and undoes every position", () => {
    const store = start();
    socket().view();
    store.send(hurt(), label);
    socket().ack(["e4", "e5"]);
    expect(store.last).toMatchObject({ label: label.done, pools: ["wren:vigour"] });
    store.undo();
    expect(socket().commands().at(-1)?.command).toEqual({ type: "undo", event: "e5" });
    socket().ack(["e6"]);
    expect(socket().commands().at(-1)?.command).toEqual({ type: "undo", event: "e4" });
    socket().ack(["e7"]);
    expect(store.last).toBeNull();
    expect(store.notice).toBe("Undone.");
  });

  test("leaves the offer to undo on the screen the change was made on", () => {
    const store = start();
    socket().view();
    store.send(hurt(), label);
    socket().ack(["e1"]);
    store.leftScreen();
    expect(store.last).toBeNull();
    expect(store.notice).toBe("");
    // A change still on its way belongs to the screen it arrives on.
    store.send(hurt(), label);
    store.leftScreen();
    socket().ack(["e2"]);
    expect(store.last).toMatchObject({ events: ["e2"] });
  });

  test("undoes only the reveal of a fact that was typed and revealed at once", () => {
    const store = start();
    socket().view();
    store.send({ type: "fact.add", text: "The bell is hollow.", to: ["seat-osk"] }, label);
    socket().ack(["e1", "e2"]);
    store.undo();
    expect(socket().commands().at(-1)?.command).toEqual({ type: "undo", event: "e2" });
    socket().ack(["e3"]);
    expect(socket().commands().filter((c) => c.command?.type === "undo")).toHaveLength(1);
  });

  test("lists a refused command with Retry and Discard, and retries with the same id", () => {
    const store = start();
    socket().view();
    store.send(hurt(), label);
    const id = socket().commands()[0]?.id;
    socket().receive({ type: "refused", id, reason: "out-of-bounds" });
    expect(store.failed).toMatchObject([{ id, short: "Vigour +1", reason: "out-of-bounds" }]);
    expect(mine(store)).toBe(2);
    store.retry(id as string);
    expect(socket().commands().at(-1)?.id).toBe(id);
    socket().receive({ type: "refused", id, reason: "out-of-bounds" });
    store.discard(id as string);
    expect(store.failed).toEqual([]);
  });

  test("reports a refused undo without offering to retry it", () => {
    const store = start();
    socket().view();
    store.send(hurt(), label);
    socket().ack(["e1"]);
    store.undo();
    socket().receive({ type: "refused", id: socket().commands().at(-1)?.id, reason: "not-found" });
    expect(store.failed).toEqual([]);
    expect(store.notice).toBe("That cannot be undone.");
  });
});

describe("what is said and kept", () => {
  const scene = (count: number) => ({ ...playerView(), sceneChange: { count, by: "GM", mine: false } });

  test("an undone scene change is not said as a new one", () => {
    const store = start();
    socket().view(scene(1));
    socket().view(scene(2));
    expect(store.heard).toContain("by GM");
    vi.advanceTimersByTime(7000);
    socket().view(scene(1));
    expect(store.heard).toBeNull();
  });

  test.each(["offline", "synced"])("a GM's copy goes when the app comes forward after half a day, %s before", async (before) => {
    const store = start();
    socket().view(gmView());
    await vi.advanceTimersByTimeAsync(0);
    if (before === "offline") store.drop();
    vi.setSystemTime(Date.now() + 13 * 60 * 60 * 1000);
    store.wake();
    expect(store.view).toBeNull();
    expect(store.stale).toBe(true);
    socket().view(gmView());
    expect(store.view).not.toBeNull();
    expect(store.stale).toBe(false);
  });

  test("a GM who was heard from lately keeps the copy", () => {
    const store = start();
    socket().view(gmView());
    vi.setSystemTime(Date.now() + 13 * 60 * 60 * 1000);
    socket().receive({ type: "pong" });
    store.wake();
    expect(store.view).not.toBeNull();
  });
});

describe("offline", () => {
  const offline = () => {
    const store = start();
    socket().view();
    socket().drop();
    return store;
  };
  const reconnect = () => {
    vi.advanceTimersByTime(1000);
    socket().view();
  };

  test("queues own pools, notes and spends, and shows them", () => {
    const store = offline();
    expect(store.send(hurt(), label)).toBe(true);
    expect(store.send(hurt(-1, "spark"), { done: "", short: "Spark -1" })).toBe(true);
    expect(store.send({ type: "note.add", text: "Ask her", audience: "owner" }, { done: "", short: "Note" })).toBe(true);
    expect(mine(store)).toBe(3);
    expect(mine(store, "spark")).toBe(0);
    expect(store.view?.notes.at(-1)).toMatchObject({ text: "Ask her", waiting: true });
    expect(store.waiting).toBe(3);
  });

  test("takes the last change still waiting back, and keeps Undo for the last one sent after a reconnect", () => {
    const store = offline();
    store.send(hurt(), label);
    store.send(hurt(), label);
    expect(mine(store)).toBe(4);
    store.undo();
    expect(store.waiting).toBe(1);
    expect(mine(store)).toBe(3);
    reconnect();
    socket().ack();
    expect(store.notice).toBe("Connected again. 1 change sent.");
    expect(store.last).not.toBeNull();
  });

  test("refuses party pools, conditions, NPCs, reveals, sharing and undo", () => {
    const store = offline();
    const refused: Command[] = [
      { type: "pool.change", target: { kind: "shared" }, pool: "resolve-dice", delta: 1 },
      { type: "pool.change", target: { kind: "character", id: "osk" }, pool: "vigour", delta: 1 },
      { type: "condition.add", target: { kind: "character", id: "wren" }, condition: "shaken" },
      { type: "npc.add", label: "Wight", count: 1, listed: false },
      { type: "fact.add", text: "x", to: [] },
      { type: "share.set", section: "intro", audience: "owner" },
    ];
    for (const command of refused) expect(store.send(command, label), command.type).toBe(false);
    expect(store.waiting).toBe(0);
  });

  test("replays the queue once after reconnect, in order, with the original ids, across a reload", () => {
    const first = offline();
    first.send(hurt(), label);
    first.send({ type: "note.add", text: "n", audience: "party" }, label);
    first.stop();
    const store = start();
    expect(store.waiting).toBe(2);
    expect(socket().commands()).toEqual([]);
    socket().view();
    socket().ack();
    socket().ack();
    expect(socket().commands().map((m) => [m.id, m.command?.type])).toEqual([
      ["id-1", "pool.change"],
      ["id-2", "note.add"],
    ]);
    expect(store.notice).toBe("Connected again. 2 changes sent.");
    socket().drop();
    reconnect();
    expect(socket().commands()).toEqual([]);
  });

  test("sends a command whose answer was lost again with the same id", () => {
    const store = start();
    socket().view();
    store.send(hurt(), label);
    const id = socket().commands()[0]?.id;
    socket().drop();
    reconnect();
    expect(socket().commands().map((m) => m.id)).toEqual([id]);
  });

  test("does not leave a party change unconfirmed without saying so", () => {
    const store = start();
    socket().view();
    store.send({ type: "pool.change", target: { kind: "shared" }, pool: "resolve-dice", delta: 1 }, label);
    socket().drop();
    expect(store.failed).toMatchObject([{ reason: "unconfirmed" }]);
    reconnect();
    expect(socket().commands()).toEqual([]);
  });

  test("never sends what was queued for another seat", () => {
    const first = offline();
    first.send(hurt(), label);
    first.stop();
    start();
    socket().view(playerView({ seat: "seat-other" }));
    expect(socket().commands()).toEqual([]);
  });
});

test("ids are version 4 UUIDs without a secure page", () => {
  expect(uuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(uuid()).not.toBe(uuid());
});

describe("several campaigns", () => {
  const here = lobby().campaign.id;
  let pointer: string | null;
  function startIn() {
    const store = createSessionStore({
      connect: () => {
        const socket = new FakeSocket();
        sockets.push(socket);
        return socket;
      },
      storage,
      load: {
        lobby: async () => ({ ...lobby(seat), campaign: { ...lobby().campaign, id: pointer ?? here } }),
        definition: async () => definition,
      },
      newId: () => `id-${++ids}`,
      campaign: { current: () => pointer, learn: (id) => (pointer = id) },
    });
    store.start();
    return store;
  }
  beforeEach(() => {
    pointer = here;
    seat = {};
  });

  test("files unsent changes by campaign, and detaching keeps them", async () => {
    const store = startIn();
    socket().view();
    await vi.advanceTimersByTimeAsync(0);
    await offline();
    store.send(hurt(), label);
    store.detach();
    expect(store.view).toBeNull();
    pointer = "other";
    store.start();
    expect(store.waiting).toBe(0);
    store.detach();
    pointer = here;
    store.start();
    expect(store.waiting).toBe(1);
  });

  test("follows a campaign changed in another tab instead of reporting a lost seat", async () => {
    const store = startIn();
    socket().view();
    await vi.advanceTimersByTimeAsync(0);
    pointer = "other";
    socket().drop(4401);
    await vi.advanceTimersByTimeAsync(0);
    expect(store.status).toBe("connecting");
    expect(sockets).toHaveLength(2);
    expect(storage.data.has(`hireling.cache:${here}`)).toBe(true);
  });

  async function offline() {
    socket().drop();
    await vi.advanceTimersByTimeAsync(0);
  }
});

describe("a campaign that the phone and the server may disagree on", () => {
  const here = lobby().campaign.id;
  let pointer: string | null;
  /** The campaign the table cookie stands for; null when its token is dead. */
  let cookie: string | null;
  let held: { id: string; seat: "player" | null }[] | null;

  function startIn(answered: Promise<void> = Promise.resolve()) {
    const store = createSessionStore({
      connect: () => {
        const socket = new FakeSocket();
        sockets.push(socket);
        return socket;
      },
      storage,
      load: {
        lobby: async () => {
          await answered;
          if (!cookie) throw new ApiError(401, "Join with a room code first.");
          return { ...lobby(), campaign: { ...lobby().campaign, id: cookie } };
        },
        definition: async () => definition,
        campaigns: async () => {
          if (!held) throw new ApiError(0, "no answer");
          return held.map((item) => ({ ...item, name: item.id, active: item.id === cookie }));
        },
      },
      newId: () => `id-${++ids}`,
      campaign: { current: () => pointer, learn: (id) => (pointer = id) },
    });
    store.start();
    return store;
  }
  const unsent = (seat: string) => JSON.stringify({ seat, queue: [{ id: "q", command: hurt(), action: "q", ...label }], failed: [] });
  const keep = (id: string, seat = playerView().me.seat) => {
    storage.setItem(`hireling.cache:${id}`, JSON.stringify({ view: playerView(), lobby: null, definition: null }));
    storage.setItem(`hireling.unsent:${id}`, unsent(seat));
  };
  const settle = () => vi.advanceTimersByTimeAsync(0);

  beforeEach(() => {
    pointer = here;
    cookie = here;
    held = [{ id: here, seat: "player" }];
  });

  test.each([
    ["the campaign is still held with a seat", [{ id: here, seat: "player" as const }]],
    ["the list cannot be had", null],
  ])("keeps what is stored on a dead token when %s", async (_, list) => {
    keep(here);
    cookie = null;
    held = list;
    const store = startIn();
    socket().drop(4401);
    await settle();
    expect(store.away).toBe(true);
    expect(storage.data.has(`hireling.cache:${here}`)).toBe(true);
    expect(storage.data.has(`hireling.unsent:${here}`)).toBe(true);
  });

  test("forgets on a dead token when the campaign is no longer held", async () => {
    keep(here);
    cookie = null;
    held = [];
    const store = startIn();
    socket().drop(4401);
    await settle();
    expect(store.status).toBe("unseated");
    expect(storage.data.has(`hireling.unsent:${here}`)).toBe(false);
  });

  test("takes no view of another campaign than the one its data is filed under", async () => {
    keep(here);
    keep("other");
    pointer = "other";
    const store = startIn();
    socket().view({ ...playerView(), me: { seat: "elsewhere", kind: "player" } });
    expect(sockets[0]?.commands()).toEqual([]);
    await settle();
    expect(pointer).toBe(here);
    expect(storage.data.get("hireling.unsent:other")).toContain('"q"');
    expect(JSON.parse(storage.data.get("hireling.cache:other") ?? "").view.me.seat).toBe(playerView().me.seat);
    socket().view();
    await settle();
    expect(store.waiting).toBe(1);
  });

  test("leaves a stored entry of another seat when it has nothing of its own to keep", async () => {
    keep(here, "another-seat");
    startIn();
    socket().view();
    await settle();
    expect(storage.data.get(`hireling.unsent:${here}`)).toContain("another-seat");
  });

  test("reads what is kept for the campaign it only learns of from the server", async () => {
    keep(here);
    pointer = null;
    const store = startIn();
    socket().view();
    await settle();
    socket().view();
    await settle();
    expect(pointer).toBe(here);
    expect(storage.data.get(`hireling.unsent:${here}`)).toContain('"q"');
    expect(store.waiting).toBe(1);
  });

  test("shows the first view without connecting again when nothing is kept", async () => {
    pointer = null;
    const store = startIn();
    socket().view();
    await settle();
    expect(pointer).toBe(here);
    expect(store.view).not.toBeNull();
  });

  test("keeps what is stored when the token is dead and the pointer gone", async () => {
    keep(here);
    pointer = null;
    cookie = null;
    const store = startIn();
    socket().drop(4401);
    await settle();
    expect(store.away).toBe(true);
    expect(storage.data.has(`hireling.unsent:${here}`)).toBe(true);
  });

  test("drops the entry of the seat before when the campaign gives this phone another", async () => {
    keep(here);
    startIn();
    socket().view({ ...playerView(), me: { seat: "another-seat", kind: "player" } });
    await settle();
    expect(storage.data.has(`hireling.unsent:${here}`)).toBe(false);
  });

  test("keeps a live connection while the server has not yet named the campaign", async () => {
    startIn(new Promise<void>(() => undefined));
    socket().view();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sockets).toHaveLength(1);
    expect(socket().closed).toBe(false);
  });

  test("keeps the campaign left while another tab is joining one and the pointer is gone", async () => {
    keep(here);
    startIn();
    socket().view();
    await settle();
    pointer = null;
    cookie = null;
    socket().drop(4401);
    await settle();
    socket().drop(4401);
    await settle();
    expect(storage.data.has(`hireling.cache:${here}`)).toBe(true);
    expect(storage.data.get(`hireling.unsent:${here}`)).toContain('"q"');
  });
});
