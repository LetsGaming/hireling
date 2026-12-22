import { GM_WARNING_HEADER } from "@hireling/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { AdminAuth } from "../auth/admin.js";
import { ADMIN_COOKIE, PASSWORD, requireAdmin, type requireManage, secureFor } from "../auth/routes.js";
import { digest } from "../auth/secrets.js";
import { registerDraftRoutes } from "../characters/drafts.js";
import type { Db } from "../db/db.js";
import { pictureParams, sendPicture } from "../lookup/pictures.js";
import type { Sessions } from "../session/service.js";
import { type Claim, type Device, TableError, type Tables } from "./store.js";

export const TABLE_COOKIE = "hireling_table";
/** Names the phone, so that it keeps every campaign it joined. */
const PHONE_COOKIE = "hireling_phone";
/** The name over HTTPS: no other host, not even a sibling, can set a cookie of this prefix here. */
const HOST_PHONE_COOKIE = `__Host-${PHONE_COOKIE}`;

/**
 * A proxy may hide HTTPS from a request without an Origin. The prefixed cookie then shows it, as a
 * browser only takes that one over HTTPS.
 */
const phoneOverHttps = (request: FastifyRequest, forced: boolean | undefined): boolean =>
  secureFor(request, forced) || (forced === undefined && request.cookies[HOST_PHONE_COOKIE] !== undefined);

/** The phone cookie as sent, not yet checked. Over HTTPS the plain name counts for nothing. */
export const sentPhone = (request: FastifyRequest, forced: boolean | undefined): string | undefined =>
  request.cookies[phoneOverHttps(request, forced) ? HOST_PHONE_COOKIE : PHONE_COOKIE];

/**
 * Whether the request asks for GM-only material without the GM seat. Refused unless it names the
 * campaign in use and the sender manages that one, or is the admin.
 */
export async function acceptedWarning(
  auth: AdminAuth,
  request: FastifyRequest,
  device: Device,
  accepted: string | string[] | undefined = request.headers[GM_WARNING_HEADER],
): Promise<boolean> {
  if (accepted === undefined) return false;
  const may = device.manages || (await auth.isSession(request.cookies[ADMIN_COOKIE]));
  if (accepted !== device.campaignId || !may) throw new TableError("not-allowed");
  return true;
}

export const STRICT = { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };
/** At least one character that is not a space. */
const NAME = { type: "string", minLength: 1, maxLength: 60, pattern: "\\S" } as const;
const body = (required: string[], properties: Record<string, unknown>) => ({
  schema: { body: { type: "object", additionalProperties: false, required, properties } },
});

const STATUS: Record<TableError["reason"], number> = {
  "not-found": 404,
  taken: 409,
  "wrong-pin": 403,
  "wrong-password": 403,
  locked: 429,
  "not-allowed": 403,
  invalid: 400,
};

export interface TableRouteOptions {
  db: Db;
  sessions: Sessions;
  /** Where draft portraits are kept; without it there are none. */
  dataDir?: string | undefined;
  tables: Tables;
  auth: AdminAuth;
  secureCookies?: boolean | undefined;
  /** For whoever may manage the campaign in the URL. */
  manageGuard: ReturnType<typeof requireManage>;
}

export function registerTableRoutes(app: FastifyInstance, options: TableRouteOptions): void {
  const { tables, auth, secureCookies, manageGuard } = options;
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof TableError) return reply.code(STATUS[error.reason]).send({ error: error.reason });
    throw error;
  });

  const setCookie = (reply: FastifyReply, name: string, token: string, days: number, path: string, secure: boolean) =>
    reply.setCookie(name, token, { path, httpOnly: true, sameSite: "strict", secure, maxAge: days * 24 * 3600 });
  const setDevice = (reply: FastifyReply, token: string) =>
    setCookie(reply, TABLE_COOKIE, token, 180, "/api", secureFor(reply.request, secureCookies));
  const setPhone = (reply: FastifyReply, phone: string) =>
    phoneOverHttps(reply.request, secureCookies)
      ? setCookie(reply, HOST_PHONE_COOKIE, phone, 365, "/", true)
      : setCookie(reply, PHONE_COOKIE, phone, 365, "/api", false);
  const activeOf = (request: FastifyRequest) => tables.device(request.cookies[TABLE_COOKIE]);
  const phoneOf = (request: FastifyRequest, active: Device | null) =>
    tables.phoneFor(sentPhone(request, secureCookies), request.cookies[TABLE_COOKIE], active);

  /** Takes in the device in use and starts the phone cookie's age again. */
  async function keepPhone(request: FastifyRequest, reply: FastifyReply, active: Device | null): Promise<string> {
    const phone = await phoneOf(request, active);
    if (active) await tables.adopt(phone, active);
    if (await tables.knowsPhone(phone)) setPhone(reply, phone);
    return phone;
  }

  async function seated(request: FastifyRequest, reply: FastifyReply): Promise<Device | null> {
    const device = await tables.device(request.cookies[TABLE_COOKIE]);
    if (!device) await reply.code(401).send({ error: "Join with a room code first." });
    return device;
  }

  /** Whose draft a request is about: the phone, which stays itself through switches and new tokens. */
  async function draftOwner(request: FastifyRequest, reply: FastifyReply, campaignId: string) {
    const active = await activeOf(request);
    const phone = await keepPhone(request, reply, active);
    // Read again: the device may only now have been linked to its phone.
    const device = active?.campaignId === campaignId ? await activeOf(request) : null;
    return {
      owner: device?.phoneHash ?? digest(phone),
      /** A phone that holds no device is known, once it has a draft, by this cookie alone. */
      remember: async () => {
        if (await tables.knowsPhone(phone)) setPhone(reply, phone);
      },
    };
  }

  registerDraftRoutes(app, { ...options, seated, draftOwner });

  app.get<{ Params: { id: string } }>(
    "/api/table/characters/:id/preview",
    { schema: { params: { type: "object", properties: { id: { type: "string", format: "uuid" } } } } },
    async (request, reply) => {
      const device = await seated(request, reply);
      return device ? tables.preview(device, request.params.id) : reply;
    },
  );

  app.get("/api/systems", () => tables.systems());

  app.get("/api/table/definition", async (request, reply) => {
    const device = await seated(request, reply);
    return device ? tables.definition(device) : reply;
  });

  app.get<{ Querystring: { q: string } }>(
    "/api/table/rules",
    {
      schema: {
        querystring: {
          type: "object",
          properties: { q: { type: "string", maxLength: 100, default: "" } },
          additionalProperties: false,
        },
      },
    },
    async (request, reply) => {
      const device = await seated(request, reply);
      return device ? tables.searchRules(device, request.query.q, await acceptedWarning(auth, request, device)) : reply;
    },
  );

  app.get("/api/table/contents", async (request, reply) => {
    const device = await seated(request, reply);
    return device ? tables.contents(device, await acceptedWarning(auth, request, device)) : reply;
  });

  app.get<{ Params: { id: string } }>("/api/table/rules/:id", async (request, reply) => {
    const device = await seated(request, reply);
    if (!device) return reply;
    const admin = await auth.isSession(request.cookies[ADMIN_COOKIE]);
    return tables.rule(device, request.params.id, admin, await acceptedWarning(auth, request, device));
  });

  // A picture is asked for by the browser itself, which sends no header: the warning comes as `peek`.
  app.get<{ Params: { picture: string }; Querystring: { peek?: string } }>(
    "/api/table/pictures/:picture",
    { schema: { params: pictureParams, querystring: { type: "object", properties: { peek: { type: "string" } } } } },
    async (request, reply) => {
      const device = await seated(request, reply);
      if (!device) return reply;
      const warned = await acceptedWarning(auth, request, device, request.query.peek);
      const { job } = await tables.picture(device, request.params.picture, warned);
      if (!options.dataDir) return reply.code(404).send({ error: "Not found." });
      return sendPicture(reply, options.dataDir, job, request.params.picture);
    },
  );

  app.put<{ Params: { id: string }; Body: Parameters<Tables["overrideRule"]>[3] }>(
    "/api/table/rules/:id",
    {
      schema: {
        params: { type: "object", properties: { id: { type: "string", pattern: "^[a-z0-9][a-z0-9-]{0,79}$" } } },
        body: {
          type: "object",
          minProperties: 1,
          additionalProperties: false,
          properties: {
            off: { type: "boolean" },
            body: {
              type: "object",
              required: ["title", "summary", "audience"],
              additionalProperties: false,
              properties: {
                title: { type: "string", minLength: 1, maxLength: 120 },
                summary: { type: "string", maxLength: 1000 },
                text: { type: "string", maxLength: 20_000 },
                audience: { enum: ["player", "gm"] },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const device = await seated(request, reply);
      if (!device) return reply;
      const admin = await auth.isSession(request.cookies[ADMIN_COOKIE]);
      const warned = await acceptedWarning(auth, request, device);
      await tables.overrideRule(device, admin, request.params.id, request.body, warned);
      return reply.code(204).send();
    },
  );

  app.delete<{ Params: { id: string } }>("/api/table/rules/:id", async (request, reply) => {
    const device = await seated(request, reply);
    if (!device) return reply;
    const admin = await auth.isSession(request.cookies[ADMIN_COOKIE]);
    await tables.restoreRule(device, admin, request.params.id, await acceptedWarning(auth, request, device));
    return reply.code(204).send();
  });

  app.post("/api/admin/invites", { preHandler: requireAdmin(auth) }, async () => ({
    invite: await tables.createInvite(),
  }));

  app.get("/api/admin/invites", { preHandler: requireAdmin(auth) }, () => tables.invites());

  app.delete<{ Params: { id: string } }>(
    "/api/admin/invites/:id",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      onRequest: requireAdmin(auth),
      schema: { params: { type: "object", properties: { id: { type: "string", format: "uuid" } } } },
    },
    async (request, reply) => {
      await tables.revokeInvite(request.params.id);
      return reply.code(204).send();
    },
  );

  app.post<{ Body: { name: string; systemId: string; password: string; invite?: string } }>(
    "/api/campaigns",
    {
      ...STRICT,
      ...body(["name", "systemId", "password"], {
        name: NAME,
        password: PASSWORD,
        systemId: { type: "string", maxLength: 80 },
        invite: { type: "string", maxLength: 40 },
      }),
    },
    async (request, reply) => {
      const admin = await auth.isSession(request.cookies[ADMIN_COOKIE]);
      const active = await activeOf(request);
      const phone = await phoneOf(request, active);
      const campaign = await tables.createCampaign({ ...request.body, admin, phone, active });
      setPhone(reply, phone);
      setDevice(reply, campaign.token);
      return reply.code(201).send({ id: campaign.id, roomCode: campaign.roomCode });
    },
  );

  app.post<{ Body: { roomCode: string } }>(
    "/api/join",
    { ...STRICT, ...body(["roomCode"], { roomCode: { type: "string", maxLength: 20 } }) },
    async (request, reply) => {
      const active = await activeOf(request);
      const phone = await phoneOf(request, active);
      const token = await tables.join(request.body.roomCode, phone, active);
      setPhone(reply, phone);
      setDevice(reply, token ?? (request.cookies[TABLE_COOKIE] as string));
      return reply.code(204).send();
    },
  );

  app.get("/api/table", async (request, reply) => {
    const device = await seated(request, reply);
    if (!device) return reply;
    // Not the table cookie: this answer may arrive after a switch and would restore the old token.
    await keepPhone(request, reply, device);
    return tables.lobby(device);
  });

  app.get("/api/table/campaigns", async (request, reply) => {
    const active = await activeOf(request);
    if (active) setDevice(reply, request.cookies[TABLE_COOKIE] as string);
    return tables.campaigns(await keepPhone(request, reply, active), active);
  });

  const byCampaign = {
    schema: { params: { type: "object", properties: { id: { type: "string", format: "uuid" } } } },
  };

  app.post<{ Params: { id: string } }>("/api/table/campaigns/:id/switch", byCampaign, async (request, reply) => {
    const active = await activeOf(request);
    const phone = await phoneOf(request, active);
    const token = await tables.switchTo(phone, request.params.id, active);
    setPhone(reply, phone);
    setDevice(reply, token ?? (request.cookies[TABLE_COOKIE] as string));
    return reply.code(204).send();
  });

  app.delete<{ Params: { id: string } }>("/api/table/campaigns/:id", byCampaign, async (request, reply) => {
    const active = await activeOf(request);
    const phone = await phoneOf(request, active);
    await tables.remove(phone, request.params.id, active);
    setPhone(reply, phone);
    if (active?.campaignId === request.params.id) reply.clearCookie(TABLE_COOKIE, { path: "/api" });
    return reply.code(204).send();
  });

  app.get("/api/table/journal", async (request, reply) => {
    const who = await tables.member(request.cookies[TABLE_COOKIE]);
    if (!who) return reply.code(401).send({ error: "Choose a character first." });
    return tables.journal(who);
  });

  app.post<{ Body: { password: string } }>(
    "/api/table/unlock",
    { ...STRICT, ...body(["password"], { password: { type: "string", maxLength: 200 } }) },
    async (request, reply) => {
      const device = await seated(request, reply);
      if (!device) return reply;
      await tables.unlock(device, request.body.password);
      return reply.code(204).send();
    },
  );

  /** The admin sets a campaign's first GM password; later the admin or a manager changes it. */
  app.put<{ Params: { id: string }; Body: { password: string } }>(
    "/api/admin/campaigns/:id/password",
    {
      ...STRICT,
      onRequest: manageGuard,
      schema: {
        params: { type: "object", properties: { id: { type: "string", format: "uuid" } } },
        ...body(["password"], { password: PASSWORD }).schema,
      },
    },
    async (request, reply) => {
      const admin = await auth.isSession(request.cookies[ADMIN_COOKIE]);
      const device = await activeOf(request);
      const phone = sentPhone(request, secureCookies);
      await tables.setPassword(request.params.id, request.body.password, admin, device, phone);
      return reply.code(204).send();
    },
  );

  app.post<{ Body: Claim & { playerName: string } }>(
    "/api/table/claim",
    {
      ...STRICT,
      ...body(["playerName"], {
        playerName: NAME,
        character: { type: "string", format: "uuid" },
        newCharacter: {
          type: "object",
          additionalProperties: false,
          required: ["name", "pools"],
          properties: {
            name: NAME,
            pools: { type: "object", additionalProperties: { type: "integer", minimum: 1, maximum: 999 } },
            preset: { type: "string", maxLength: 80 },
          },
        },
        gm: { type: "boolean" },
        pin: { type: "string", minLength: 6, maxLength: 20, pattern: "\\S" },
        takeOver: { type: "boolean" },
      }),
    },
    async (request, reply) => {
      const device = await seated(request, reply);
      if (!device) return reply;
      const { playerName, ...claim } = request.body;
      await tables.claim(device, playerName, claim, await auth.isSession(request.cookies[ADMIN_COOKIE]));
      return reply.code(204).send();
    },
  );

  app.post<{ Body: { pin: string; current?: string } }>(
    "/api/table/pin",
    {
      ...STRICT,
      ...body(["pin"], {
        pin: { type: "string", minLength: 6, maxLength: 20, pattern: "\\S" },
        current: { type: "string", maxLength: 20 },
      }),
    },
    async (request, reply) => {
      const device = await seated(request, reply);
      if (!device) return reply;
      await tables.setPin(device, request.body.pin, request.body.current);
      return reply.code(204).send();
    },
  );

  app.post<{ Body: { character: string } }>(
    "/api/table/pin/reset",
    { ...STRICT, ...body(["character"], { character: { type: "string", format: "uuid" } }) },
    async (request, reply) => {
      const device = await seated(request, reply);
      if (!device) return reply;
      await tables.resetPin(device, request.body.character, await auth.isSession(request.cookies[ADMIN_COOKIE]));
      return reply.code(204).send();
    },
  );

  app.post("/api/table/leave", async (request, reply) => {
    const device = await seated(request, reply);
    if (!device) return reply;
    await tables.leave(device);
    return reply.code(204).send();
  });
}
