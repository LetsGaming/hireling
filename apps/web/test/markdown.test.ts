// @vitest-environment happy-dom
import { plainText } from "@hireling/shared";
import { describe, expect, it } from "vitest";
import type { ReviewEntry } from "../src/admin/entries";
import { prose, search } from "../src/admin/links";
import { renderRule } from "../src/table/markdown";
import { lead } from "../src/table/rules";

const drawn = (text: string) => {
  const page = document.createElement("div");
  page.innerHTML = renderRule(text);
  return page;
};

describe("links, cards and captions in a rule text", () => {
  const linking = {
    mentions: [
      { id: "daze", title: "Daze" },
      { id: "daze-above", title: "Daze above Poise" },
      { id: "test", title: "Test" },
      { id: "cost", title: "Vow (2 marks)" },
      { id: "x", title: "at" },
    ],
    href: (id: string) => `/rules/${id}`,
  };
  const linked = (text: string) => {
    const page = document.createElement("div");
    page.innerHTML = renderRule(text, linking);
    return [...page.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href"), a.dataset["rule"]]);
  };

  it("links the first place a text names another entry, the longest name first, whole words only", () => {
    expect(linked("Dazed at once. A Daze above Poise hurts; Daze again, and a Daze.")).toEqual([
      ["Daze above Poise", "/rules/daze-above", "daze-above"],
      ["Daze", "/rules/daze", "daze"],
    ]);
    expect(linked("Two Dazes and a Vow.")).toEqual([
      ["Daze", "/rules/daze", "daze"],
      ["Vow", "/rules/cost", "cost"],
    ]);
  });

  it("links a name only as it is written, and neither a label nor a heading", () => {
    expect(linked("You test the door.\n\nMake a Test.")).toEqual([["Test", "/rules/test", "test"]]);
    expect(linked("You test the door.")).toEqual([]);
    expect(linked("**Test:** hard\n\n### Daze\n\nA Daze.")).toEqual([["Daze", "/rules/daze", "daze"]]);
  });

  it("takes no address from the text, and draws none without names to link", () => {
    const page = drawn("[Daze](https://example.org) and Daze");
    expect(page.querySelector("a")).toBeNull();
    expect(linked('Daze" onmouseover="x')).toEqual([["Daze", "/rules/daze", "daze"]]);
  });

  it("draws a run of labelled lines as one block, with its links", () => {
    const page = document.createElement("div");
    page.innerHTML = renderRule("Before.\n\n**Tier:** 2\n\n**Skills:** Daze 2\n\n**Gear:** <b>Lamp</b>\n\nAfter.", linking);
    const block = page.querySelector("dl.stat-block");
    expect([...(block?.querySelectorAll("dt") ?? [])].map((dt) => dt.textContent)).toEqual(["Tier", "Skills", "Gear"]);
    expect(block?.querySelector("dd a")?.getAttribute("href")).toBe("/rules/daze");
    expect(block?.querySelector("b")).toBeNull();
    expect(block?.textContent).toContain("<b>Lamp</b>");
    expect(page.querySelectorAll("p")).toHaveLength(2);
    expect(drawn("**Tier:** 2\n\n**Skills:** none").querySelector("dl")).toBeNull();
  });

  it("makes a bold line above a table its caption", () => {
    const page = drawn("**Ranged <weapons>**\n\n| A | B |\n| --- | --- |\n| 1 | 2 |");
    expect(page.querySelector("caption")?.textContent).toBe("Ranged <weapons>");
    expect(page.querySelector(".table-scroll")?.getAttribute("aria-label")).toBe("Ranged <weapons>");
    expect(page.querySelector("p")).toBeNull();
  });
});

describe("rule text", () => {
  it("draws no markup, link or image of its own", () => {
    const text = [
      '<img src="https://example.org/a.png" onerror="alert(1)">',
      "<script>alert(1)</script>",
      "[go](https://example.org) ![art](https://example.org/a.png) <https://example.org>",
      "[go]: https://example.org",
      "[go]",
    ].join("\n\n");
    const page = drawn(text);
    expect(page.querySelector("a, img, script")).toBeNull();
    expect(page.textContent).toContain("[go](https://example.org)");
    expect(page.textContent).toContain("<script>");
  });

  it("keeps the lines of a text without marks, indented ones too", () => {
    const page = drawn("First line.\n    Second line.\n\nThird.");
    expect(page.querySelectorAll("p")).toHaveLength(2);
    expect(page.querySelectorAll("br")).toHaveLength(1);
    expect(page.querySelector("pre")).toBeNull();
  });

  it("draws lists and tables, and ranks a heading under the screen's own", () => {
    const page = drawn("# Sub\n\n- One\n- Two\n\n1.\tRoll\n\n| A | B |\n| --- | --- |\n| 1 | 2 |");
    expect(page.querySelector("h1")).toBeNull();
    expect(page.querySelector("h3")?.textContent).toBe("Sub");
    expect(page.querySelectorAll("ul > li")).toHaveLength(2);
    expect(page.querySelectorAll("ol > li")).toHaveLength(1);
    expect(page.querySelector(".table-scroll[tabindex] td")?.textContent).toBe("1");
  });

  it("reads as its words for search and summaries", () => {
    const text = "**Effect:** a \\*marked\\* word\n\n- One\n\n| A | B\\|C |\n| --- | --- |\n| 1 | 2 |";
    expect(plainText(text).split("\n").filter(Boolean)).toEqual(["Effect: a *marked* word", "One", "A B|C", "1 2"]);
    expect(lead("**Effect:** gain a die.\n\nMore.")).toBe("Effect: gain a die.");
  });
});

it("shows and searches a rule's words in the import review, without their marks", () => {
  const entry = { list: "ruleEntries", id: "vow", body: { title: "Vow", text: "**Effect:** 1986\\. Gain a die." } };
  const entries = [entry as unknown as ReviewEntry];
  expect(prose(entries[0] as ReviewEntry)).toEqual(["Effect: 1986. Gain a die."]);
  expect(search(entries, "effect: 1986.")[0]?.snippet).toBe("Effect: 1986. Gain a die.");
});

it("marks the cells that need room to read", () => {
  const page = drawn(`| Name | Effect |\n| --- | --- |\n| Sling | ${"A sentence of words. ".repeat(2)}|\n| Bola | ${"word ".repeat(30)}|`);
  const cells = [...page.querySelectorAll("td")].map((cell) => cell.className);
  expect(cells).toEqual(["", "wordy", "", "wordy long"]);
});
