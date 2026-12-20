import { expect, type Page } from "@playwright/test";
import type { Scenario } from "./admin-api.ts";
import { NETWORK } from "./network.ts";

export interface View {
  url: string;
  scenario?: Scenario;
  /** Brings the screen into its state once the page has loaded. */
  act?: (page: Page) => Promise<void>;
}

const click = (page: Page, name: string | RegExp) => page.getByRole("button", { name }).first().click();
const REVIEW = "/admin/imports/j1/review";

export const VIEWS: Record<string, View> = {
  "admin checklist on a new server": { url: "/admin", scenario: { fresh: true } },
  "admin checklist": { url: "/admin" },
  "admin help": { url: "/admin/help" },
  "adding without a book": { url: "/admin/systems" },
  "a definition file not chosen": { url: "/admin/systems", act: (page) => click(page, "Install the file") },
  "invite code": {
    url: "/admin/invite",
    act: async (page) => {
      await click(page, "Create invite code");
      await expect(page.locator("[data-invite]")).toBeVisible();
    },
  },
  "managing a campaign": { url: "/admin/campaigns/c1" },
  "adding a character to a campaign": { url: "/admin/campaigns/c1/add?step=about" },
  "adding a character to a campaign, check": {
    url: "/admin/campaigns/c1/add?step=about",
    act: async (page) => {
      await page.getByLabel("Name", { exact: true }).fill("Pim");
      await page.getByLabel("Name", { exact: true }).blur();
      for (const next of [/^Next: Numbers/, /^Next: Abilities/, /^Next: Pools/, /^Next: Background/, /^Next: Check/]) {
        await click(page, next);
      }
      await expect(page.getByText("Done adds it to the campaign")).toBeVisible();
    },
  },
  "a campaign with an adventure": { url: "/admin/campaigns/c1", scenario: { adventure: true } },
  "managing a campaign by its GM password": { url: "/campaigns/c1", scenario: { signedIn: false } },
  "a campaign without a GM password": { url: "/admin/campaigns/c1", scenario: { noPassword: true } },
  "replacing an adventure": {
    url: "/admin/campaigns/c1",
    scenario: { adventure: true },
    act: (page) => click(page, "Replace the adventure"),
  },
  "deleting an adventure": {
    url: "/admin/campaigns/c1",
    scenario: { adventure: true },
    act: (page) => click(page, "Delete the adventure"),
  },
  "the warning before GM material": {
    url: "/admin/campaigns/c1",
    scenario: { adventure: true },
    act: (page) => click(page, "Open GM material"),
  },
  "adding a document": { url: "/admin/campaigns/c1", act: (page) => click(page, "Add a document") },
  "replacing a document": { url: "/admin/campaigns/c1", act: (page) => click(page, "Replace House rules") },
  "deleting a document": { url: "/admin/campaigns/c1", act: (page) => click(page, "Delete House rules") },
  "freeing a seat": { url: "/admin/campaigns/c1", act: (page) => click(page, /Free the seat/) },
  "freeing the GM seat": { url: "/admin/campaigns/c1", act: (page) => click(page, "Free the GM seat") },
  "the QR code unfolded": { url: `${NETWORK}/admin/campaigns/c1`, act: (page) => page.locator(".join-qr summary").click() },
  "change the password": { url: "/admin/password", act: (page) => click(page, "Change the password") },
  "gaps and plain gear unfolded": {
    url: "/admin/characters",
    act: async (page) => {
      await page.locator("input[name=file]").setInputFiles({ name: "sheets.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") });
      await click(page, "Read the sheets");
      await expect(page.getByRole("button", { name: "Add to the campaign" })).toBeVisible();
      for (const summary of await page.locator("summary").all()) await summary.click();
    },
  },
  "the filters unfolded": {
    url: REVIEW,
    act: async (page) => {
      const filters = page.getByRole("button", { name: /^Filters/ });
      if (await filters.isVisible()) await filters.click();
    },
  },
  "the admin menu": {
    url: "/admin",
    act: async (page) => {
      const menu = page.getByRole("button", { name: "Menu" });
      if (await menu.isVisible()) await menu.click();
    },
  },
  "revoking an invite code": { url: "/admin/invite", act: (page) => click(page, /^Revoke/) },
  "resetting a PIN": { url: "/admin/campaigns/c1", act: (page) => click(page, /Reset PIN/) },
  "deleting a character": { url: "/admin/campaigns/c1", act: (page) => click(page, "Delete Osk") },
  "deleting a campaign": { url: "/admin/campaigns/c1", act: (page) => click(page, "Delete this campaign") },
  "searching the review": {
    url: REVIEW,
    act: (page) => page.locator("input[type=search]").fill("saving"),
  },
  "a section of the book": { url: REVIEW, act: (page) => page.locator(".section-row").first().click() },
  "finishing with entries open": { url: REVIEW, act: (page) => click(page, "Finish") },
  "rulebook saved": {
    url: REVIEW,
    scenario: { saves: true },
    act: async (page) => {
      await click(page, "Finish");
      await click(page, "Finish without them");
      await expect(page.getByRole("heading", { name: "Rulebook saved" })).toBeVisible();
    },
  },
  "asking to take the new version": {
    url: REVIEW,
    scenario: { saves: true },
    act: async (page) => {
      await click(page, "Finish");
      await click(page, "Finish without them");
      await click(page, /Update to the new version/);
      await expect(page.getByRole("button", { name: "Keep the current one" })).toBeFocused();
    },
  },
  "asking to update a campaign": {
    url: "/admin/campaigns/c1",
    act: (page) => click(page, "Update to the new version"),
  },
  "setup with a refused code": {
    url: "/admin/setup",
    scenario: { hasAdmin: false, signedIn: false },
    act: async (page) => {
      await page.locator("input[name=code]").fill("WRONGCODE123");
      await page.locator("input[name=password]").fill("long enough one");
      await page.locator("input[name=repeat]").fill("long enough one");
      await click(page, "Create the admin");
      await expect(page.getByRole("alert")).toBeVisible();
    },
  },
  "locked sign-in": {
    url: "/admin/sign-in",
    scenario: { signedIn: false },
    act: async (page) => {
      await page.getByLabel("Admin password").fill("whatever it is");
      await click(page, "Sign in");
      await expect(page.getByRole("alert")).toContainText("locked");
    },
  },
  upload: {
    url: "/admin/import",
    act: async (page) => {
      await page.locator("input[name=file]").setInputFiles({
        name: "a-rulebook-with-a-very-long-file-name-that-does-not-fit-on-a-phone.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.7"),
      });
    },
  },
  "refused book profile": {
    url: "/admin/import",
    act: async (page) => {
      const file = { name: "mine.yaml", mimeType: "text/yaml", buffer: Buffer.from("id: mine") };
      await page.locator("input[name=profile-file]").setInputFiles(file);
      await click(page, "Add the profile");
      await expect(page.getByText("This profile cannot be used.")).toBeVisible();
    },
  },
  "removing an earlier import": { url: "/admin/import", act: (page) => click(page, "Delete import") },
  "sending a book": {
    url: "/admin/import",
    scenario: { stuck: true },
    act: async (page) => {
      await page.locator("select[name=profile]").selectOption("synthetic");
      await page.locator("input[name=file]").setInputFiles({
        name: "a-rulebook-with-a-very-long-file-name-that-does-not-fit-on-a-phone.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.7"),
      });
      await click(page, "Upload and read");
      await expect(page.getByRole("button", { name: "Cancel upload" })).toBeVisible();
    },
  },
  "cancelling a running import": {
    url: "/admin/imports/j1",
    scenario: { job: "running" },
    act: (page) => click(page, "Cancel import"),
  },
  "sheet import": { url: "/admin/characters" },
  "sheet names to resolve": {
    url: "/admin/characters",
    act: async (page) => {
      await page.locator("input[name=file]").setInputFiles({ name: "sheets.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") });
      await click(page, "Read the sheets");
      await expect(page.getByRole("button", { name: "Add to the campaign" })).toBeVisible();
    },
  },
  "running import": { url: "/admin/imports/j1", scenario: { job: "running" } },
  "failed import": { url: "/admin/imports/j1", scenario: { job: "failed" } },
  "review list": { url: REVIEW },
  "review with seed errors": {
    url: REVIEW,
    act: async (page) => {
      await click(page, "Finish");
      await click(page, "Finish without them");
      await expect(page.getByRole("alert")).toBeVisible();
    },
  },
  "review entry": { url: `${REVIEW}?entry=1` },
  "review entry being edited": {
    url: `${REVIEW}?entry=1`,
    act: (page) => click(page, "Edit"),
  },
  "full book behind its warning": {
    url: `${REVIEW}?entry=1`,
    scenario: { playerEdition: false },
    act: (page) => click(page, "Open the full book"),
  },
  "unsaved changes": {
    url: `${REVIEW}?entry=1`,
    act: async (page) => {
      await click(page, "Edit");
      await page.locator("textarea[name=summary]").fill("Half written.");
      await click(page, "Next entry");
      await expect(page.getByRole("button", { name: "Keep editing" })).toBeVisible();
    },
  },
  "rows with a problem": {
    url: `${REVIEW}?entry=1`,
    act: async (page) => {
      await click(page, "Edit");
      await click(page, "Add link");
      await click(page, "Save and accept");
      await expect(page.locator("[aria-invalid=true]")).toBeFocused();
    },
  },
  "unreachable after a retry": {
    url: "/admin/unreachable",
    scenario: { down: true },
    act: async (page) => {
      await click(page, "Try again");
      await expect(page.getByText("Still no answer")).toBeVisible();
    },
  },
  "folded GM-only entry": { url: `${REVIEW}?entry=0` },
  "accepting GM entries unopened": { url: `${REVIEW}?entry=0`, act: (page) => click(page, "Accept unopened") },
};
