import { expect, type Page } from "@playwright/test";
import type { TableScenario } from "./table-api.ts";

export interface TableView {
  url: string;
  scenario?: TableScenario;
  act?: (page: Page) => Promise<void>;
}

const click = (page: Page, name: string | RegExp) => page.getByRole("button", { name }).first().click();
const unjoined = { seat: "unjoined" } as const;
const choosing = { seat: "none" } as const;
const gm = { seat: "gm" } as const;
const synced = (page: Page) => expect(page.getByText("Synced", { exact: true })).toBeVisible();

export const TABLE_VIEWS: Record<string, TableView> = {
  start: { url: "/" },
  join: { url: "/join?code=ABC234", scenario: unjoined },
  "start a campaign": { url: "/campaigns/new", scenario: unjoined },
  "choose a character": {
    url: "/claim",
    scenario: choosing,
    act: (page) => page.locator("input[type=radio]").first().check(),
  },
  "new character": { url: "/claim?step=new", scenario: choosing },
  "take over": { url: "/claim?step=takeover&c=bryn", scenario: choosing },
  "wrong PIN": {
    url: "/claim?step=pin&c=osk",
    scenario: choosing,
    act: async (page) => {
      await page.getByLabel("Your name").fill("Ana");
      await page.getByLabel("PIN", { exact: true }).fill("000000");
      await click(page, "Take this character");
      await expect(page.getByRole("alert")).toBeVisible();
    },
  },
  sheet: { url: "/play", act: synced },
  "sheet after a change": {
    url: "/play",
    act: async (page) => {
      await click(page, /Hurt.*Vigour/);
      await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
    },
  },
  "sheet with the condition panel": { url: "/play", act: (page) => click(page, "Add a condition") },
  "sheet with what you know": { url: "/play", act: (page) => click(page, /What you know/) },
  "sheet with a failed send": {
    url: "/play",
    scenario: { refuse: true },
    act: async (page) => {
      await click(page, /Hurt.*Vigour/);
      await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
    },
  },
  "sheet offline": {
    url: "/play",
    scenario: { offline: true },
    act: async (page) => {
      await expect(page.getByText("Offline.", { exact: true })).toBeVisible();
      await click(page, /Hurt.*Vigour/);
      await expect(page.getByText("Offline. 1 change waiting.")).toBeVisible();
    },
  },
  "no seat": { url: "/play", scenario: unjoined },
  party: { url: "/party", act: synced },
  "party with the damage panel": { url: "/party", act: (page) => click(page, "Log damage") },
  "sheet with the condition list": { url: "/play", scenario: { more: 5 }, act: (page) => click(page, /more conditions/) },
  "GM table with the QR code": {
    url: "/gm",
    scenario: gm,
    act: async (page) => {
      await page.getByText("Join by QR code").click();
    },
  },
  "what I share": {
    url: "/share",
    act: async (page) => {
      await page.getByRole("radio", { name: "Choose" }).first().check();
    },
  },
  journal: {
    url: "/journal",
    act: async (page) => {
      await page.getByText("Change or remove").first().click();
    },
  },
  settings: { url: "/settings", act: synced },
  leave: { url: "/leave", act: synced },
  "GM table": { url: "/gm", scenario: gm, act: synced },
  "GM with damage selected": {
    url: "/gm",
    scenario: gm,
    act: async (page) => {
      await page.getByRole("checkbox", { name: "Wight 2" }).check();
      await page.getByRole("checkbox", { name: "Toll keeper" }).check();
    },
  },
  "GM offline": { url: "/gm", scenario: { seat: "gm", offline: true } },
  "sheet offline with conditions": {
    url: "/play",
    scenario: { offline: true },
    act: async (page) => {
      await expect(page.getByText("Offline.", { exact: true })).toBeVisible();
    },
  },
  "sheet with the declare panel": { url: "/play", act: (page) => click(page, "Declare test") },
  "sheet choosing a skill": {
    url: "/play",
    act: async (page) => {
      await click(page, "Declare test");
      await click(page, /^Skill Test/);
    },
  },
  "change the sheet": { url: "/edit", act: synced },
  "change the sheet, writing a rule": {
    url: "/edit",
    act: async (page) => {
      await click(page, /^Add a rule/);
      await page.locator("select[name=scope]").selectOption("ally-aura");
      await page.locator("input[name=offer]").check();
      await page.locator("select[name=cost-pool]").selectOption("spark");
      await page.locator("select[name=only]").selectOption("pool:spark");
    },
  },
  "GM changing a sheet": { url: "/edit?character=wren", scenario: gm, act: synced },
  "GM declaring a test": {
    url: "/gm",
    scenario: gm,
    act: async (page) => {
      await click(page, "Declare test");
      await page.getByRole("radio", { name: "Chosen players" }).check();
    },
  },
  "GM adding a condition": { url: "/gm", scenario: gm, act: (page) => click(page, /a condition to Osk/) },
};
