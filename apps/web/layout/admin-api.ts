import type { Page } from "@playwright/test";
import { gmBody, reviewEntries, steps } from "../test/admin-data.ts";

export interface Scenario {
  hasAdmin?: boolean;
  signedIn?: boolean;
  job?: "running" | "done" | "failed";
}

const LONG = "A very long name that an importer can produce from a heading that runs over two lines";

function entries() {
  return reviewEntries().map((entry) =>
    entry.id === "frightened" && entry.list === "ruleEntries"
      ? { ...entry, body: { ...entry.body, title: LONG, sourceAnchorIdentifier: "x".repeat(80) } }
      : entry,
  );
}

/** Answers the API as the server would, so the real app can be laid out without one. */
export async function mockAdminApi(page: Page, { hasAdmin = true, signedIn = true, job = "done" }: Scenario = {}) {
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace("/api/admin/", "");
    const reply = (json: unknown, status = 200) => route.fulfill({ status, json });
    if (path === "state") return reply({ hasAdmin, signedIn });
    if (path === "login") return reply({ error: "Sign-in failed." }, 429);
    if (path === "setup") return reply({ error: "The setup code is wrong or already used." }, 403);
    if (path === "imports") {
      return reply([
        { id: "j1", profile: "synthetic", status: job, createdAt: "2026-12-12T10:00:00Z" },
        { id: "j0", profile: "synthetic", status: "failed", createdAt: "2026-12-01T10:00:00Z" },
      ]);
    }
    if (path === "imports/j1/entries/entities/marsh-wight") {
      const found = entries().find((entry) => entry.id === "marsh-wight");
      return reply({ ...found, body: url.searchParams.has("revealGm") ? gmBody : null });
    }
    if (path === "import/profiles") return reply([{ id: "synthetic", name: "Synthetic rules book" }]);
    if (path === "imports/j1") {
      return reply({
        id: "j1",
        profile: "synthetic",
        status: job,
        error: job === "failed" ? "The file has no text layer, so nothing could be read from it." : null,
        steps:
          job === "done"
            ? steps("done", "done", "done", "done", "done")
            : steps("done", "done", job === "failed" ? "failed" : "running"),
        counts: job === "done" ? { pending: entries().length, accepted: 0, skipped: 0 } : null,
      });
    }
    if (path === "imports/j1/entries") return reply(entries());
    if (path === "imports/j1/seed") {
      return reply(
        {
          error: "The accepted entries do not fit together.",
          details: ['skill climb: unknown attributes id "might"', 'entity (GM entry): unknown entityTypes id "creature"'],
        },
        422,
      );
    }
    return reply({ error: "Not mocked." }, 404);
  });
}
