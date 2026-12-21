import MarkdownIt from "markdown-it";

// A rule's text comes from a book or a person: it draws no markup of its own and reaches no address.
const markdown = new MarkdownIt({ html: false, breaks: true }).disable([
  "link",
  "image",
  "autolink",
  "reference",
  // Indented lines of an older import are not code.
  "code",
]);

// The screen has the entry's name as its heading, and sections below; a heading in the text ranks under both.
markdown.core.ruler.push("rank-headings", ({ tokens }) => {
  for (const token of tokens) if (token.type.startsWith("heading_")) token.tag = "h3";
});
// A column squeezed to a word a line runs for screens. CSS cannot tell a sentence from a figure, so its cells are marked.
const WORDY = 20;
const LONG = 120;
markdown.core.ruler.push("size-cells", ({ tokens }) => {
  tokens.forEach((token, at) => {
    if (token.type !== "td_open" && token.type !== "th_open") return;
    const length = tokens[at + 1]?.content.length ?? 0;
    if (length > WORDY) token.attrSet("class", length > LONG ? "wordy long" : "wordy");
  });
});
markdown.renderer.rules["table_open"] = () => '<div class="table-scroll" role="group" aria-label="Table" tabindex="0"><table>';
markdown.renderer.rules["table_close"] = () => "</table></div>";

export const renderRule = (text: string): string => markdown.render(text);
