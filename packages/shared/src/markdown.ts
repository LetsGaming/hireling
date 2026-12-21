// What is read as emphasis, code, a table's cell or an entity anywhere in a line.
const INLINE = /\\|\*|`|~~|\||(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])|&(?=#?\w+;)/gu;
// What opens a block only at the start of a line.
const OPENER = /^(\s*)(?=#{1,6}(?:\s|$)|>|[-+](?:\s|$)|-{3}|={1,}\s*$|~{3})/;

/** Plain text as Markdown that reads the same, line for line. */
export function asMarkdown(text: string): string {
  return text
    .split("\n")
    .map((line) =>
      line
        .replace(INLINE, (found) => [...found].map((char) => `\\${char}`).join(""))
        .replace(OPENER, "$1\\")
        .replace(/^(\s*\d+)([.)])(?=\s|$)/, "$1\\$2"),
    )
    .join("\n");
}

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
