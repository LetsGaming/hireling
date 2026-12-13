import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import { createAdminAuth } from "./auth/admin.js";
import { registerAdminRoutes } from "./auth/routes.js";
import type { Db } from "./db/db.js";

export interface AppOptions {
  db: Db;
  /** Addresses of reverse proxies whose forwarded headers are believed. */
  trustedProxies?: string[];
  /** Turn off only for a plain-HTTP instance on a private network. */
  secureCookies?: boolean;
}

export async function buildApp({ db, trustedProxies = [], secureCookies = true }: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({ trustProxy: trustedProxies.length > 0 ? trustedProxies : false });
  await app.register(cookie);
  await app.register(rateLimit, { global: false });

  app.get("/api/health", async () => {
    await db.query("SELECT 1");
    return { status: "ok" };
  });
  registerAdminRoutes(app, createAdminAuth(db), secureCookies);
  return app;
}
