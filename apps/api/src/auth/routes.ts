import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { AdminAuth } from "./admin.js";

export const ADMIN_COOKIE = "hireling_admin";

const PASSWORD = { type: "string", minLength: 10, maxLength: 200 } as const;

// Per client address, on top of the per-account lockout.
const STRICT = { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };

function setSession(request: FastifyRequest, reply: FastifyReply, token: string): void {
  reply.setCookie(ADMIN_COOKIE, token, {
    path: "/api",
    httpOnly: true,
    sameSite: "strict",
    secure: request.protocol === "https",
  });
}

export function registerAdminRoutes(app: FastifyInstance, auth: AdminAuth): void {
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
      const token = await auth.claim(request.body.code, request.body.password);
      if (!token) return reply.code(403).send({ error: "The setup code is wrong or already used." });
      setSession(request, reply, token);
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
      const result = await auth.login(request.body.password);
      if (!result.ok) {
        const status = result.reason === "locked" ? 429 : 401;
        return reply.code(status).send({ error: "Sign-in failed. Check the password or wait and try again." });
      }
      setSession(request, reply, result.token);
      return reply.code(204).send();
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
