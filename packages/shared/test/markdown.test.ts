import { expect, test } from "vitest";
import { asMarkdown, plainText } from "../src/markdown.js";

test("drops a table's divider row, however it is spaced, and nothing else", () => {
  expect(plainText("| A | B |\n| --- | :---: |\n|:---|---:|\n--- | ---\n| 1 | 2 |")).toBe("A B\n1 2");
  expect(plainText("---\n| |")).toBe("---\n");
});

test("takes no time worth naming over a long hostile line", () => {
  const long = 100_000;
  const lines = [
    `${" ".repeat(long)}x`,
    `|${" ".repeat(long)}x`,
    `| ---${" ".repeat(long)}x`,
    `${"| --- ".repeat(long / 6)}x`,
    `|${"-".repeat(long)}x`,
    `>${"\t".repeat(long)}**`,
  ];
  const start = performance.now();
  for (const line of lines) plainText(line);
  expect(performance.now() - start).toBeLessThan(1000);
});

test("writes plain text so that nothing in it is read as a mark", () => {
  const plain = "1986. A year\n* star *\n# 4\n- dash\n> more\n---\n| a | b |\n`x` _y_ a_b &amp; \\*";
  const marked = asMarkdown(plain);
  expect(marked).toContain("1986\\. A year\n\\* star \\*\n\\# 4\n\\- dash\n\\> more\n\\---");
  expect(marked).toContain("a_b");
  expect(plainText(marked)).toBe(plain);
});
