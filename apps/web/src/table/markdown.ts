import MarkdownIt from "markdown-it";
import type { Named } from "./rules";

type Token = ReturnType<InstanceType<typeof MarkdownIt>["parse"]>[number];

/** The entries a text names, and the address of each. The addresses are the app's own, never the text's. */
export interface Linking {
  mentions: Named[];
  href: (id: string) => string;
}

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

/** A paragraph that is one bold run and nothing else, as a book sets a table's title or a field's label. */
function boldRun(inline: Token | undefined): { label: string; rest: Token[] } | null {
  // The parser leaves empty text between marks.
  const drawn = (inline?.children ?? []).filter((child) => child.type !== "text" || child.content);
  const [open, text, close, ...rest] = drawn;
  if (open?.type !== "strong_open" || text?.type !== "text" || close?.type !== "strong_close") return null;
  return { label: text.content, rest };
}

const isParagraph = (tokens: Token[], at: number): boolean =>
  tokens[at]?.type === "paragraph_open" && tokens[at]?.level === 0 && tokens[at + 2]?.type === "paragraph_close";

// A bold line right above a table is its title.
markdown.core.ruler.push("caption-tables", ({ tokens }) => {
  for (let at = 0; at < tokens.length; at++) {
    const table = tokens[at + 3];
    if (!isParagraph(tokens, at) || table?.type !== "table_open") continue;
    const title = boldRun(tokens[at + 1]);
    if (!title || title.rest.length) continue;
    table.meta = { caption: title.label };
    tokens.splice(at, 3);
  }
});

const LETTER = /[\p{L}\p{N}]/u;
/** As many names as one text is searched for: an entry can link to hundreds. */
const MAX_MENTIONS = 200;
const MIN_NAME = 3;

interface Match {
  at: number;
  end: number;
  id: string;
}

/** Where a name first stands in a text as a word of its own, clear of what is linked already; a plural s may follow. */
function wordAt(text: string, name: string, linked: Match[]): number {
  for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
    const end = at + name.length;
    const after = text[end] === "s" || text[end] === "S" ? end + 1 : end;
    const free = linked.every((other) => end <= other.at || at >= other.end);
    if (free && !LETTER.test(text[at - 1] ?? "") && !LETTER.test(text[after] ?? "")) return at;
  }
  return -1;
}

// The first place a text names another entry becomes a link to it.
markdown.core.ruler.push("link-mentions", (state) => {
  const linking = (state.env as { linking?: Linking } | undefined)?.linking;
  if (!linking?.mentions.length) return;
  const names = linking.mentions
    .map(({ id, title }) => ({ id, name: title.replace(/\s*\([^()]*\)$/, "").trim() }))
    .filter(({ name }) => name.length >= MIN_NAME)
    .sort((a, b) => b.name.length - a.name.length)
    .slice(0, MAX_MENTIONS);
  const taken = new Set<string>();

  // As the entry is named, capitals included: "ability" in a sentence is a word, not the entry Ability.
  let heading = false;
  for (const block of state.tokens) {
    if (block.type === "heading_open") heading = true;
    if (block.type === "heading_close") heading = false;
    if (block.type !== "inline" || !block.children || heading) continue;
    const drawn: Token[] = [];
    let bold = 0;
    for (const child of block.children) {
      if (child.type === "strong_open") bold++;
      if (child.type === "strong_close") bold--;
      const text = child.content;
      // A bold run is a label or a title of the text itself.
      if (child.type !== "text" || bold) {
        drawn.push(child);
        continue;
      }
      // The longest name first, so that a name inside a longer one is linked where it stands alone.
      const found: Match[] = [];
      for (const { id, name } of names) {
        if (taken.has(id)) continue;
        const at = wordAt(text, name, found);
        if (at < 0) continue;
        found.push({ at, end: at + name.length, id });
        taken.add(id);
      }
      found.sort((a, b) => a.at - b.at);
      let from = 0;
      for (const { at, end, id } of found) {
        const before = new state.Token("text", "", 0);
        before.content = child.content.slice(from, at);
        const open = new state.Token("link_open", "a", 1);
        open.attrSet("href", linking.href(id));
        open.attrSet("data-rule", id);
        const name = new state.Token("text", "", 0);
        name.content = child.content.slice(at, end);
        if (before.content) drawn.push(before);
        drawn.push(open, name, new state.Token("link_close", "a", -1));
        from = end;
      }
      const rest = new state.Token("text", "", 0);
      rest.content = child.content.slice(from);
      if (rest.content || !from) drawn.push(rest);
    }
    block.children = drawn;
  }
});

/** As many labelled lines in a row as make a card of their own. */
const MIN_FIELDS = 3;

// A run of "Label: value" lines, as on a character or creature card, is drawn as one ruled block.
markdown.core.ruler.push("stat-blocks", (state) => {
  const { tokens } = state;
  const field = (at: number) => {
    if (!isParagraph(tokens, at)) return null;
    const found = boldRun(tokens[at + 1]);
    return found?.label.endsWith(":") ? found : null;
  };
  for (let at = 0; at < tokens.length; at++) {
    const fields = [];
    for (let next = at, found = field(next); found; next += 3, found = field(next)) fields.push(found);
    if (fields.length < MIN_FIELDS) continue;
    const rows = fields.map(({ label, rest }) => {
      const [first] = rest;
      if (first?.type === "text") first.content = first.content.trimStart();
      const value = markdown.renderer.renderInline(rest, markdown.options, state.env);
      return `<dt>${markdown.utils.escapeHtml(label.slice(0, -1))}</dt><dd>${value}</dd>`;
    });
    const block = new state.Token("html_block", "", 0);
    block.content = `<dl class="stat-block">${rows.join("")}</dl>\n`;
    tokens.splice(at, fields.length * 3, block);
  }
});

markdown.renderer.rules["table_open"] = (tokens, at) => {
  const caption = (tokens[at]?.meta as { caption?: string } | null)?.caption;
  const label = markdown.utils.escapeHtml(caption ?? "Table");
  const head = caption ? `<caption>${markdown.utils.escapeHtml(caption)}</caption>` : "";
  return `<div class="table-scroll" role="group" aria-label="${label}" tabindex="0"><table>${head}`;
};
markdown.renderer.rules["table_close"] = () => "</table></div>";

/** With `linking`, the names of other entries in the text become links to them. */
export const renderRule = (text: string, linking?: Linking): string => markdown.render(text, { linking });
