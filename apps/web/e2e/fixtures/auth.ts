// One seeded table for each worker, and a page signed in as any of its roles.
import { type BrowserContext, type Page, test as base } from "@playwright/test";
import { type Actor, admin, call, newActor, seedTable, type Table } from "../seed/table.ts";

export type Role = "admin" | "gm" | "wren" | "osk" | "adminGm" | "adminWren";

export interface World {
  table: Table;
  admin: Actor;
}

/** Workers share one server, and each new setup code replaces the last, so claiming it can take a few tries. */
async function signedInAdmin(origin: string): Promise<Actor> {
  for (let attempt = 1; ; attempt++) {
    const { code } = (await (await call(origin, newActor(), "GET", "/api/e2e/setup-code")).json()) as {
      code: string | null;
    };
    try {
      return await admin(origin, code ?? undefined);
    } catch (error) {
      if (attempt === 10) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100 * attempt * Math.random()));
    }
  }
}

export const test = base.extend<{ as: (role: Role) => Promise<Page> }, { world: World }>({
  world: [
    // eslint-disable-next-line no-empty-pattern -- Playwright reads the fixtures a test asks for from this pattern.
    async ({}, use, info) => {
      const origin = info.project.use.baseURL as string;
      const asAdmin = await signedInAdmin(origin);
      const table = await seedTable(origin, asAdmin, { name: `Roles ${info.workerIndex}` });
      await use({ table, admin: asAdmin });
    },
    { scope: "worker" },
  ],
  as: async ({ browser, baseURL, world }, use) => {
    const contexts: BrowserContext[] = [];
    const { table } = world;
    const holders: Record<Role, (Actor | null)[]> = {
      admin: [world.admin],
      gm: [table.gm],
      wren: [table.wren],
      osk: [table.osk],
      adminGm: [world.admin, table.gm],
      adminWren: [world.admin, table.wren],
    };
    await use(async (role) => {
      const context = await browser.newContext({ baseURL: baseURL as string });
      contexts.push(context);
      const pairs = holders[role].flatMap((actor) => actor?.cookie.split("; ") ?? []).filter(Boolean);
      await context.addCookies(
        pairs.map((pair) => ({
          name: pair.slice(0, pair.indexOf("=")),
          value: pair.slice(pair.indexOf("=") + 1),
          domain: new URL(baseURL as string).hostname,
          path: "/api",
          httpOnly: true,
          sameSite: "Strict" as const,
        })),
      );
      return context.newPage();
    });
    await Promise.all(contexts.map((context) => context.close()));
  },
});

export { expect } from "@playwright/test";
