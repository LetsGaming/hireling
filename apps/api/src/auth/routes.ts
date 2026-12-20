import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { AdminAuth, Tokens } from "./admin.js";

const UNCHANGED = "The new password is the same as the current one.";

export const ADMIN_COOKIE = "hireling_admin";
export const DEVICE_COOKIE = "hireling_admin_device";

export const PASSWORD = { type: "string", minLength: 10, maxLength: 200 } as const;

// Per client address, on top of the per-account lockout.
const STRICT = { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };

/**
 * For a seat cookie only. Unless forced, it is `Secure` when the page is on HTTPS: a phone on a home
 * network over plain HTTP would otherwise drop it and never keep its seat. The page's own origin
 * counts too, in case an HTTPS proxy in front does not say what it saw.
 */
export const secureFor = (request: FastifyRequest, forced: boolean | undefined): boolean =>
  forced ?? (request.protocol === "https" || (request.headers.origin?.startsWith("https://") ?? false));

function setCookies(reply: FastifyReply, tokens: Tokens, secure: boolean): void {
  const options = { path: "/api", httpOnly: true, sameSite: "strict" as const, secure };
  reply.setCookie(ADMIN_COOKIE, tokens.session, options);
  reply.setCookie(DEVICE_COOKIE, tokens.device, { ...options, maxAge: 365 * 24 * 3600 });
}

export function registerAdminRoutes(app: FastifyInstance, auth: AdminAuth, secureCookies?: boolean | undefined): void {
  app.get("/api/admin/state", async (request) => ({
    hasAdmin: await auth.hasAdmin(),
    signedIn: await auth.isSession(request.cookies[ADMIN_COOKIE]),
  }));

  app.post<{ Body: { code: string; password: string } }>(
    "/api/admin/setup",
    {
      ...STRICT,
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["code", "password"],
          properties: { code: { type: "string", maxLength: 40 }, password: PASSWORD },
        },
      },
    },
    async (request, reply) => {
      const tokens = await auth.claim(request.body.code, request.body.password);
      if (!tokens) return reply.code(403).send({ error: "The setup code is wrong or already used." });
      setCookies(reply, tokens, secureCookies ?? true);
      return reply.code(204).send();
    },
  );

  app.post<{ Body: { password: string } }>(
    "/api/admin/login",
    {
      ...STRICT,
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["password"],
          properties: { password: { type: "string", maxLength: 200 } },
        },
      },
    },
    async (request, reply) => {
      const result = await auth.login(request.body.password, request.cookies[DEVICE_COOKIE]);
      if (!result.ok) {
        if (result.reason === "locked") reply.header("retry-after", result.retryAfter);
        const status = result.reason === "locked" ? 429 : 401;
        return reply.code(status).send({ error: "Sign-in failed. Check the password or wait and try again." });
      }
      setCookies(reply, result, secureCookies ?? true);
      return reply.code(204).send();
    },
  );

  app.post<{ Body: { current: string; password: string } }>(
    "/api/admin/password",
    {
      ...STRICT,
      // Checked before the body is read, so that only the admin learns anything from the schema.
      onRequest: requireAdmin(auth),
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["current", "password"],
          properties: { current: { type: "string", maxLength: 200 }, password: PASSWORD },
        },
      },
    },
    async (request, reply) => {
      const result = await auth.changePassword(
        request.cookies[ADMIN_COOKIE] as string,
        request.body.current,
        request.body.password,
        request.cookies[DEVICE_COOKIE],
      );
      if (result.ok) return reply.code(204).send();
      if (result.reason === "locked") {
        reply.header("retry-after", result.retryAfter);
        return reply.code(429).send({ error: "Too many wrong passwords. Wait, then try again." });
      }
      if (result.reason === "unchanged") return reply.code(400).send({ error: UNCHANGED });
      // Not 401: the admin is signed in, and the screens answer 401 with the sign-in page.
      return reply.code(403).send({ error: "The current password is wrong." });
    },
  );

  app.post("/api/admin/logout", async (request, reply) => {
    const token = request.cookies[ADMIN_COOKIE];
    if (token) await auth.logout(token);
    return reply.clearCookie(ADMIN_COOKIE, { path: "/api" }).code(204).send();
  });
}

/** Route guard for everything only the instance admin may do. */
export function requireAdmin(auth: AdminAuth) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<unknown> => {
    if (await auth.isSession(request.cookies[ADMIN_COOKIE])) return undefined;
    return reply.code(401).send({ error: "Admin sign-in required." });
  };
}

/**
 * Route guard for preparing and running a campaign: the admin, or a phone that entered its GM password.
 * `managedBy` answers which campaign the sender's phone manages; `reaches` whether the request stays
 * within it, which by default means the one named in the URL.
 */
export function requireManage(
  auth: AdminAuth,
  managedBy: (request: FastifyRequest) => Promise<string | null>,
  reaches: (request: FastifyRequest, campaignId: string) => boolean | Promise<boolean> = (request, campaignId) =>
    (request.params as { id?: string }).id === campaignId,
) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<unknown> => {
    if (await auth.isSession(request.cookies[ADMIN_COOKIE])) return undefined;
    const managed = await managedBy(request);
    if (managed !== null && (await reaches(request, managed))) return undefined;
    return reply.code(401).send({ error: "Admin sign-in or the GM password is required." });
  };
}
