import { buildApp } from "./app.js";
import { createAdminAuth } from "./auth/admin.js";
import { connectPostgres } from "./db/db.js";
import { httpImporter } from "./imports/client.js";
import { migrate } from "./db/migrations.js";
import { checkDefinitions } from "./systems/check.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set.");

const db = connectPostgres(databaseUrl);
await migrate(db);
// A check that cannot run is no reason to keep the table from starting.
await checkDefinitions(db, (line) => console.warn(line)).catch((error: unknown) =>
  console.warn("The stored definitions could not be checked.", error),
);

const app = await buildApp({
  db,
  trustedProxies: process.env.TRUSTED_PROXIES?.split(",").filter(Boolean) ?? [],
  // Left out, each cookie follows the protocol its request came over.
  ...(process.env.COOKIE_SECURE ? { secureCookies: process.env.COOKIE_SECURE !== "false" } : {}),
  imports: {
    importer: httpImporter(process.env.IMPORTER_URL ?? "http://127.0.0.1:8000"),
    dataDir: process.env.DATA_DIR ?? "data",
  },
});
await app.listen({ host: process.env.HOST ?? "127.0.0.1", port: Number(process.env.PORT ?? 3000) });

const setupCode = await createAdminAuth(db).issueSetupCode();
// Printed on purpose: reading the server log is how the operator proves ownership of a new instance.
if (setupCode) console.log(`No admin yet. One-time setup code: ${setupCode}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void app.close().then(() => db.close()));
}
