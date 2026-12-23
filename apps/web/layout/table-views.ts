import { expect, type Page } from "@playwright/test";
import type { TableScenario } from "./table-api.ts";
import { NETWORK } from "./network.ts";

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
/** A laptop has the three parts side by side and no tabs. */
const tab = async (page: Page, name: "Characters" | "Tools") => {
  await page.locator(`#panel-${name.toLowerCase()}`).waitFor({ state: "attached" });
  const tabs = page.getByRole("tab", { name });
  if (await tabs.count()) await tabs.click();
};
const fold = (page: Page, name: string) => page.getByRole("heading", { name }).click();
const reveal = async (page: Page) => {
  await tab(page, "Tools");
  await fold(page, "Reveal facts");
};
/** A phone keeps what acts on an enemy behind its name. */
const enemy = async (page: Page, label: string) => {
  await synced(page);
  const name = page.locator("button.npc-expand").filter({ hasText: label });
  if (await name.count()) await name.click();
};
const editEnemy = async (page: Page, label: string) => {
  await enemy(page, label);
  await click(page, `Edit ${label}`);
};
const card = async (page: Page, name: RegExp) => {
  await tab(page, "Characters");
  const header = page.locator(".gm-open").filter({ hasText: name });
  // A wide screen starts with the cards open.
  if ((await header.getAttribute("aria-expanded")) === "false") await header.click();
};

export const TABLE_VIEWS: Record<string, TableView> = {
  start: { url: "/" },
  join: { url: "/join?code=ABC234", scenario: unjoined },
  "start with several campaigns": { url: "/", scenario: { several: true } },
  "start, removing a campaign": {
    url: "/",
    scenario: { several: true },
    act: (page) => click(page, /^Remove Ferry/),
  },
  "start a campaign": { url: "/campaigns/new", scenario: unjoined },
  "start on a new server": { url: "/", scenario: { seat: "unjoined", fresh: true } },
  "library, a book": { url: "/books/demo", scenario: unjoined },
  "library, found": { url: "/books/demo?q=daze", scenario: unjoined },
  "library, nothing found": { url: "/books/demo?q=grapnel", scenario: unjoined },
  "library, a chapter opened": {
    url: "/books/demo",
    scenario: unjoined,
    act: async (page) => {
      await page.locator(".chapter-list a[href*=chapter]").first().click();
      await expect(page.getByRole("link", { name: /^Start of the chapter/ })).toBeVisible();
    },
  },
  "library, an entry": { url: "/books/demo/daze", scenario: unjoined },
  "library, the warning": { url: "/books/demo/hidden", scenario: unjoined },
  "start after joining without a seat": { url: "/", scenario: choosing },
  "start a campaign, a password too short": {
    url: "/campaigns/new?invite=K7M2Q9XDAB",
    scenario: unjoined,
    act: async (page) => {
      await page.getByLabel("Campaign name").fill("The causeway");
      await page.getByLabel("GM password").fill("short");
      await click(page, "Start the campaign");
      await expect(page.getByRole("alert")).toBeVisible();
    },
  },
  "choose a character": {
    url: "/claim",
    scenario: choosing,
    act: (page) => page.locator(".card:not(.choice-card) input[type=radio]").first().check(),
  },
  "choose a character, one of your own begun": {
    url: "/claim",
    scenario: { seat: "none", draft: true },
    act: async (page) => {
      await page.getByRole("radio", { name: /^Continue adding/ }).check();
    },
  },
  "a pre-made character, before taking it": {
    url: "/claim?step=preview&c=wren",
    scenario: choosing,
    act: async (page) => {
      await expect(page.getByRole("button", { name: /^Play Wren/ })).toBeEnabled();
    },
  },
  "adding a sheet": { url: "/add?step=about", scenario: choosing },
  "adding a sheet, a name already taken": {
    url: "/add?step=about",
    scenario: choosing,
    act: async (page) => {
      await page.getByLabel("Name", { exact: true }).fill("Osk Ferrow");
      await page.getByLabel("Name", { exact: true }).blur();
      await expect(page.getByText(/already called/)).toBeVisible();
    },
  },
  "adding a sheet, no name yet": {
    url: "/add?step=about",
    scenario: choosing,
    act: async (page) => {
      await click(page, /^Next/);
      await expect(page.getByText("Give the character a name.")).toBeVisible();
    },
  },
  "adding a sheet, going on or discarding": { url: "/add", scenario: { seat: "none", draft: true } },
  "adding a sheet, discarding": {
    url: "/add",
    scenario: { seat: "none", draft: true },
    act: (page) => click(page, "Discard and start over"),
  },
  "adding a sheet, numbers": { url: "/add?step=numbers", scenario: { seat: "none", draft: true } },
  "adding a sheet, abilities and items": { url: "/add?step=abilities", scenario: { seat: "none", draft: true } },
  "adding a sheet, pools": { url: "/add?step=pools", scenario: { seat: "none", draft: true } },
  "adding a sheet, background": { url: "/add?step=background", scenario: { seat: "none", draft: true } },
  "adding a sheet, check": { url: "/add?step=check", scenario: { seat: "none", draft: true } },
  "adding a sheet, giving up a character": {
    url: "/add?step=check",
    scenario: { draft: true },
    act: async (page) => {
      await page.getByLabel("Your name").fill("Ana");
      await click(page, "Done");
      await expect(page.getByRole("button", { name: "Add this character here" })).toBeVisible();
    },
  },
  "adding a sheet offline": {
    url: "/add?step=about",
    scenario: { seat: "none", draft: true },
    act: async (page) => {
      // Only once the draft is read, or the read is what fails.
      await expect(page.getByLabel("Calling")).toHaveValue("Lamp Warden");
      await page.route("**/api/table/draft", (route) => route.abort());
      await page.getByLabel("Calling").fill("Ferrier");
      await page.getByLabel("Calling").blur();
      await expect(page.getByText(/^Adding needs a connection/)).toBeVisible();
    },
  },
  "adding a sheet, ready-made values still to come": {
    url: "/add?step=about",
    scenario: { seat: "none", draft: true },
    act: async (page) => {
      // Only once the draft is read, or the read is what fails.
      await expect(page.getByLabel("Calling")).toHaveValue("Lamp Warden");
      await page.route("**/api/table/draft", (route) => route.abort());
      await page.locator("select[name=preset]").selectOption("reed");
      await click(page, /^Next/);
      await expect(page.getByText(/Waiting for the ready-made values/)).toBeVisible();
    },
  },
  "choices of a character just taken": { url: "/choices?first=1", act: synced },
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
  "sheet with the condition panel": { url: "/play", act: (page) => click(page, "Add condition") },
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
      await expect(page.getByText("Offline. No reminders until you are back.", { exact: true })).toBeVisible();
      await click(page, /Hurt.*Vigour/);
      await expect(page.getByText("Offline. 1 change waiting.")).toBeVisible();
    },
  },
  "no seat": { url: "/play", scenario: unjoined },
  party: { url: "/party", act: synced },
  "party with the damage panel": { url: "/party", act: (page) => click(page, "Hurt") },
  "sheet with the condition list": { url: "/play", scenario: { more: 5 }, act: (page) => click(page, /^Soaked through/) },
  "GM inviting players": {
    url: `${NETWORK}/gm`,
    scenario: gm,
    act: async (page) => {
      await tab(page, "Tools");
      await click(page, "Invite players");
    },
  },
  "GM characters": { url: "/gm", scenario: gm, act: (page) => tab(page, "Characters") },
  "GM with a character open": { url: "/gm", scenario: gm, act: (page) => card(page, /^Wren/) },
  "GM tools": { url: "/gm", scenario: gm, act: (page) => tab(page, "Tools") },
  choices: { url: "/choices", act: synced },
  "sheet with a goal to roll": { url: "/play", scenario: { goal: "roll" }, act: synced },
  "sheet with a goal set": { url: "/play", scenario: { goal: "set" }, act: synced },
  "sheet with a goal, changing it": {
    url: "/play",
    scenario: { goal: "set" },
    act: async (page) => {
      await click(page, /^Vow/);
      await click(page, "Change your Vow");
    },
  },
  "sheet with a goal to pick": { url: "/play", scenario: { goal: "pick" }, act: synced },
  "sheet with a goal, no GM": { url: "/play", scenario: { goal: "picked", noGm: true }, act: synced },
  "sheet with the goal open to roll": { url: "/play", scenario: { goal: "roll" }, act: (page) => click(page, /^Vow/) },
  "sheet with the goal open, no GM": { url: "/play", scenario: { goal: "picked", noGm: true }, act: (page) => click(page, /^Vow/) },
  "sheet with a goal to roll, offline": {
    url: "/play",
    scenario: { goal: "roll", offline: true },
    act: async (page) => {
      await click(page, /^Vow/);
      await expect(page.getByText("Changing this needs a connection.")).toBeVisible();
    },
  },
  "sheet with a goal, no GM, offline": {
    url: "/play",
    scenario: { goal: "picked", noGm: true, offline: true },
    act: async (page) => {
      await click(page, /^Vow/);
      await expect(page.getByText("Changing this needs a connection.")).toBeVisible();
    },
  },
  "choices with a goal to confirm": {
    url: "/choices",
    scenario: { goal: "pick" },
    act: async (page) => {
      await page.locator(".goal-pick input").first().check();
      await expect(page.getByRole("button", { name: "Pick it" })).toBeVisible();
    },
  },
  "choices with a goal picked": { url: "/choices", scenario: { goal: "picked" }, act: synced },
  "GM with a character's goal": {
    url: "/gm",
    scenario: { seat: "gm", goal: "picked" },
    act: (page) => card(page, /^Wren/),
  },
  "GM with a hidden goal": {
    url: "/gm",
    scenario: { seat: "gm", goal: "hidden" },
    act: (page) => card(page, /^Wren/),
  },
  "what I share": {
    url: "/share",
    act: async (page) => {
      await page.getByRole("radio", { name: "Choose" }).first().check();
    },
  },
  rules: { url: "/rules", act: synced },
  "rules, GM": { url: "/rules", scenario: gm, act: synced },
  "rules found": {
    url: "/rules?q=daze",
    act: async (page) => {
      await expect(page.getByRole("link", { name: /^Spent/ })).toBeVisible();
    },
  },
  "no rule found, GM": {
    url: "/rules?q=grapnel",
    scenario: gm,
    act: async (page) => {
      await expect(page.getByText(/No rule by the name/)).toBeVisible();
    },
  },
  "rule entry": {
    url: "/rules/daze",
    act: async (page) => {
      await page.getByText("Show the book's text").click();
    },
  },
  "rule entry, GM": {
    url: "/rules/daze",
    scenario: gm,
    act: async (page) => {
      await expect(page.getByRole("button", { name: "Edit this rule" })).toBeVisible();
    },
  },
  "edit a rule": {
    url: "/rules/daze/edit",
    scenario: gm,
    act: async (page) => {
      await expect(page.getByRole("button", { name: "Use the book text again" })).toBeVisible();
    },
  },
  "add a rule": { url: "/rules-add", scenario: gm, act: synced },
  "rules offline": {
    url: "/rules",
    scenario: { offline: true },
    act: async (page) => {
      await expect(page.getByText(/Searching the rules needs a connection/)).toBeVisible();
    },
  },
  "sheet with the menu": {
    url: "/play",
    act: async (page) => {
      await synced(page);
      await click(page, "Menu");
    },
  },
  "sheet, by its old address": { url: "/character", act: synced },
  "sheet, its story": {
    url: "/play",
    act: (page) => page.getByRole("tab", { name: "Story" }).or(page.getByRole("button", { name: "Story", exact: true })).click(),
  },
  "adventure scenes": { url: "/adventure", scenario: gm, act: synced },
  "adventure scene": { url: "/adventure/0", scenario: gm, act: synced },
  "adventure scene just opened": {
    url: "/adventure/0",
    scenario: gm,
    act: async (page) => {
      await synced(page);
      await click(page, "Use this scene");
      await expect(page.getByText(/set up$/)).toBeVisible();
    },
  },
  "GM table with a passage and a fact to reveal": {
    url: "/gm",
    scenario: { seat: "gm", running: true },
    act: async (page) => {
      await reveal(page);
      await page.locator("details.passage > summary").first().click();
    },
  },
  "GM changing a fact": {
    url: "/gm",
    scenario: { seat: "gm", running: true },
    act: async (page) => {
      await reveal(page);
      await click(page, "Change this fact");
    },
  },
  "GM giving a tracker": {
    url: "/gm",
    scenario: { seat: "gm", running: true },
    act: async (page) => {
      await editEnemy(page, "Reed stalker 1");
      await page.getByRole("textbox", { name: /Statblock or saved enemy/ }).fill("toll");
      await expect(page.getByRole("button", { name: /^Toll hound/ })).toBeVisible();
    },
  },
  "GM party": { url: "/party", scenario: gm, act: synced },
  "leave, GM": { url: "/leave", scenario: gm, act: synced },
  "give up the character": { url: "/leave/free", act: synced },
  journal: {
    url: "/journal",
    act: async (page) => {
      await page.getByText("Share or delete").first().click();
    },
  },
  settings: { url: "/settings", act: synced },
  leave: { url: "/leave", act: synced },
  "GM table": { url: "/gm", scenario: gm, act: synced },
  "GM reading scene notes": {
    url: "/gm",
    scenario: gm,
    act: async (page) => {
      await page.getByRole("button", { name: "Scene", exact: true }).click();
      await click(page, "Your notes");
    },
  },
  "GM scene menu": { url: "/gm", scenario: gm, act: (page) => page.getByRole("button", { name: "Scene", exact: true }).click() },
  help: { url: "/help", act: synced },
  "GM help": { url: "/help", scenario: gm, act: synced },
  "GM settings": { url: "/settings", scenario: gm, act: synced },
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
      await expect(page.getByText("Offline. No reminders until you are back.", { exact: true })).toBeVisible();
    },
  },
  "sheet with an open test": { url: "/play", scenario: { openTest: true }, act: synced },
  "sheet asking about an open test": {
    url: "/play",
    scenario: { openTest: true },
    act: (page) => click(page, /^Open test/),
  },
  "journal writing a note to chosen readers": {
    url: "/journal",
    act: async (page) => {
      await synced(page);
      await page.getByRole("textbox", { name: "Add a note" }).focus();
      await page.getByRole("radio", { name: "Choose" }).first().check();
    },
  },
  "sheet with the declare panel": { url: "/play", act: (page) => click(page, "Declare a test") },
  "sheet choosing a skill": {
    url: "/play",
    act: async (page) => {
      await click(page, "Declare a test");
      await click(page, /^Skill Test/);
    },
  },
  "card step": { url: "/edit?step=card", act: synced },
  "attributes step": { url: "/edit?step=attributes", act: synced },
  "skills step": { url: "/edit?step=skills", act: synced },
  "abilities step": { url: "/edit?step=abilities", act: synced },
  "items step": { url: "/edit?step=items", act: synced },
  "pools step": { url: "/edit?step=pools", act: synced },
  "card step offline": {
    url: "/edit?step=card",
    scenario: { offline: true },
    act: async (page) => {
      await expect(page.getByText("Changing the sheet needs a connection.")).toBeVisible();
    },
  },
  "change the sheet, writing a rule": {
    url: "/edit?step=abilities",
    act: async (page) => {
      await click(page, /^Add a rule/);
      await page.locator("select[name=scope]").selectOption("ally-aura");
      await page.locator("input[name=offer]").check();
      await page.locator("select[name=cost-pool]").selectOption("spark");
      await page.locator("select[name=only]").selectOption("pool:spark");
    },
  },
  "GM changing a sheet": { url: "/edit?character=wren", scenario: gm, act: synced },
  "choose a character, introduction open": {
    url: "/claim",
    scenario: choosing,
    act: (page) => click(page, /^Show more/),
  },
  "GM declaring a test": {
    url: "/gm",
    scenario: gm,
    act: async (page) => {
      await click(page, "Declare a test");
      // With enlarged text the ways to pick who is tested are one list.
      const list = page.getByRole("combobox", { name: "Who is testing?" });
      if (await list.count()) await list.selectOption("chosen");
      else await page.getByRole("radio", { name: "Chosen players" }).check();
    },
  },
  "session options": { url: "/session", act: synced },
  "session options, GM": { url: "/session", scenario: gm, act: synced },
  "sheet, session paused": { url: "/play", scenario: { status: "paused" }, act: synced },
  "sheet looked at while paused": {
    url: "/play",
    scenario: { status: "paused" },
    act: (page) => click(page, /^Open the sheet/),
  },
  "GM table, session paused": { url: "/gm", scenario: { seat: "gm", status: "paused" }, act: synced },
  "session ended": { url: "/gm", scenario: { seat: "gm", status: "ended" }, act: synced },
  "session ended, offline": {
    url: "/session",
    scenario: { seat: "gm", status: "ended", offline: true },
    act: async (page) => {
      await expect(page.getByText("Needs a connection").first()).toBeVisible();
    },
  },
  "end a session": { url: "/session/end", scenario: gm, act: synced },
  "start a session": { url: "/session/start", scenario: { seat: "gm", status: "ended" }, act: synced },
  "past session": {
    url: "/journal/3",
    act: async (page) => {
      await expect(page.getByText("Session 3 started")).toBeVisible();
    },
  },
  "I run this game": { url: "/claim?step=gm", scenario: { seat: "none", gmTaken: true } },
  "I run this game, password given": { url: "/claim?step=gm", scenario: { seat: "none", manages: true } },
  scenes: { url: "/scenes", scenario: gm, act: synced },
  "scenes, removing one": {
    url: "/scenes",
    scenario: gm,
    act: async (page) => {
      await click(page, /^Edit Ferry/);
      await click(page, "Remove scene");
    },
  },
  "new scene": { url: "/scenes/new", scenario: gm, act: synced },
  "add enemies": { url: "/enemies/add", scenario: gm, act: synced },
  "GM taking a fact back": {
    url: "/gm",
    scenario: gm,
    act: async (page) => {
      await reveal(page);
      await click(page, "Take back this fact");
    },
  },
  "removing a section": {
    url: "/edit?step=card",
    act: async (page) => {
      await synced(page);
      await click(page, /^Remove section/);
    },
  },
  "GM with an enemy open": { url: "/gm", scenario: gm, act: (page) => enemy(page, "Wight 2") },
  "GM editing an enemy": { url: "/gm", scenario: gm, act: (page) => editEnemy(page, "Wight 2") },
  "add enemies, offered a saved one": {
    url: "/enemies/add",
    scenario: gm,
    act: async (page) => {
      await page.getByLabel("Name", { exact: true }).fill("Toll");
      await expect(page.getByRole("button", { name: /From the book/ })).toBeVisible();
    },
  },
  "add enemies, filled from a saved one": {
    url: "/enemies/add",
    scenario: gm,
    act: async (page) => {
      await page.getByLabel("Name", { exact: true }).fill("Toll");
      await click(page, /^Toll keeper of/);
      await expect(page.getByText(/^Filled in from/)).toBeVisible();
    },
  },
  "GM having saved an enemy": {
    url: "/gm",
    scenario: gm,
    act: async (page) => {
      await editEnemy(page, "Wight 2");
      await click(page, "Save to use again");
      await expect(page.getByText(/saved to use again/)).toBeVisible();
    },
  },
  saved: { url: "/saved", act: synced },
  "saved, GM removing one": {
    url: "/saved",
    scenario: gm,
    act: (page) => click(page, /^Delete Toll keeper/),
  },
  "saved, from a note": { url: "/saved?from=n2", act: synced },
  "party without a GM": { url: "/party", scenario: { noGm: true }, act: synced },
  "GM editing a zone": { url: "/gm", scenario: gm, act: (page) => click(page, /^Edit zone The long/) },
  "sheet saying where you are": {
    url: "/play",
    act: async (page) => {
      await click(page, /^Place/);
      await expect(page.getByRole("group", { name: "Where are you?" })).toBeVisible();
    },
  },
  "GM adding a condition": {
    url: "/gm",
    scenario: gm,
    act: async (page) => {
      await card(page, /^Osk/);
      await click(page, /^Add condition to Osk/);
    },
  },
};
