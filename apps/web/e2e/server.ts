// The real API over an in-memory PostgreSQL, for the end-to-end checks. Never part of the product.
import { readFileSync } from "node:fs";
import { buildApp } from "../../api/src/app.js";
import { createSessions } from "../../api/src/session/service.js";
import { createSystemStore } from "../../api/src/systems/store.js";
import { createTables } from "../../api/src/table/store.js";
import { testDb } from "../../api/test/helpers.js";

const db = await testDb();
const definition = readFileSync(new URL("../../../fixtures/systems/d20-fragment.json", import.meta.url), "utf8");
await createSystemStore(db).save(JSON.parse(definition));

const app = await buildApp({ db, secureCookies: false });
const tables = createTables(db, createSessions(db));
app.get("/api/e2e/invite", async () => ({ invite: await tables.createInvite() }));
await app.listen({ host: "127.0.0.1", port: Number(process.env.PORT) });
