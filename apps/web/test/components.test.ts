// @vitest-environment happy-dom
import type { ReminderView } from "@hireling/shared";
import { mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, test, vi } from "vitest";
import { h, nextTick } from "vue";
import AppScreen from "../src/components/AppScreen.vue";
import AudiencePicker from "../src/table/AudiencePicker.vue";
import BottomNav from "../src/components/BottomNav.vue";
import ChoiceList from "../src/components/ChoiceList.vue";
import ChoiceBlock from "../src/table/ChoiceBlock.vue";
import GmSeal from "../src/components/GmSeal.vue";
import PoolList from "../src/components/PoolList.vue";
import PoolRow from "../src/components/PoolRow.vue";
import ReminderSlip from "../src/components/ReminderSlip.vue";
import { poolShade } from "../src/table/pools.ts";
import { slipFor } from "../src/table/reminders.ts";
import { definition, playerView } from "./table-data.ts";
import RoleIcon from "../src/components/RoleIcon.vue";
import RuledList from "../src/components/RuledList.vue";
import StatusStrip from "../src/components/StatusStrip.vue";

/** The accessible name of these controls: their label, else their text, as their icons are hidden. */
const names = (wrapper: VueWrapper) =>
  wrapper.findAll("button").map((button) => button.attributes("aria-label") ?? button.text());
const disabled = (wrapper: VueWrapper) => wrapper.findAll("button").map((b) => b.element.disabled);

const harm = { label: "Grit", value: 2, max: 6, role: "harm", valueWord: "lost" } as const;
const own = { ...harm, label: "Spark", role: "own", valueWord: "held" } as const;

describe("PoolRow", () => {
  test("names harm steps Heal and Hurt and the boxes as a set-value button", () => {
    expect(names(mount(PoolRow, { props: harm }))).toEqual([
      "Heal Grit by one",
      "Hurt: Grit by one",
      "Set Grit, now 2 of 6",
    ]);
  });

  test("names other steps Spend and Gain", () => {
    const row = mount(PoolRow, { props: own });
    expect(names(row).slice(0, 2)).toEqual(["Spend Spark: one less", "Gain Spark: one more"]);
    expect(row.findAll(".step-btn").map((step) => step.text())).toEqual(["Spend", "Gain"]);
  });

  test("keeps the boxes out of the tab order, since the steps cover the keyboard", () => {
    expect(mount(PoolRow, { props: harm }).get(".track").attributes("tabindex")).toBe("-1");
  });

  test("draws no boxes where there would be too many to read", () => {
    expect(mount(PoolRow, { props: { ...harm, max: 30 } }).findAll(".box")).toHaveLength(30);
    const big = mount(PoolRow, { props: { ...harm, max: 38 } });
    expect(big.find(".boxes").exists()).toBe(false);
    expect(big.text()).toContain("2/38");
  });

  test("emits the step and the tapped box", async () => {
    const row = mount(PoolRow, { props: harm });
    const [heal, hurt, track] = row.findAll("button");
    await heal?.trigger("click");
    await hurt?.trigger("click");
    await row.findAll(".box")[3]?.trigger("click");
    await track?.trigger("click");
    expect(row.emitted("step")).toEqual([[-1], [1]]);
    expect(row.emitted("set")).toEqual([[4], [undefined]]);
  });

  test("disables the step at each bound", () => {
    expect(disabled(mount(PoolRow, { props: { ...harm, value: 0 } }))).toEqual([true, false, false]);
    expect(disabled(mount(PoolRow, { props: { ...harm, value: 6 } }))).toEqual([false, true, false]);
    expect(disabled(mount(PoolRow, { props: { ...harm, value: 1, min: 1 } }))).toEqual([true, false, false]);
  });

  test("has no boxes and no upper bound without a maximum", () => {
    const row = mount(PoolRow, { props: { ...own, max: undefined, value: 99 } });
    expect(disabled(row)).toEqual([false, false]);
    expect(row.find(".boxes").exists()).toBe(false);
  });

  test("disables every control and emits nothing when locked", async () => {
    const row = mount(PoolRow, { props: { ...harm, locked: true } });
    expect(disabled(row)).toEqual([true, true, true]);
    for (const button of row.findAll("button")) await button.trigger("click");
    expect(row.emitted("step")).toBeUndefined();
    expect(row.emitted("set")).toBeUndefined();
  });

  test("names the threshold as a limit and marks the box before it", () => {
    const row = mount(PoolRow, { props: { ...harm, thresholds: [{ above: 4, label: "Spent" }] } });
    expect(row.text()).toContain("lost, limit 4: spent");
    expect(row.findAll(".box").map((box) => box.classes("limit"))).toEqual([false, false, false, true, false, false]);
  });

  test("marks a changed row and links the name", () => {
    const row = mount(PoolRow, { props: { ...harm, changed: true, href: "/rule" } });
    expect(row.classes()).toContain("changed");
    expect(row.get("a").attributes("href")).toBe("/rule");
  });
});

test("PoolList adds the pool id to the events", async () => {
  const list = mount(PoolList, { props: { pools: [{ ...harm, id: "grit" }] } });
  await list.findAll("button")[1]?.trigger("click");
  await list.findAll(".box")[0]?.trigger("click");
  expect(list.emitted("step")).toEqual([["grit", 1]]);
  expect(list.emitted("set")).toEqual([["grit", 1]]);
});

describe("the shades of a kind", () => {
  const pools = [
    { id: "grit", role: "harm" },
    { id: "spark", role: "own" },
    { id: "daze", role: "harm" },
    { id: "third", role: "harm" },
  ];

  test("go by the order of the pools of that kind, and a third starts over", () => {
    expect(pools.map(({ id }) => poolShade(pools, id))).toEqual([1, 1, 2, 1]);
  });

  test("are marked on the pool's row", () => {
    expect(mount(PoolRow, { props: harm }).classes()).not.toContain("shade-2");
    expect(mount(PoolRow, { props: { ...harm, shade: 2 } }).classes()).toContain("shade-2");
  });
});

describe("ReminderSlip", () => {
  afterEach(() => vi.useRealTimers());
  const props = { title: "Ward", text: "Add one.", answers: [{ id: "yes", label: "In range" }] };

  test("is named by its title and emits the answer and Later", async () => {
    const slip = mount(ReminderSlip, { props, attachTo: document.body });
    const heading = slip.get("h2").attributes("id");
    expect(slip.get("section").attributes("aria-labelledby")).toBe(heading);
    for (const button of slip.findAll("button")) await button.trigger("click");
    expect(slip.emitted("later")).toHaveLength(1);
    expect(slip.emitted("answer")).toEqual([["yes"]]);
    slip.unmount();
  });

  test("ignores taps right after a new reminder appears", async () => {
    vi.useFakeTimers({ toFake: ["performance"] });
    const slip = mount(ReminderSlip, { props });
    const tap = () => slip.get(".btn").trigger("click", { detail: 1 });
    await tap();
    vi.advanceTimersByTime(400);
    await tap();
    await slip.setProps({ title: "Vow" });
    await tap();
    expect(slip.emitted("answer")).toHaveLength(1);
  });
});

test("StatusStrip keeps its live region while empty and emits actions", async () => {
  const strip = mount(StatusStrip);
  expect(strip.get("[role=status]").text()).toBe("");
  await strip.setProps({ message: "Not sent.", actions: [{ id: "retry", label: "Retry" }] });
  await strip.get("button").trigger("click");
  expect(strip.emitted("action")).toEqual([["retry"]]);
});

test("ChoiceList emits the choice and not a disabled one", async () => {
  const list = mount(ChoiceList, {
    props: { choices: [{ id: "a", label: "Climb", hint: "Might" }, { id: "b", label: "Swim", disabled: true }] },
  });
  for (const button of list.findAll("button")) await button.trigger("click");
  expect(list.emitted("choose")).toEqual([["a"]]);
  expect(list.get("button").text()).toContain("Might");
});

test("RuledList links rows, and strikes a switched-off row without a link", async () => {
  const list = mount(RuledList, {
    props: { items: [{ id: "a", label: "Spent", href: "#a" }, { id: "b", label: "Winded", href: "#b", off: true }] },
  });
  expect(list.findAll("a")).toHaveLength(1);
  expect(list.get("s").text()).toBe("Winded");
  expect(list.text()).toContain("Turned off by the group");
  for (const row of list.findAll(".ruled-row")) await row.trigger("click");
  expect(list.emitted("select")?.map(([id]) => id)).toEqual(["a"]);
});

test("BottomNav names itself, marks the current tab and emits the selection", async () => {
  const items = [
    { id: "a", label: "Sheet", href: "#a", icon: "sheet" },
    { id: "b", label: "Party", href: "#b", icon: "people" },
  ] as const;
  const nav = mount(BottomNav, { props: { items: [...items], current: "a" } });
  expect(nav.get("nav").attributes("aria-label")).toBe("Sections");
  expect(nav.findAll("a").map((a) => a.attributes("aria-current"))).toEqual(["page", undefined]);
  await nav.findAll("a")[1]?.trigger("click");
  expect(nav.emitted("select")?.[0]?.[0]).toBe("b");
});

test("icons are hidden from screen readers unless labelled, and the seal says GM only", () => {
  expect(mount(RoleIcon, { props: { role: "gm" } }).attributes("aria-hidden")).toBe("true");
  const labelled = mount(RoleIcon, { props: { role: "harm", mark: "cross", label: "Harm" } });
  expect(labelled.attributes()).toMatchObject({ role: "img", "aria-label": "Harm" });
  expect(mount(GmSeal).text()).toBe("GM only");
});

test("AppScreen covers the dock with the panel and links to it", async () => {
  const dock = () => h("div", { class: "docked" });
  const screen = mount(AppScreen, { props: { title: "Sheet" }, slots: { dock } });
  expect(screen.find(".over").exists()).toBe(false);
  expect(screen.find(".skip").exists()).toBe(false);

  const covered = mount(AppScreen, {
    props: { title: "Sheet", announcement: "Reminder" },
    slots: { dock, overlay: () => h("p", "Note") },
  });
  expect(covered.find(".dockwrap.covered .docked").exists()).toBe(true);
  expect(covered.get(".skip").attributes("href")).toBe(`#${covered.get(".over").attributes("id")}`);
  expect(covered.get("[role=status]").text()).toBe("Reminder");
});

describe("the phone's colours", () => {
  test("follow the chosen theme into the browser bar", async () => {
    document.head.innerHTML =
      '<meta name="theme-color" content=""><style>:root{--paper:#101010}:root[data-theme="light"]{--paper:#f0f0f0}</style>';
    const { device, startDevice } = await import("../src/table/device.ts");
    startDevice();
    const colour = () => document.querySelector('meta[name="theme-color"]')?.getAttribute("content");
    expect(colour()).toBe("#101010");
    device.theme = "light";
    await nextTick();
    expect(colour()).toBe("#f0f0f0");
  });
});

describe("audience picker", () => {
  test("choosing people shares with nobody until one is ticked", async () => {
    const picker = mount(AudiencePicker, {
      props: { modelValue: "party", legend: "Who reads it", people: [{ seat: "s1", name: "Osk" }] },
    });
    await picker.findAll("input[type=radio]")[2]?.setValue();
    expect(picker.emitted("update:modelValue")).toEqual([["owner"]]);
    await picker.setProps({ modelValue: "owner" });
    expect(picker.find("input[type=checkbox]").exists()).toBe(true);
  });
});

describe("slipFor", () => {
  const view = playerView();
  const reminder = (text: string) =>
    ({ id: "r", ability: "Bless", text, range: { distance: 10, unit: "m" }, type: "cta" }) as unknown as ReminderView;

  test("asks about the range once when the text names the distance", () => {
    expect(slipFor(reminder("Add 1d4 within 10 m."), view, definition, true).text).toBe("Add 1d4 within 10 m. In range?");
    expect(slipFor(reminder("Add 1d4."), view, definition, true).text).toBe("Add 1d4. Within 10 m?");
  });
});

describe("a block of options", () => {
  const choices = [
    { text: "One", kept: true },
    { text: "Two", kept: false },
  ];

  test("keeping one more sends every option with the new mark", async () => {
    const block = mount(ChoiceBlock, { props: { heading: "Aims", choices, choose: 1 } });
    await block.findAll("input")[1]?.setValue(true);
    expect(block.emitted("change")).toEqual([[[{ text: "One", kept: true }, { text: "Two", kept: true }]]]);
  });

  test("the last option that is kept cannot be let go while one is required", () => {
    const block = mount(ChoiceBlock, { props: { heading: "Aims", choices, choose: 1 } });
    const boxes = block.findAll("input");
    expect(boxes[0]?.attributes("disabled")).toBeDefined();
    expect(boxes[1]?.attributes("disabled")).toBeUndefined();
  });

  test("a greyed last pick says why", () => {
    const block = mount(ChoiceBlock, { props: { heading: "Aims", choices, choose: 1 } });
    expect(block.text()).toContain("Pick another before removing this one.");
    const free = mount(ChoiceBlock, { props: { heading: "Aims", choices, choose: 0 } });
    expect(free.text()).not.toContain("Pick another");
  });

  test("it says when too few are kept", () => {
    const block = mount(ChoiceBlock, {
      props: { heading: "Aims", choices: choices.map((choice) => ({ ...choice, kept: false })), choose: 1 },
    });
    expect(block.text()).toContain("Choose at least 1.");
  });

  test("with room for one, choosing another lets go of the first", async () => {
    const block = mount(ChoiceBlock, { props: { heading: "Aims", choices, choose: 1, most: 1, note: "Choose one." } });
    expect(block.text()).toContain("Choose one.");
    await block.findAll("input[type=radio]")[1]?.setValue(true);
    expect(block.emitted("change")).toEqual([[[{ text: "One", kept: false }, { text: "Two", kept: true }]]]);
  });
});

describe("who can read", () => {
  const people = [
    { seat: "g", name: "GM", gm: true as const },
    { seat: "o", name: "Osk" },
  ];
  const picker = (modelValue: "owner" | string[] = "owner", readers = people) =>
    mount(AudiencePicker, { props: { modelValue, people: readers, legend: "Who?" } });
  const option = (block: ReturnType<typeof picker>, name: string) =>
    block.findAll(".segmented label").find((label) => label.text() === name);

  test("the GM is picked directly, beside the others", async () => {
    const block = picker();
    await option(block, "GM")?.get("input").trigger("change");
    expect(block.emitted("update:modelValue")).toEqual([[["g"]]]);
    await block.setProps({ modelValue: ["g"] });
    expect(option(block, "GM")?.get<HTMLInputElement>("input").element.checked).toBe(true);
    expect(block.find(".checks").exists()).toBe(false);
  });

  test("ticking the GM alone in the list keeps the list open", async () => {
    const block = picker();
    await option(block, "Choose")?.get("input").trigger("change");
    await block.findAll(".checks input")[0]?.setValue(true);
    await block.setProps({ modelValue: ["g"] });
    expect(block.find(".checks").exists()).toBe(true);
  });

  test("offers no list where the GM is the only other reader, and no GM without one", () => {
    expect(option(picker("owner", people.slice(0, 1)), "Choose")).toBeUndefined();
    expect(option(picker("owner", people.slice(1)), "GM")).toBeUndefined();
  });
});
