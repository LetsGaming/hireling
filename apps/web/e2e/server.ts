// The real API over an in-memory PostgreSQL, for the end-to-end checks. Never part of the product.
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { buildApp } from "../../api/src/app.js";
import { createAdminAuth } from "../../api/src/auth/admin.js";
import type { Importer } from "../../api/src/imports/client.js";
import { createSessions } from "../../api/src/session/service.js";
import { createSystemStore } from "../../api/src/systems/store.js";
import { createTables } from "../../api/src/table/store.js";
import { testDb } from "../../api/test/helpers.js";

const db = await testDb();
const definition = readFileSync(new URL("../../../fixtures/systems/d20-fragment.json", import.meta.url), "utf8");
await createSystemStore(db).save(JSON.parse(definition));

// No importer runs here: it is only needed for the adventure routes to exist.
const imports = { importer: {} as Importer, dataDir: tmpdir() };
const app = await buildApp({ db, secureCookies: false, imports, trustedProxies: ["127.0.0.1", "::1"] });
// Every spec runs on one machine. A request that claims no address gets a fresh one, so that the limit
// on sign-ins and joins counts only what a spec means to count.
let strangers = 0;
app.server.prependListener("request", (request) => {
  request.headers["x-forwarded-for"] ??= `10.0.${Math.floor(++strangers / 250) % 250}.${(strangers % 250) + 1}`;
});
app.get("/api/e2e/setup-code", async () => ({ code: await createAdminAuth(db).issueSetupCode() }));
const tables = createTables(db, createSessions(db));
app.get("/api/e2e/invite", async () => ({ invite: await tables.createInvite() }));
app.post<{ Querystring: { room: string }; Body: object }>("/api/e2e/adventure", async (request, reply) => {
  await db.query("INSERT INTO adventures (campaign_id, body) SELECT id, $1::jsonb FROM campaigns WHERE room_code = $2", [
    JSON.stringify(request.body),
    request.query.room,
  ]);
  return reply.code(204).send();
});
app.post<{ Querystring: { room: string }; Body: { kind: string; name: string; sections: object[] } }>(
  "/api/e2e/document",
  async (request, reply) => {
    const { kind, name, sections } = request.body;
    await db.query(
      `INSERT INTO reference_documents (id, campaign_id, kind, name, sections)
       SELECT gen_random_uuid(), id, $1, $2, $3::jsonb FROM campaigns WHERE room_code = $4`,
      [kind, name, JSON.stringify(sections), request.query.room],
    );
    return reply.code(204).send();
  },
);
await app.listen({ host: "127.0.0.1", port: Number(process.env.PORT) });
