import type { Page } from "@playwright/test";
import { gmBody, reviewEntries, sheetImport, steps } from "../test/admin-data.ts";
import { definition } from "../test/table-data.ts";
import { serveByNetworkName } from "./network.ts";
import { picture, PICTURES } from "./pictures.ts";

export interface Scenario {
  hasAdmin?: boolean;
  signedIn?: boolean;
  job?: "running" | "done" | "failed";
  playerEdition?: boolean;
  /** An upload that never finishes. */
  stuck?: boolean;
  /** The server does not answer. */
  down?: boolean;
  /** Saving the book works. */
  saves?: boolean;
  /** The campaign already has an adventure. */
  adventure?: boolean;
  /** Nothing is uploaded or started yet. */
  fresh?: boolean;
  /** The campaign is from before GM passwords. */
  noPassword?: boolean;
  /** Milliseconds before REST answers, as on a slow network. */
  delay?: number;
}

const FILE_NAME = "a-rulebook-with-a-very-long-file-name-that-does-not-fit-on-a-phone.pdf";

const LONG = "A very long name that an importer can produce from a heading that runs over two lines";

const NOTICE =
  "This work includes material from a document by its publisher, available at https://example.com/a-long-address/that-does-not-wrap-by-itself/at-all. It is licensed under an open licence.";

const CAMPAIGN = {
  name: LONG,
  roomCode: "ABC234",
  systemId: "synthetic",
  system: "Synthetic system with a long name",
  attribution: NOTICE,
  version: 1,
  setting: { open: false, known: true, book: false },
  latest: 2,
  adventure: false,
  seats: [
    { kind: "gm", character: null, player: "Gwen", pin: false, held: true },
    { kind: "player", character: "wren", player: LONG, pin: true, held: true },
    { kind: "player", character: "osk", player: "Mira", pin: false, held: false },
  ],
  characters: [
    { id: "wren", name: LONG, claimed: true, premade: true },
    { id: "osk", name: "Osk", claimed: true, premade: true },
    { id: "tam", name: "Tam", claimed: false, premade: true },
  ],
};

/** With one section inside another and a skill listed under it. */
function entries() {
  return reviewEntries().map((entry) => {
    if (entry.id === "frightened" && entry.list === "ruleEntries") {
      return { ...entry, pictures: PICTURES, body: { ...entry.body, title: LONG, unbrokenFieldName: "x".repeat(80) } };
    }
    if (entry.id === "saving-throw-rule") return { ...entry, body: { ...entry.body, parent: "frightened" } };
    if (entry.id === "climb") return { ...entry, body: { ...entry.body, ruleEntry: "frightened" } };
    // Something must be accepted before the review can be finished without the rest.
    if (entry.id === "warden") return { ...entry, status: "accepted" as const };
    return entry;
  });
}

/** Answers the API as the server would, so the real app can be laid out without one. */
export async function mockAdminApi(page: Page, scenario: Scenario = {}) {
  const { hasAdmin = true, signedIn = true, job = "done", playerEdition = true, stuck = false, down = false, saves = false, fresh = false, adventure = false, noPassword = false, delay = 0 } = scenario;
  await serveByNetworkName(page);
  await page.route("**/api/**", async (route) => {
    if (delay) await new Promise((done) => setTimeout(done, delay));
    const url = new URL(route.request().url());
    const path = url.pathname.replace("/api/admin/", "");
    const reply = (json: unknown, status = 200) => route.fulfill({ status, json });
    if (path.startsWith("imports/j1/pictures/")) return picture(route);
    if (path === "state") return down ? route.abort() : reply({ hasAdmin, signedIn });
    if (path === "login") {
      return route.fulfill({ status: 429, json: { error: "Sign-in failed." }, headers: { "retry-after": "900" } });
    }
    if (path === "setup") return reply({ error: "The setup code is wrong or already used." }, 403);
    if (path === "/api/systems") return reply(fresh ? [] : [{ id: "synthetic", name: CAMPAIGN.system }]);
    if (path === "campaigns") return reply(fresh ? [] : [{ id: "c1", name: LONG, roomCode: "ABC234" }]);
    if (path === "campaigns/c1") return reply({ ...CAMPAIGN, adventure, hasPassword: !noPassword });
    if (path === "campaigns/c1/draft/definition") return reply(definition);
    if (path === "campaigns/c1/draft") {
      return route.request().method() === "PUT"
        ? reply({ fields: {}, attributes: {}, abilities: [], items: [], background: [], pools: {}, ...(route.request().postDataJSON() as object) })
        : reply({ error: "not-found" }, 404);
    }
    if (path === "adventure-profiles") return reply([{ id: "synthetic", name: "Synthetic adventure" }]);
    if (path === "campaigns/c1/adventure") {
      return adventure ? reply({ scenes: 14, threats: 37, tests: 52, facts: 120 }) : reply({ error: "Not found." }, 404);
    }
    if (path === "reference-profiles") {
      return reply([
        { id: "setting", name: LONG, kind: "setting" },
        { id: "variant", name: "Synthetic rule variant", kind: "variant" },
      ]);
    }
    if (path === "campaigns/c1/documents") {
      return reply([
        { id: "d1", kind: "setting", name: "Supercalifragilisticexpialidocious".repeat(2).slice(0, 60), sections: 165 },
        { id: "d2", kind: "variant", name: "House rules", sections: 3 },
      ]);
    }
    if (path === "systems/bundled") {
      return reply([
        { id: "open", name: LONG, attribution: NOTICE, installed: false },
        { id: "other", name: "Another game", installed: true },
      ]);
    }
    if (path === "invites") {
      return route.request().method() === "GET"
        ? reply([
            { id: "i1", expiresAt: "2026-12-20T10:00:00Z" },
            { id: "i2", expiresAt: "2026-12-18T18:30:00Z" },
          ])
        : reply({ invite: "K7M2Q9XDAB" });
    }
    if (path === "sheet-profiles") return reply([{ id: "synthetic", name: "Synthetic sheet" }]);
    if (path === "campaigns/c1/characters/import") {
      const gap = { field: "attributes.willpower-of-a-very-long-name", message: "Not found on the sheet." };
      const blanket = { kind: "item", index: 7, label: LONG, confidence: 0, suggestions: [] };
      const characters = sheetImport.characters.map((c) => ({ ...c, warnings: [...c.warnings, gap], matches: [...c.matches, blanket] }));
      return reply({ ...sheetImport, characters });
    }
    if (path === "imports") {
      if (route.request().method() === "POST") return stuck ? undefined : reply({ id: "j1" }, 202);
      if (fresh) return reply([]);
      return reply([
        { id: "j1", profile: "synthetic", status: job, createdAt: "2026-12-12T10:00:00Z", fileName: FILE_NAME, saved: false },
        { id: "j0", profile: "synthetic", status: "failed", createdAt: "2026-12-01T10:00:00Z", fileName: null, saved: false },
      ]);
    }
    if (path === "imports/j1/entries/entities/marsh-wight") {
      const found = entries().find((entry) => entry.id === "marsh-wight");
      return reply(url.searchParams.has("revealGm") ? { ...found, body: gmBody, page: 5 } : found);
    }
    if (path === "import/profiles") {
      if (route.request().method() === "POST") {
        const problems = ["layout: Field required", `headings.0.font: ${FILE_NAME}`];
        return route.fulfill({ status: 422, json: { error: "This profile cannot be used.", problems } });
      }
      return reply([
        { id: "synthetic", name: "Synthetic rules book" },
        { id: "mine", name: FILE_NAME, own: true },
      ]);
    }
    if (path === "imports/j1") {
      return reply({
        id: "j1",
        profile: "synthetic",
        fileName: FILE_NAME,
        playerEdition,
        status: job,
        error: job === "failed" ? "It holds no readable text: it is damaged, or its pages are pictures. Use the publisher's own PDF, not a scan." : null,
        steps:
          job === "done"
            ? steps("done", "done", "done", "done", "done")
            : steps("done", "done", job === "failed" ? "failed" : "running"),
        counts: job === "done" ? { pending: entries().length, accepted: 0, skipped: 0 } : null,
      });
    }
    if (path === "imports/j1/entries") return reply(entries());
    if (path === "imports/j1/seed") {
      if (saves) return reply({ systemId: "synthetic", version: 2 });
      return reply(
        {
          error: "The accepted entries do not fit together.",
          problems: [
            { code: "unknown-reference", list: "skills", id: "climb", targetLists: ["attributes"], targetId: "might" },
            { code: "shape", list: "ruleEntries", id: "frightened", field: "summary" },
            { code: "gm" },
          ],
        },
        422,
      );
    }
    return reply({ error: "Not mocked." }, 404);
  });
}
