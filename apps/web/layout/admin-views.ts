import { expect, type Page } from "@playwright/test";
import type { Scenario } from "./admin-api.ts";

export interface View {
  url: string;
  scenario?: Scenario;
  /** Brings the screen into its state once the page has loaded. */
  act?: (page: Page) => Promise<void>;
}

const click = (page: Page, name: string | RegExp) => page.getByRole("button", { name }).first().click();
const REVIEW = "/admin/imports/j1/review";

export const VIEWS: Record<string, View> = {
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
      await page.locator("input[type=file]").setInputFiles({
        name: "a-rulebook-with-a-very-long-file-name-that-does-not-fit-on-a-phone.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.7"),
      });
    },
  },
  "removing an earlier import": { url: "/admin/import", act: (page) => click(page, "Remove import") },
  "cancelling a running import": {
    url: "/admin/imports/j1",
    scenario: { job: "running" },
    act: (page) => click(page, "Cancel import"),
  },
  "running import": { url: "/admin/imports/j1", scenario: { job: "running" } },
  "failed import": { url: "/admin/imports/j1", scenario: { job: "failed" } },
  "review list": { url: REVIEW },
  "review with seed errors": {
    url: REVIEW,
    act: async (page) => {
      await click(page, "Finish and seed");
      await click(page, "Yes, seed now");
      await expect(page.getByRole("alert")).toBeVisible();
    },
  },
  "review entry": { url: `${REVIEW}?entry=1` },
  "review entry being edited": {
    url: `${REVIEW}?entry=1`,
    act: (page) => click(page, "Edit"),
  },
  "folded GM-only entry": { url: `${REVIEW}?entry=0` },
  "accepting GM entries unopened": { url: `${REVIEW}?entry=0`, act: (page) => click(page, "Accept unopened") },
};
