import type { Db, Tx } from "../db/db.js";
import { digest, hashPassword, lockoutSeconds, newCode, newToken, verifyPassword } from "./secrets.js";

const SESSION_HOURS = 12;

export interface Tokens {
  session: string;
  /** Marks a browser that has signed in before. It keeps its own failure count. */
  device: string;
}

export type LoginResult =
  | ({ ok: true } & Tokens)
  | { ok: false; reason: "wrong-password" | "no-admin" }
  /** `retryAfter` is in whole seconds. */
  | { ok: false; reason: "locked"; retryAfter: number };

interface Attempts {
  failed_count: number;
  locked_until: Date | null;
}

interface Account extends Attempts {
  password_hash: string;
}

type Checked =
  | { ok: true; known: boolean }
  | { ok: false; reason: "wrong-password" }
  | { ok: false; reason: "locked"; retryAfter: number };

export function createAdminAuth(db: Db, now: () => Date = () => new Date()) {
  // Both are written while the admin's row is held, so that a reset cannot run between the password and them.
  async function openSession(tx: Tx): Promise<string> {
    const token = newToken();
    const expires = new Date(now().getTime() + SESSION_HOURS * 3_600_000);
    await tx.query("INSERT INTO admin_sessions (token_hash, expires_at) VALUES ($1, $2)", [digest(token), expires]);
    return token;
  }

  async function rememberDevice(tx: Tx): Promise<string> {
    const token = newToken();
    await tx.query("INSERT INTO admin_devices (token_hash) VALUES ($1)", [digest(token)]);
    return token;
  }

  /**
   * Checks the admin's password and counts a failure. A known browser is counted on its own, so
   * strangers failing on purpose cannot lock the admin out. Everyone else shares the account's count.
   */
  async function check(tx: Tx, account: Account, password: string, device?: string): Promise<Checked> {
    const known = device
      ? (
          await tx.query<Attempts>(
            "SELECT failed_count, locked_until FROM admin_devices WHERE token_hash = $1 FOR UPDATE",
            [digest(device)],
          )
        ).rows[0]
      : undefined;
    const counter = known ?? account;
    const left = (counter.locked_until?.getTime() ?? 0) - now().getTime();
    if (left > 0) return { ok: false, reason: "locked", retryAfter: Math.ceil(left / 1000) };

    const right = await verifyPassword(password, account.password_hash);
    const failed = right ? 0 : counter.failed_count + 1;
    const until = right ? null : new Date(now().getTime() + lockoutSeconds(failed) * 1000);
    if (known) {
      await tx.query("UPDATE admin_devices SET failed_count = $2, locked_until = $3 WHERE token_hash = $1", [
        digest(device as string),
        failed,
        until,
      ]);
    } else {
      await tx.query("UPDATE admin SET failed_count = $1, locked_until = $2", [failed, until]);
    }
    return right ? { ok: true, known: known !== undefined } : { ok: false, reason: "wrong-password" };
  }

  const accountOf = async (tx: Tx): Promise<Account | undefined> =>
    (await tx.query<Account>("SELECT password_hash, failed_count, locked_until FROM admin FOR UPDATE")).rows[0];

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

    /** Removes the admin, their sessions and their known browsers, and returns a new setup code. */
    async reset(): Promise<string> {
      await db.transaction(async (tx) => {
        // The admin first: this waits for a sign-in in progress, whose session the next lines then remove.
        await tx.query("DELETE FROM admin");
        await tx.query("DELETE FROM admin_sessions");
        await tx.query("DELETE FROM admin_devices");
      });
      return (await this.issueSetupCode()) as string;
    },

    /** Creates the admin. Only the holder of the setup code can do this, and only once. */
    async claim(code: string, password: string): Promise<Tokens | null> {
      const passwordHash = await hashPassword(password);
      return db.transaction(async (tx) => {
        const used = await tx.query("DELETE FROM setup_code WHERE code_hash = $1 RETURNING 1", [
          digest(code.trim().toUpperCase()),
        ]);
        if (used.rows.length === 0) return null;
        const created = await tx.query(
          "INSERT INTO admin (password_hash) VALUES ($1) ON CONFLICT (only_row) DO NOTHING RETURNING 1",
          [passwordHash],
        );
        if (created.rows.length === 0) return null;
        return { session: await openSession(tx), device: await rememberDevice(tx) };
      });
    },

    async login(password: string, device?: string): Promise<LoginResult> {
      return db.transaction(async (tx): Promise<LoginResult> => {
        const account = await accountOf(tx);
        if (!account) return { ok: false, reason: "no-admin" };

        const checked = await check(tx, account, password, device);
        if (!checked.ok) return checked;
        return {
          ok: true,
          session: await openSession(tx),
          device: checked.known ? (device as string) : await rememberDevice(tx),
        };
      });

    },

    /**
     * Replaces the password. Every other sign-in ends, and every other browser loses its own failure
     * count, and unused invite and GM handover codes end: whoever knew the old password keeps nothing.
     */
    async changePassword(
      session: string,
      current: string,
      password: string,
      device?: string,
    ): Promise<{ ok: true } | { ok: false; reason: "unchanged" } | Exclude<Checked, { ok: true }>> {
      const passwordHash = await hashPassword(password);
      return db.transaction(async (tx) => {
        const account = await accountOf(tx);
        if (!account) return { ok: false, reason: "wrong-password" } as const;
        const checked = await check(tx, account, current, device);
        if (!checked.ok) return checked;
        if (password === current) return { ok: false, reason: "unchanged" } as const;
        await tx.query("UPDATE admin SET password_hash = $1", [passwordHash]);
        await tx.query("DELETE FROM admin_sessions WHERE token_hash <> $1", [digest(session)]);
        await tx.query("DELETE FROM admin_devices WHERE token_hash <> $1", [digest(device ?? "")]);
        await tx.query("DELETE FROM invites");
        await tx.query("DELETE FROM gm_handovers");
        return { ok: true } as const;
      });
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
