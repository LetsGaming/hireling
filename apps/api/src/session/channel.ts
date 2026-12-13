import websocket from "@fastify/websocket";
import { Command } from "@hireling/shared";
import { Ajv } from "ajv";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { CommandError } from "./commands.js";
import type { Viewer } from "./project.js";
import type { Sessions } from "./service.js";

export interface Member {
  sessionId: string;
  viewer: Viewer;
}

export interface ChannelOptions {
  sessions: Sessions;
  /** Who this request is, or null when it has no seat at a table. */
  member: (request: FastifyRequest) => Promise<Member | null>;
}

const HEARTBEAT_MS = 15_000;
// A phone sends a few commands a minute; this only stops a runaway or hostile client.
const MAX_PER_TEN_SECONDS = 100;

const isCommand = new Ajv({ strict: false }).compile(Command);
const isId = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

function sameOrigin(request: FastifyRequest): boolean {
  const origin = request.headers.origin;
  // Only browsers send Origin, and only browsers can be tricked into sending cookies.
  if (origin === undefined) return true;
  try {
    return new URL(origin).host === request.host;
  } catch {
    return false;
  }
}

export async function registerChannel(app: FastifyInstance, { sessions, member }: ChannelOptions): Promise<void> {
  // Compression is off on purpose: compressed secrets next to chosen text can leak through sizes.
  await app.register(websocket, { options: { maxPayload: 16 * 1024, perMessageDeflate: false } });

  app.get("/api/table/socket", { websocket: true }, async (socket, request) => {
    const who = sameOrigin(request) ? await member(request) : null;
    if (!who) {
      socket.close(4401, "not seated");
      return;
    }

    let last = "";
    let revision = 0;
    let sending: Promise<void> = Promise.resolve();
    /** Sends this viewer's view when it changed, and nothing at all otherwise. */
    const push = (): void => {
      sending = sending.then(async () => {
        const view = await sessions.view(who.sessionId, who.viewer);
        const next = JSON.stringify(view);
        if (next === last) return;
        last = next;
        revision += 1;
        socket.send(`{"type":"view","revision":${revision},"view":${next}}`);
      });
      sending = sending.catch((error: unknown) => request.log.error(error));
    };

    let recent = 0;
    const window = setInterval(() => (recent = 0), 10_000);
    let alive = true;
    const heartbeat = setInterval(() => {
      if (!alive) return socket.terminate();
      alive = false;
      socket.ping();
    }, HEARTBEAT_MS);
    socket.on("pong", () => (alive = true));

    const stop = await sessions.watch(who.sessionId, push);
    socket.on("close", () => {
      stop();
      clearInterval(window);
      clearInterval(heartbeat);
    });

    socket.on("message", (data: Buffer) => {
      let message: { type?: unknown; id?: unknown; command?: unknown };
      try {
        message = JSON.parse(data.toString());
      } catch {
        return socket.close(4400, "not json");
      }
      if (++recent > MAX_PER_TEN_SECONDS) return socket.close(4429, "too many messages");
      // An application-level ping: phones can leave a dead socket looking open.
      if (message.type === "ping") return socket.send('{"type":"pong"}');
      if (message.type !== "command" || !isId(message.id)) return socket.close(4400, "bad message");
      const { id, command } = message;
      const refuse = (reason: string): void => socket.send(JSON.stringify({ type: "refused", id, reason }));
      if (!isCommand(command)) return refuse("invalid");

      void sessions.command(who.sessionId, id, who.viewer, command as Command).then(
        ({ positions }) => socket.send(JSON.stringify({ type: "ack", id, positions })),
        (error: unknown) => {
          if (!(error instanceof CommandError)) request.log.error(error);
          refuse(error instanceof CommandError ? error.reason : "failed");
        },
      );
    });

    push();
  });
}
