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
