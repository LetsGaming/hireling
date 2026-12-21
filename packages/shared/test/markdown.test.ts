import { expect, test } from "vitest";
import { plainText } from "../src/markdown.js";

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
