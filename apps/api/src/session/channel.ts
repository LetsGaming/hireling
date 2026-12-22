import websocket from "@fastify/websocket";
import { Command } from "@hireling/shared";
import { Ajv } from "ajv";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { CommandError } from "./commands.js";
import type { Viewer } from "./project.js";
import { sameOrigin, unstorable } from "../input.js";
import type { Sessions } from "./service.js";

export interface Member {
  campaignId: string;
  sessionId: string;
  viewer: Viewer;
}

export interface ChannelOptions {
  sessions: Sessions;
  /** Who this request is, or null when it has no seat at a table. */
  member: (request: FastifyRequest) => Promise<Member | null>;
}

const HEARTBEAT_MS = 15_000;
// A phone sends a few commands a minute, but one hit on 50 enemies is 50 commands and its undo 50 more.
// This only stops a runaway or hostile client; the byte budget bounds the rest.
const MAX_PER_TEN_SECONDS = 400;
const MAX_BYTES_PER_TEN_SECONDS = 1024 * 1024;

const isCommand = new Ajv({ strict: false }).compile(Command);
const isId = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export async function registerChannel(app: FastifyInstance, { sessions, member }: ChannelOptions): Promise<void> {
  // The largest valid command, every background section full of escaped characters, has to fit.
  // Compression is off on purpose: compressed secrets next to chosen text can leak through sizes.
  await app.register(websocket, { options: { maxPayload: 512 * 1024, perMessageDeflate: false } });

  /** How much each seat has sent since its ten seconds began. */
  const recent = new Map<string, { since: number; sent: number; bytes: number }>();

  app.get("/api/table/socket", { websocket: true }, async (socket, request) => {
    // Cleanup is registered before anything is awaited: a socket can close at any moment.
    const cleanups: (() => void)[] = [];
    let closed = false;
    socket.on("close", () => {
      closed = true;
      for (const cleanup of cleanups.splice(0)) cleanup();
    });

    const who = sameOrigin(request.headers.origin, request.host) ? await member(request) : null;
    if (!who) {
      socket.close(4401, "not seated");
      return;
    }
    if (closed) return;
    const seated: Member = who;

    /**
     * A seat can be left or taken over while the socket stays open, so it is checked again before
     * anything is sent or done in its name.
     */
    async function stillSeated(): Promise<boolean> {
      const now = await member(request);
      const same =
        now !== null &&
        now.sessionId === seated.sessionId &&
        now.viewer.seat === seated.viewer.seat &&
        now.viewer.kind === seated.viewer.kind;
      if (!same) socket.close(4401, "not seated");
      return same;
    }

    let last = "";
    let revision = 0;
    let sending: Promise<void> = Promise.resolve();
    /** Sends this viewer's view when it changed, and nothing at all otherwise. */
    const push = (): void => {
      sending = sending.then(async () => {
        if (closed || !(await stillSeated())) return;
        const view = await sessions.view(seated.sessionId, seated.viewer);
        const next = JSON.stringify(view);
        if (next === last) return;
        last = next;
        revision += 1;
        socket.send(`{"type":"view","revision":${revision},"view":${next}}`);
      });
      sending = sending.catch((error: unknown) => request.log.error(error));
    };
    let alive = true;
    const heartbeat = setInterval(() => {
      if (!alive) return socket.terminate();
      alive = false;
      socket.ping();
    }, HEARTBEAT_MS);
    cleanups.push(
      () => clearInterval(heartbeat),
    );
    socket.on("pong", () => (alive = true));

    async function handle(data: Buffer): Promise<void> {
      // Counted for the seat: opening more sockets gains nothing.
      const held = recent.get(seated.viewer.seat);
      const now = Date.now();
      const count = held && now - held.since < 10_000 ? held : { since: now, sent: 0, bytes: 0 };
      recent.set(seated.viewer.seat, count);
      count.bytes += data.length;
      // Large messages are allowed for a long background, not for a stream of them.
      if (++count.sent > MAX_PER_TEN_SECONDS || count.bytes > MAX_BYTES_PER_TEN_SECONDS) {
        return socket.close(4429, "too many messages");
      }
      if (recent.size > 1000) for (const [seat, seen] of recent) if (now - seen.since >= 10_000) recent.delete(seat);
      const message: unknown = JSON.parse(data.toString());
      if (typeof message !== "object" || message === null) return socket.close(4400, "bad message");
      const { type, id, command } = message as { type?: unknown; id?: unknown; command?: unknown };
      // An application-level ping: phones can leave a dead socket looking open.
      if (type === "ping") return socket.send('{"type":"pong"}');
      if (type !== "command" || !isId(id)) return socket.close(4400, "bad message");

      const refuse = (reason: string): void => socket.send(JSON.stringify({ type: "refused", id, reason }));
      if (!isCommand(command) || unstorable(command)) return refuse("invalid");
      if (!(await stillSeated())) return;
      try {
        const { events } = await sessions.command(seated.sessionId, id, seated.viewer, command as Command);
        socket.send(JSON.stringify({ type: "ack", id, events }));
      } catch (error) {
        if (!(error instanceof CommandError)) request.log.error(error);
        refuse(error instanceof CommandError ? error.reason : "failed");
      }
    }

    // Nothing a client sends may escape this: an error thrown from a listener ends the process.
    socket.on("message", (data: Buffer) => {
      handle(data).catch((error: unknown) => {
        if (!(error instanceof SyntaxError)) request.log.error(error);
        socket.close(4400, "bad message");
      });
    });

    const stop = await sessions.watch(seated.sessionId, push);
    if (closed) return stop();
    cleanups.push(stop);
    const gone = await sessions.present(seated.sessionId, seated.viewer.seat);
    if (closed) return gone();
    cleanups.push(gone);
    push();
  });
}
