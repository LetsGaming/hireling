// Run on the server by someone with shell access: `docker compose exec api node dist/reset-admin.js`.
import { createAdminAuth } from "./auth/admin.js";
import { connectPostgres } from "./db/db.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set.");

const db = connectPostgres(databaseUrl);
try {
  const code = await createAdminAuth(db).reset();
  console.log("The admin and all admin sessions were removed. Campaigns are unchanged.");
  console.log(`One-time setup code: ${code}`);
} finally {
  await db.close();
}
