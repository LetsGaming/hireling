// A table's divider row, which holds no words.
const DIVIDER = /^\s*\|?(\s*:?-{3,}:?\s*\|)+(\s*:?-{3,}:?)?\s*$/;

/** The words of a Markdown text without its marks, line by line: for search, summaries and comparisons. */
export function plainText(markdown: string): string {
  return markdown
    .split("\n")
    .filter((line) => !DIVIDER.test(line))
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
