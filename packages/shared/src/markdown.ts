const DASHES = /^:?-{3,}:?$/;

/** A table's divider row, which holds no words. Taken apart by cell: one pattern over the line can stall. */
function isDivider(line: string): boolean {
  const cells = line.trim().split("|");
  if (cells.length < 2) return false;
  if (cells[0] === "") cells.shift();
  if (cells.at(-1) === "") cells.pop();
  return cells.length > 0 && cells.every((cell) => DASHES.test(cell.trim()));
}

/** The words of a Markdown text without its marks, line by line: for search, summaries and comparisons. */
export function plainText(markdown: string): string {
  return markdown
    .split("\n")
    .filter((line) => !isDivider(line))
    .map((line) => {
      const row = line.trimStart().startsWith("|") ? line.replace(/(?<!\\)\|/g, " ") : line;
      return row
        .replace(/^\s*(?:#{1,6}\s+|>\s?|[-+*]\s+)/, "")
        .replace(/(?<!\\)(?:\*\*|__|~~|\*|`)/g, "")
        .replace(/\\([!-/:-@[-`{-~])/g, "$1")
        .replace(/[ \t]+/g, " ")
        .trim();
    })
    .join("\n");
}
