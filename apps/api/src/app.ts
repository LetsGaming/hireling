import type { FastifyRequest } from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import { createAdminAuth } from "./auth/admin.js";
import { registerAdminRoutes, requireAdmin, requireManage } from "./auth/routes.js";
import { registerCharacterRoutes, registerPortraitRoute } from "./characters/routes.js";
import type { Db } from "./db/db.js";
import { sameOrigin, unstorable } from "./input.js";

declare module "fastify" {
  interface FastifyContextConfig {
    /** The route checks its body itself. */
    checksText?: boolean;
  }
}
import { registerChannel } from "./session/channel.js";
import { createSessions } from "./session/service.js";
import { acceptedWarning, registerTableRoutes, sentPhone, TABLE_COOKIE } from "./table/routes.js";
import { createTables } from "./table/store.js";
import type { Importer } from "./imports/client.js";
import { registerImportRoutes, registerPlayerBook } from "./imports/routes.js";
import { registerCampaignRoutes } from "./table/manage.js";
import { registerPortraitUpload } from "./characters/portrait.js";
import { registerAssetRoutes } from "./table/assets.js";
import { registerAdventureRoutes } from "./table/adventure.js";
import { registerDocumentRoutes } from "./table/documents.js";
import { registerSystemRoutes } from "./systems/routes.js";
import { registerLibraryRoutes } from "./lookup/library.js";

export interface AppOptions {
  db: Db;
  /** Addresses of reverse proxies whose forwarded headers are believed. */
  trustedProxies?: string[];
  /** Turn off only for a plain-HTTP instance on a private network. */
  secureCookies?: boolean;
  imports?: { importer: Importer; dataDir: string };
}

export async function buildApp({ db, trustedProxies = [], secureCookies, imports }: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({ trustProxy: trustedProxies.length > 0 ? trustedProxies : false });
  await app.register(cookie);
  await app.register(rateLimit, { global: false });
  // A page of another port or host must not be able to act with this phone's cookies.
  app.addHook("onRequest", async (request, reply) => {
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return undefined;
    if (sameOrigin(request.headers.origin, request.host)) return undefined;
    return reply.code(403).send({ error: "This request came from another site." });
  });
  app.addHook("preValidation", async (request, reply) => {
    // A definition is checked by its own limits, which also stop one nested too deeply to walk.
    if (request.routeOptions.config.checksText) return undefined;
    if (!unstorable(request.body) && !unstorable(request.query)) return undefined;
    return reply
      .code(400)
      .send({ error: "The text has a character the server cannot store, such as a control code. Remove it and try again." });
  });
  // Answers carry private parts of sheets and notes: no cache on the way keeps them.
  app.addHook("onSend", async (request, reply, payload) => {
    if (request.url.startsWith("/api/") && !reply.hasHeader("cache-control")) reply.header("cache-control", "no-store");
    return payload;
  });

  app.get("/api/health", async () => {
    await db.query("SELECT 1");
    return { status: "ok" };
  });
  const auth = createAdminAuth(db);
  registerAdminRoutes(app, auth, secureCookies);
  await app.register(async (scope) => registerSystemRoutes(scope, { db, guard: requireAdmin(auth) }));

  const sessions = createSessions(db);
  const tables = createTables(db, sessions);
  const managedBy = async (request: FastifyRequest) => {
    const device = await tables.device(request.cookies[TABLE_COOKIE]);
    return device?.manages ? device.campaignId : null;
  };
  const manageGuard = requireManage(auth, managedBy);
  const anyGuard = requireManage(auth, managedBy, () => true);
  // A reading that is gone passes: the route then answers for itself that there is nothing.
  const readingGuard = requireManage(auth, managedBy, async (request, campaignId) => {
    const others = await db.query("SELECT 1 FROM sheet_imports WHERE id::text = $1 AND campaign_id <> $2", [
      (request.params as { id: string }).id,
      campaignId,
    ]);
    return others.rows.length === 0;
  });
  const managingDevice = async (request: FastifyRequest, campaignId: string) => {
    const device = await tables.device(request.cookies[TABLE_COOKIE]);
    return device?.manages && device.campaignId === campaignId ? device.tokenHash : null;
  };
  const sendersPhone = (request: FastifyRequest) => sentPhone(request, secureCookies);
  registerCampaignRoutes(app, { db, sessions, guard: requireAdmin(auth), manageGuard, managingDevice, sendersPhone });
  const seatedAs = (request: FastifyRequest) => tables.member(request.cookies[TABLE_COOKIE]);
  registerAssetRoutes(app, { db, sessions, member: seatedAs, definitionOf: (id) => tables.definitionFor(id) });
  await registerChannel(app, { sessions, member: (request) => tables.member(request.cookies[TABLE_COOKIE]) });
  const table = { db, sessions, dataDir: imports?.dataDir, tables, auth, secureCookies, manageGuard };
  await app.register(async (scope) => registerTableRoutes(scope, table));
  registerPortraitRoute(app, db, async (token) => (await tables.device(token))?.campaignId ?? null, TABLE_COOKIE);
  registerPlayerBook(app, db, (token) => tables.device(token), TABLE_COOKIE);
  registerLibraryRoutes(app, db, imports?.dataDir);
  if (imports) {
    const member = (request: FastifyRequest) => tables.member(request.cookies[TABLE_COOKIE]);
    await app.register((scope) => registerPortraitUpload(scope, { db, sessions, dataDir: imports.dataDir, member }));
    await app.register((scope) =>
      registerAdventureRoutes(scope, {
        db,
        ...imports,
        guard: manageGuard,
        anyGuard,
        member,
        sessions,
        reader: async (request) => {
          const device = await tables.device(request.cookies[TABLE_COOKIE]);
          if (!device) return null;
          if (await acceptedWarning(auth, request, device)) return device.campaignId;
          const who = await member(request);
          return who?.viewer.kind === "gm" ? who.campaignId : null;
        },
        definitionOf: (id) => tables.definitionFor(id),
        settingEntries: (id) => tables.settingEntries(id),
      }),
    );
    await app.register((scope) => registerDocumentRoutes(scope, { db, sessions, ...imports, guard: manageGuard, anyGuard }));
    await app.register((scope) =>
      registerCharacterRoutes(scope, { db, sessions, ...imports, guard: manageGuard, anyGuard, readingGuard }),
    );
  }
  if (imports) {
    await app.register((scope) => registerImportRoutes(scope, { db, ...imports, guard: requireAdmin(auth) }));
  }
  return app;
}
