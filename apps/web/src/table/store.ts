import type { Command, Lobby, PublicDefinition, SessionView } from "@hireling/shared";
import { computed, reactive } from "vue";
import { ApiError } from "../admin/api";
import { keyFor } from "./kept";

export interface SocketLike {
  send(data: string): void;
  close(): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
}

export interface StoreOptions {
  connect: () => SocketLike;
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  load: {
    lobby(): Promise<Lobby>;
    definition(): Promise<PublicDefinition>;
    /** What the phone still holds, asked when the server no longer knows its token. */
    campaigns?(): Promise<{ id: string; seat: "player" | "gm" | null }[]>;
  };
  newId?: () => string;
  /** Which campaign the phone is on, as far as it knows. What is kept is filed by it. */
  campaign?: { current(): string | null; learn(id: string): void };
}

export type Status = "connecting" | "synced" | "offline" | "unseated";

/** How a change is named: once it is done, and when it could not be sent. */
export interface Label {
  done: string;
  short: string;
}

interface Item extends Label {
  id: string;
  command: Command;
  /** Commands of one tap share this, so that one undo takes all of them back. */
  action: string;
  /** Made without a connection. */
  offline?: boolean;
  /** Left this phone, so that the server may have it even when no answer came. */
  sent?: boolean;
  /** Pools the server moves for a command that does not name them. */
  spends?: string[];
}

export interface FailedItem extends Item {
  reason: string;
}

/** Answers that stay the same however often the change is sent. */
const FINAL = new Set(["not-found", "not-allowed", "invalid"]);

export interface LastChange {
  action: string;
  /** The type of the command, so that a panel can tell its own change from another. */
  kind: string;
  label: string;
  events: string[];
  /** "<character or npc id>:<pool id>" of every pool the change moved. */
  pools: string[];
}

export type ShownView = Omit<SessionView, "notes"> & { notes: (SessionView["notes"][number] & { waiting?: boolean })[] };

const PING_MS = 10_000;
const MAX_BACKOFF_MS = 30_000;
/** How long an acknowledged change is still drawn while its view has not arrived. */
const SETTLE_MS = 1000;
/** How long another person's change is said before one's own line returns. */
const HEARD_MS = 6000;
const UNSEATED = 4401;
const CACHE = "hireling.cache";
const UNSENT = "hireling.unsent";
export const LOOKED_UP = "hireling.looked-up";
const READ = "hireling.read-facts";

/** Names a fact and its words, so that a reworded one counts as unread again. */
function readMark({ id, text }: { id: string; text: string }): string {
  let sum = 0;
  for (let at = 0; at < text.length; at++) sum = (Math.imul(sum, 31) + text.charCodeAt(at)) | 0;
  return `${id}:${sum}`;
}

/** A phone that stays away longer than this no longer shows what only the GM may read. */
const GM_KEPT_MS = 12 * 60 * 60 * 1000;

interface Cache {
  /** When the server last spoke. */
  at?: number;
  view: SessionView;
  lobby: Lobby | null;
  definition: PublicDefinition | null;
}

/** `crypto.randomUUID` exists only on secure pages; a private instance may be served over plain HTTP. */
export function uuid(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] as number) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] as number) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createSessionStore({ connect, storage, load, newId = uuid, campaign }: StoreOptions) {
  /** The campaign of what is in memory, which another tab may have left. */
  let bound: string | null = null;
  const key = (name: string): string => keyFor(name, (bound ??= campaign?.current() ?? null));
  const elsewhere = (): boolean => bound !== null && campaign !== undefined && campaign.current() !== bound;
  /** Counts starts and stops, so that an answer to an earlier one is ignored. */
  let run = 0;
  let pending: Promise<unknown> = Promise.resolve();
  /** The server has said that this connection is for the campaign the data here is filed under. */
  let verified = false;
  /** The newest view waiting for that word. */
  let unverified: SessionView | null = null;
  const read = <T>(name: string): T | null => {
    try {
      return JSON.parse(storage.getItem(key(name)) ?? "null") as T | null;
    } catch {
      return null;
    }
  };

  const state = reactive({
    status: "connecting" as Status,
    base: null as SessionView | null,
    definition: null as PublicDefinition | null,
    lobby: null as Lobby | null,
    queue: [] as Item[],
    settling: [] as Item[],
    failed: [] as FailedItem[],
    last: null as LastChange | null,
    notice: "",
    /** What somebody else just did to something shared. */
    heard: null as string | null,
    /** What somebody else changed that is not named above, for a screen reader. */
    told: "",
    /** Said once everything on its way has arrived. */
    closing: "",
    /** Facts already read on this device, each with the words it had then. */
    readFacts: [] as string[],
    /** Something was revealed that has not been opened yet. */
    unread: false,
    reading: false,
    /** The list of open reminders is showing. */
    reminding: false,
    /** Reminders put off on this device; they stay open. */
    later: [] as string[],
    /** Declarations that arrived and still wait to be asked about. */
    asking: [] as string[],
    /** Changes that could not be delivered because the seat was gone. */
    dropped: 0,
    /** The copy on this phone is too old to show. */
    stale: false,
    /** The token is dead but the seat may not be: what is kept stays, and the start page leads back. */
    away: false,
  });

  let socket: SocketLike | null = null;
  /** True once this connection has delivered a view; the server listens from then on. */
  let ready = false;
  let inflight: string | null = null;
  let attempt = 0;
  let awaiting = false;
  let stopped = true;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  let heardTimer: ReturnType<typeof setTimeout> | undefined;
  /** Changes made offline that this connection still has to deliver. */
  let flushing = new Set<string>();
  /** The seat that was lost was the GM's. */
  let wasGm = false;
  /** The view that answers a change of this phone can arrive after its confirmation. */
  let ownUntil = 0;
  let flushed = 0;

  const view = computed<ShownView | null>(() => {
    if (!state.base) return null;
    const pending = [...state.settling, ...state.queue];
    return pending.length ? overlay(state.base, pending) : state.base;
  });

  const persist = (): void => {
    const seat = state.base?.me.seat;
    if (!seat) return;
    const queue = state.queue.filter((item) => queueable(item.command));
    if (queue.length || state.failed.length) storage.setItem(key(UNSENT), JSON.stringify({ seat, queue, failed: state.failed }));
    // Another seat's entry is not this view's to remove: the view may not be the one the changes were made on.
    else if (read<{ seat: string }>(UNSENT)?.seat === seat) storage.removeItem(key(UNSENT));
  };

  let seenAt = Date.now();

  const outdated = (kind: SessionView["me"]["kind"]): boolean => kind === "gm" && Date.now() - seenAt > GM_KEPT_MS;

  const cache = (): void => {
    if (!state.base) return;
    if (state.status === "synced") seenAt = Date.now();
    const data: Cache = { at: seenAt, view: state.base, lobby: state.lobby, definition: state.definition };
    storage.setItem(key(CACHE), JSON.stringify(data));
  };

  /** Only the player's own pools, notes and spends may wait for a connection. */
  function queueable(command: Command): boolean {
    if (command.type === "note.add" || command.type === "note.share" || command.type === "note.remove") return true;
    if (command.type !== "pool.change" || command.target.kind !== "character") return false;
    const id = command.target.id;
    return state.base?.characters.some((c) => c.mine && c.id === id) ?? false;
  }

  function reload(): void {
    const at = run;
    // Offline or refused, the cached copy stays; the socket says whether the seat is gone.
    pending = Promise.all([load.lobby(), load.definition()]).then(
      ([lobby, definition]) => {
        if (stopped || at !== run) return;
        if (bound && lobby.campaign.id !== bound) return moved(lobby.campaign.id);
        if (learned(lobby.campaign.id)) return;
        state.lobby = lobby;
        state.definition = definition;
        cache();
      },
      () => undefined,
    );
  }

  /** Another tab changed the campaign in use: what this one holds is for the campaign left. */
  function restart(): void {
    detach();
    start();
  }

  /** True where unsent changes turn up for a campaign not known until now: they have to be read before anything is written. */
  function learned(id: string): boolean {
    const unknown = bound === null;
    campaign?.learn(id);
    // With nothing kept there is nothing to read, and a second connection may never come.
    if (!unknown || !campaign || campaign.current() === null || read(UNSENT) === null) return false;
    restart();
    return true;
  }

  function moved(id: string): void {
    campaign?.learn(id);
    restart();
  }

  function open(): void {
    if (elsewhere()) return restart();
    clearTimeout(retryTimer);
    const next = connect();
    socket = next;
    ready = false;
    verified = false;
    unverified = null;
    inflight = null;
    awaiting = true;
    next.onmessage = (event) => receive(JSON.parse(String(event.data)) as ServerMessage);
    next.onclose = (event) => {
      if (event.code === UNSEATED) return void confirmUnseated();
      lost();
    };
    clearInterval(heartbeat);
    heartbeat = setInterval(() => {
      // The first view is held until the lobby answers, and nothing is pinged meanwhile.
      if (unverified && !verified) return;
      if (awaiting) return lost();
      awaiting = true;
      if (ready) socket?.send('{"type":"ping"}');
    }, PING_MS);
  }

  function close(): void {
    clearInterval(heartbeat);
    clearTimeout(retryTimer);
    clearTimeout(settleTimer);
    clearTimeout(heardTimer);
    state.heard = null;
    if (socket) {
      socket.onmessage = null;
      socket.onclose = null;
      socket.close();
      socket = null;
    }
    ready = false;
    inflight = null;
    state.settling = [];
  }

  function lost(): void {
    close();
    if (stopped) return;
    state.status = "offline";
    // What may not wait for a connection is reported, not sent later without the player knowing.
    for (const item of state.queue.filter((i) => !queueable(i.command))) fail(item, "unconfirmed");
    for (const item of state.queue) item.offline = true;
    persist();
    retryTimer = setTimeout(open, Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempt++));
  }

  function forget(): void {
    storage.removeItem(key(CACHE));
    storage.removeItem(key(UNSENT));
    storage.removeItem(key(LOOKED_UP));
    clear();
  }

  function clear(): void {
    Object.assign(state, {
      base: null,
      definition: null,
      lobby: null,
      queue: [],
      settling: [],
      failed: [],
      last: null,
      notice: "",
      heard: null,
      told: "",
      closing: "",
      unread: false,
      reading: false,
      reminding: false,
      later: [],
      asking: [],
    });
  }

  /** The seat is only given up when the server says so again; otherwise this is a broken connection. */
  async function confirmUnseated(): Promise<void> {
    close();
    if (elsewhere()) return restart();
    const at = run;
    const asked = load.lobby();
    pending = asked.catch(() => undefined);
    try {
      const lobby = await asked;
      if (at !== run) return;
      if (bound && lobby.campaign.id !== bound) return moved(lobby.campaign.id);
      if (lobby.mine === null) return unseat();
    } catch (error) {
      if (at !== run) return;
      if (error instanceof ApiError && error.status === 401) return deadToken(at);
    }
    lost();
  }

  /** A dead token also follows a change of campaign whose answer was lost. Only the list can tell. */
  async function deadToken(at: number): Promise<void> {
    if (load.campaigns) {
      const asked = load.campaigns();
      pending = asked.catch(() => undefined);
      const held = await asked.catch(() => null);
      if (at !== run) return;
      if (!held || held.some((item) => (bound === null || item.id === bound) && item.seat !== null)) {
        detach();
        state.away = true;
        return;
      }
    }
    unseat();
  }

  /** A view does not name its campaign, and the cookie may stand for another one than the phone noted. */
  function verify(view: SessionView): void {
    const asking = unverified !== null;
    unverified = view;
    if (asking) return;
    const from = socket;
    const asked = load.lobby();
    pending = asked.catch(() => undefined);
    void asked.then(
      (lobby) => {
        if (socket !== from) return;
        if (bound && lobby.campaign.id !== bound) return moved(lobby.campaign.id);
        if (learned(lobby.campaign.id)) return;
        verified = true;
        arrived(unverified as SessionView);
      },
      () => {
        if (socket === from) lost();
      },
    );
  }

  function unseat(): void {
    const unsent = state.queue.length + state.failed.length;
    wasGm = state.base?.me.kind === "gm";
    close();
    stopped = true;
    forget();
    state.dropped = unsent;
    state.status = "unseated";
  }

  type ServerMessage =
    | { type: "view"; view: SessionView }
    | { type: "ack"; id: string; events: string[] }
    | { type: "refused"; id: string; reason: string }
    | { type: "pong" };

  function receive(message: ServerMessage): void {
    awaiting = false;
    seenAt = Date.now();
    if (message.type === "view") {
      if (campaign && !verified) verify(message.view);
      else arrived(message.view);
    }
    else if (message.type === "ack") acked(message.id, message.events);
    else if (message.type === "refused") refused(message.id, message.reason);
  }

  function arrived(next: SessionView): void {
    const before = state.base;
    if (before && before.me.seat !== next.me.seat) {
      // What the seat before left unsent can never be sent from this one.
      if (read<{ seat: string }>(UNSENT)?.seat === before.me.seat) storage.removeItem(key(UNSENT));
      state.queue = [];
      state.failed = [];
      state.last = null;
      state.notice = "";
      state.later = [];
      state.asking = [];
    } else if (before && next.me.kind === "player" && next.facts.some((f) => !before.facts.some((o) => o.id === f.id))) {
      state.unread = !state.reading;
    } else if (!next.facts.length) state.unread = false;
    if (before && before.me.seat === next.me.seat && next.me.kind === "player") {
      const known = new Set(before.tests.map((t) => t.id));
      const fresh = next.tests.filter((t) => t.mine && !t.outcome && !known.has(t.id)).map((t) => t.id);
      if (fresh.length) state.asking = [...state.asking, ...fresh];
    }
    // Only what changes while this phone is listening, not what it missed.
    if (ready && before && before.me.seat === next.me.seat) hear(before, next);
    state.base = next;
    state.stale = false;
    state.settling = [];
    state.status = "synced";
    const people = (v: SessionView | null) => v?.characters.map((c) => `${c.id}:${c.seat}`).join() ?? "";
    if (!ready) {
      ready = true;
      attempt = 0;
      flushing = new Set(state.queue.filter((i) => i.offline).map((i) => i.id));
      flushed = 0;
      reload();
    } else if (before?.revision !== next.revision) {
      // What was looked up may no longer be readable.
      storage.removeItem(key(LOOKED_UP));
      reload();
    } else if (people(before) !== people(next)) reload();
    cache();
    persist();
    pump();
  }

  function say(message: string): void {
    state.heard = message;
    clearTimeout(heardTimer);
    heardTimer = setTimeout(() => (state.heard = null), HEARD_MS);
  }

  /** Another scene, or a character moved within the same one, by somebody else. */
  function hearPlaces(before: SessionView, next: SessionView): void {
    const scene = next.sceneChange;
    if (scene?.count !== before.sceneChange?.count) {
      // A count that falls is a change taken back, not a new one by whoever made the earlier one.
      if (!scene || scene.mine || scene.count < (before.sceneChange?.count ?? 0)) return;
      const name = next.scenes.find((s) => s.current)?.name;
      say(`${name ? `Scene now ${name}` : "New scene"}, by ${scene.by}.`);
      return;
    }
    const zoneOf = (view: SessionView, id: string) => view.zones.find((z) => z.characters.includes(id));
    for (const [id, { by, mine }] of Object.entries(next.placeChanges ?? {})) {
      const zone = zoneOf(next, id);
      const character = next.characters.find((c) => c.id === id);
      if (mine || !character || zone?.id === zoneOf(before, id)?.id) continue;
      const who = character.mine ? "You are" : `${character.name} is`;
      // Who moved themselves is named once.
      say(`${who} now ${zone ? `in ${zone.name}` : "in no zone"}${by === character.name ? "" : `, by ${by}`}.`);
    }
  }

  function hear(before: SessionView, next: SessionView): void {
    hearPlaces(before, next);
    for (const [pool, { by, mine }] of Object.entries(next.sharedChanges ?? {})) {
      const value = next.sharedPools[pool]?.value;
      if (mine || value === undefined || value === before.sharedPools[pool]?.value) continue;
      const label = state.definition?.pools.find((p) => p.id === pool)?.label ?? "A pool";
      say(`${label} now ${value}, by ${by}.`);
    }
    // With nothing of this phone's on its way, and none lately, a change to the own sheet is somebody else's.
    if (inflight || state.queue.length || Date.now() < ownUntil) return;
    const own = (view: SessionView) => view.characters.find((c) => c.seat === view.me.seat);
    const [was, is] = [own(before), own(next)];
    const told = Object.entries(is?.pools ?? {}).flatMap(([id, { value }]) => {
      const label = state.definition?.pools.find((p) => p.id === id)?.label ?? is?.pools[id]?.label ?? "A pool";
      return was?.pools[id] && was.pools[id].value !== value ? [`${label} now ${value}`] : [];
    });
    if (was && is && was.conditions?.length !== is.conditions?.length) told.push("Your conditions changed");
    if (before.session.status !== next.session.status) told.push(`The session is now ${next.session.status}`);
    // One sentence for what arrives together, which keeps a screen reader from being talked over.
    if (told.length) state.told = `${told.join(". ")}.`;
  }

  function pump(): void {
    const item = state.queue[0];
    if (!ready || inflight || !item || !socket) return;
    inflight = item.id;
    item.sent = true;
    socket.send(JSON.stringify({ type: "command", id: item.id, command: item.command }));
  }

  function take(id: string): Item | undefined {
    const at = state.queue.findIndex((item) => item.id === id);
    if (inflight === id) inflight = null;
    return at < 0 ? undefined : state.queue.splice(at, 1)[0];
  }

  function delivered(id: string, ok: boolean): void {
    if (!flushing.delete(id)) return;
    if (ok) flushed += 1;
    if (flushing.size === 0 && flushed > 0) {
      state.notice = `Connected again. ${flushed} ${flushed === 1 ? "change" : "changes"} sent.`;
    }
  }

  function acked(id: string, events: string[]): void {
    const item = take(id);
    if (!item) return;
    state.settling.push(item);
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => (state.settling = []), SETTLE_MS);
    if (item.command.type === "undo") {
      // Taken back from a list, the change this phone would still offer to undo may be that one.
      if (state.last?.events.includes(item.command.event)) state.last = null;
      if (!state.queue.some((i) => i.command.type === "undo")) state.notice = "Undone.";
    } else {
      state.notice = "";
      // A removed note's words are gone for good, so no Undo is offered for it.
      if (item.command.type !== "note.remove") {
        const earlier = state.last?.action === item.action ? state.last : null;
        // Taking back a fact that was typed and revealed at once takes back the reveal, the last event.
        const own = item.command.type === "fact.add" && item.command.to.length ? events.slice(-1) : events;
        state.last = {
          action: item.action,
          kind: item.command.type,
          label: item.done,
          events: [...(earlier?.events ?? []), ...own],
          pools: [...(earlier?.pools ?? []), ...movedPools(item.command), ...(item.spends ?? [])],
        };
      } else state.last = null;
    }
    if (!state.queue.length && state.closing) {
      state.notice = state.closing;
      state.closing = "";
    }
    delivered(id, true);
    persist();
    pump();
  }

  function fail(item: Item, reason: string): void {
    take(item.id);
    state.closing = "";
    state.failed.push({ ...item, reason });
  }

  function refused(id: string, reason: string): void {
    const item = state.queue.find((i) => i.id === id);
    if (!item) return;
    if (item.command.type === "undo") {
      take(id);
      state.notice = "That cannot be undone.";
    } else fail(item, reason);
    delivered(id, false);
    persist();
    pump();
  }

  /** The reminder a command answers, and the answerer's own character. */
  function offer(command: Command) {
    if (command.type !== "reminder.answer" || !command.yes) return null;
    const cost = state.base?.reminders.find((r) => r.id === command.reminder)?.cost;
    const mine = state.base?.characters.find((c) => c.mine);
    return cost && mine ? { cost, mine } : null;
  }

  function spentBy(command: Command): string[] | undefined {
    const found = offer(command);
    return found ? [`${found.mine.id}:${found.cost.pool}`] : undefined;
  }

  /** Without an `action`, the command is a change of its own. */
  function enqueue(command: Command, label: Label, action?: string): boolean {
    const offline = state.status !== "synced";
    if (state.status === "unseated" || !state.base || (offline && !queueable(command))) return false;
    const id = newId();
    const spends = spentBy(command);
    const extra = { ...(offline ? { offline } : {}), ...(spends ? { spends } : {}) };
    ownUntil = Date.now() + 3000;
    state.queue.push({ id, command, action: action ?? id, ...label, ...extra });
    state.heard = null;
    state.told = "";
    state.notice = "";
    state.closing = "";
    persist();
    pump();
    return true;
  }

  function start(): void {
    if (!stopped) return;
    stopped = false;
    run += 1;
    bound = campaign?.current() ?? null;
    state.status = "connecting";
    state.dropped = 0;
    state.away = false;
    state.readFacts = read<string[]>(READ) ?? [];
    const cached = read<Cache>(CACHE);
    if (cached) {
      // A copy cached by an earlier version lacks the newer lists.
      const { reminders = [], tests = [], abilityRules = [], resets = [], session = { number: 1, status: "open" } } = cached.view;
      const sharedChanges = cached.view.sharedChanges ?? {};
      seenAt = cached.at ?? Date.now();
      state.stale = outdated(cached.view.me.kind);
      if (!state.stale) {
        state.base = { ...cached.view, reminders, tests, abilityRules, resets, session, sharedChanges };
        state.lobby = cached.lobby;
        state.definition = cached.definition && complete(cached.definition);
      }
      const unsent = read<{ seat: string; queue: Item[]; failed: FailedItem[] }>(UNSENT);
      const own = unsent?.seat === cached.view.me.seat ? unsent : null;
      state.queue = (own?.queue ?? []).map((item) => ({ ...item, offline: true }));
      state.failed = own?.failed ?? [];
    }
    reload();
    open();
  }

  function stop(): void {
    stopped = true;
    run += 1;
    close();
  }

  /** Lets go of one campaign and leaves what is kept of it, for the next start to read another. */
  function detach(): void {
    stop();
    clear();
    bound = null;
    wasGm = false;
    Object.assign(state, { status: "connecting", stale: false, dropped: 0 });
  }

  return {
    get stale() {
      return state.stale;
    },
    get status() {
      return state.status;
    },
    get online() {
      return state.status === "synced";
    },
    get view() {
      return view.value;
    },
    get definition() {
      return state.definition;
    },
    get lobby() {
      return state.lobby;
    },
    get failed() {
      return state.failed;
    },
    /** False when sending a failed change again cannot succeed. */
    retryable({ command, reason }: FailedItem): boolean {
      if (FINAL.has(reason)) return false;
      if (reason === "out-of-bounds" && command.type === "reminder.answer") {
        const found = offer(command);
        return Boolean(found && (found.mine.pools[found.cost.pool]?.value ?? 0) >= found.cost.amount);
      }
      if (reason !== "out-of-bounds" || command.type !== "pool.change" || !state.base) return true;
      const target = command.target;
      const pools =
        target.kind === "shared"
          ? state.base.sharedPools
          : (target.kind === "npc" ? state.base.npcs : state.base.characters).find((e) => e.id === target.id)?.pools;
      const pool = pools?.[command.pool];
      if (!pool) return false;
      const next = pool.value + command.delta;
      return next >= 0 && next <= pool.max;
    },
    get waiting() {
      return state.queue.length;
    },
    /** A confirmation, and the offer to undo with it, belongs to the screen it was made on. */
    leftScreen(): void {
      state.notice = "";
      state.last = null;
    },

    get last() {
      const last = state.last;
      return last && state.queue.some((item) => item.action === last.action) ? null : last;
    },
    get notice() {
      return state.notice;
    },
    get lostGmSeat() {
      return wasGm;
    },
    get told() {
      return state.told;
    },
    get heard() {
      return state.heard;
    },
    get unread() {
      // A fact taken back before it was opened leaves nothing to announce.
      const seen = new Set(state.readFacts);
      return state.unread && (view.value?.facts ?? []).some((fact) => !seen.has(readMark(fact)));
    },
    /** The revealed facts this device has not shown yet, or not in these words. */
    get unreadFacts(): ReadonlySet<string> {
      const seen = new Set(state.readFacts);
      return new Set((view.value?.facts ?? []).filter((fact) => !seen.has(readMark(fact))).map((fact) => fact.id));
    },
    get reading() {
      return state.reading;
    },
    /** Opens or closes the list of what was revealed. */
    read(open: boolean): void {
      // Marked on closing, so that the list can show what is new while it is open.
      if (!open && state.reading) {
        state.readFacts = (view.value?.facts ?? []).map(readMark);
        storage.setItem(key(READ), JSON.stringify(state.readFacts));
      }
      state.reading = open;
      if (open) state.unread = false;
    },
    get reminding() {
      return state.reminding;
    },
    /** Opens or closes the list of open reminders. */
    remind(open: boolean): void {
      state.reminding = open;
    },
    /** The open reminder to draw attention to, if any. */
    get nudge() {
      return view.value?.reminders.find((r) => !r.quiet && !state.later.includes(r.id));
    },
    later(id: string): void {
      state.later.push(id);
    },
    /** Declarations to ask the result of, the viewer's own character first. */
    get asking() {
      const open = view.value?.tests.filter((t) => !t.outcome && state.asking.includes(t.id)) ?? [];
      const mine = view.value?.characters.find((c) => c.mine)?.id;
      return [...open].sort((a, b) => Number(b.character === mine) - Number(a.character === mine));
    },
    /** Asks again about declarations without a result, with the reminders put off shown again. */
    ask(tests: string[]): void {
      state.asking = tests;
      state.later = [];
    },
    stopAsking(): void {
      state.asking = [];
    },
    get dropped() {
      return state.dropped;
    },

    get away() {
      return state.away;
    },
    start,
    stop,
    detach,
    /** Settles once no request of this store is on its way. */
    idle: (): Promise<void> => pending.then(() => undefined),

    /** Leaves no copy of this seat's data on the device. */
    reset(): void {
      stop();
      forget();
      bound = null;
    },

    /** The app came back to the front or the network returned: fetch a fresh snapshot. */
    wake(): void {
      if (stopped) return;
      attempt = 0;
      close();
      // A device that slept may still count itself as synced.
      if (state.base && outdated(state.base.me.kind)) {
        Object.assign(state, { base: null, lobby: null, definition: null, stale: true, status: "connecting" });
      }
      open();
    },

    /** The network is gone. */
    drop(): void {
      if (!stopped) lost();
    },

    reload,

    /** Sends one change. Answers false when it needs a connection and there is none. */
    send(command: Command, label: Label): boolean {
      return enqueue(command, label);
    },

    /** Sends several commands as one change. */
    sendAll(commands: Command[], label: Label): void {
      const action = newId();
      for (const command of commands) enqueue(command, label, action);
    },

    /** Says something in the strip, after the changes still on their way. */
    say(message: string): void {
      if (state.queue.length) state.closing = message;
      else state.notice = message;
    },

    undo(): void {
      if (state.status !== "synced") {
        // Offline, the last change still waiting is taken off the queue instead.
        const action = state.queue.at(-1)?.action;
        if (!action || state.queue.some((item) => item.action === action && item.sent)) return;
        state.queue = state.queue.filter((item) => item.action !== action);
        persist();
        return;
      }
      const last = state.last;
      // While part of one tap is still on its way, an undo would take back only what arrived.
      if (!last || state.status !== "synced" || state.queue.some((item) => item.action === last.action)) return;
      state.last = null;
      const action = newId();
      for (const event of [...last.events].reverse()) {
        enqueue({ type: "undo", event }, { done: "Undone.", short: "Undo" }, action);
      }
    },

    retry(id: string): void {
      const at = state.failed.findIndex((item) => item.id === id);
      const item = state.failed[at];
      if (!item || (state.status !== "synced" && !queueable(item.command))) return;
      state.failed.splice(at, 1);
      state.queue.push(item);
      persist();
      pump();
    },

    discard(id: string): void {
      state.failed = state.failed.filter((item) => item.id !== id);
      persist();
    },
  };
}

export type SessionStore = ReturnType<typeof createSessionStore>;

/** A copy cached by an earlier version lacks the newer lists. */
function complete(definition: PublicDefinition): PublicDefinition {
  const { skills = [], abilities = [], items = [], keywords = [], presets = [] } = definition;
  const testCategories = definition.testCategories.map((c) => ({ ...c, outcomes: c.outcomes ?? [] }));
  return { ...definition, skills, abilities, items, keywords, presets, testCategories };
}

function movedPools(command: Command): string[] {
  if (command.type !== "pool.change" && command.type !== "damage.log") return [];
  if (command.type === "damage.log") return command.npc ? [`${command.npc}:${command.pool}`] : [];
  return [`${command.target.kind === "shared" ? "shared" : command.target.id}:${command.pool}`];
}

/** The server's view with this device's own unsent changes drawn on it. */
function overlay(base: SessionView, items: Item[]): ShownView {
  const view = JSON.parse(JSON.stringify(base)) as ShownView;
  for (const { id, command } of items) {
    if (command.type === "pool.change") {
      const target = command.target;
      const pools =
        target.kind === "shared"
          ? view.sharedPools
          : target.kind === "npc"
            ? view.npcs.find((n) => n.id === target.id)?.pools
            : view.characters.find((c) => c.id === target.id)?.pools;
      const pool = pools?.[command.pool];
      if (pool) pool.value = Math.max(0, Math.min(pool.max, pool.value + command.delta));
    } else if (command.type === "reminder.answer") {
      view.reminders = view.reminders.filter((r) => r.id !== command.reminder);
    } else if (command.type === "test.outcome") {
      const test = view.tests.find((t) => t.id === command.declared);
      if (test) test.outcome = command.outcome;
    } else if (command.type === "note.add") {
      view.notes.push({ id, text: command.text, author: view.me.seat, audience: command.audience, mine: true, waiting: true });
    } else if (command.type === "note.share") {
      const note = view.notes.find((n) => n.id === command.note);
      if (note) note.audience = command.audience;
    } else if (command.type === "note.remove") {
      view.notes = view.notes.filter((n) => n.id !== command.note);
    }
  }
  return view;
}
