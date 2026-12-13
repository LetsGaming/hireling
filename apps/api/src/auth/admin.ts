import type { Db } from "../db/db.js";
import { digest, hashPassword, lockoutSeconds, newCode, newToken, verifyPassword } from "./secrets.js";

const SESSION_HOURS = 12;

export type LoginResult =
  | { ok: true; token: string }
  | { ok: false; reason: "wrong-password" | "locked" | "no-admin" };

export function createAdminAuth(db: Db, now: () => Date = () => new Date()) {
  async function openSession(): Promise<string> {
    const token = newToken();
    const expires = new Date(now().getTime() + SESSION_HOURS * 3_600_000);
    await db.query("INSERT INTO admin_sessions (token_hash, expires_at) VALUES ($1, $2)", [digest(token), expires]);
    return token;
  }

  return {
    async hasAdmin(): Promise<boolean> {
      return (await db.query("SELECT 1 FROM admin")).rows.length > 0;
    },

    /** Returns a fresh one-time code while the instance has no admin, otherwise null. */
    async issueSetupCode(): Promise<string | null> {
      if (await this.hasAdmin()) return null;
      const code = newCode(12);
      await db.query(
        `INSERT INTO setup_code (code_hash) VALUES ($1)
         ON CONFLICT (only_row) DO UPDATE SET code_hash = excluded.code_hash`,
        [digest(code)],
      );
      return code;
    },

    /** Creates the admin. Only the holder of the setup code can do this, and only once. */
    async claim(code: string, password: string): Promise<string | null> {
      const passwordHash = await hashPassword(password);
      const claimed = await db.transaction(async (tx) => {
        const used = await tx.query("DELETE FROM setup_code WHERE code_hash = $1 RETURNING 1", [
          digest(code.trim().toUpperCase()),
        ]);
        if (used.rows.length === 0) return false;
        const created = await tx.query(
          "INSERT INTO admin (password_hash) VALUES ($1) ON CONFLICT (only_row) DO NOTHING RETURNING 1",
          [passwordHash],
        );
        return created.rows.length > 0;
      });
      return claimed ? openSession() : null;
    },

    async login(password: string): Promise<LoginResult> {
      const { rows } = await db.query<{ password_hash: string; failed_count: number; locked_until: Date | null }>(
        "SELECT password_hash, failed_count, locked_until FROM admin",
      );
      const admin = rows[0];
      if (!admin) return { ok: false, reason: "no-admin" };
      if (admin.locked_until && admin.locked_until > now()) return { ok: false, reason: "locked" };

      if (await verifyPassword(password, admin.password_hash)) {
        await db.query("UPDATE admin SET failed_count = 0, locked_until = NULL");
        return { ok: true, token: await openSession() };
      }
      const failed = admin.failed_count + 1;
      const until = new Date(now().getTime() + lockoutSeconds(failed) * 1000);
      await db.query("UPDATE admin SET failed_count = $1, locked_until = $2", [failed, until]);
      return { ok: false, reason: "wrong-password" };
    },

    async isSession(token: string | undefined): Promise<boolean> {
      if (!token) return false;
      const { rows } = await db.query("SELECT 1 FROM admin_sessions WHERE token_hash = $1 AND expires_at > $2", [
        digest(token),
        now(),
      ]);
      return rows.length > 0;
    },

    async logout(token: string): Promise<void> {
      await db.query("DELETE FROM admin_sessions WHERE token_hash = $1", [digest(token)]);
    },
  };
}

export type AdminAuth = ReturnType<typeof createAdminAuth>;
