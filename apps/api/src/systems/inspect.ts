/**
 * Limits for a definition that arrives as a file. They are checked before the schema, whose validator
 * recurses into the value and would report millions of errors for a large enough one.
 */
export const MAX_DEFINITION_BYTES = 10 * 1024 * 1024;

const MAX_DEPTH = 32;
const MAX_VALUES = 500_000;
const MAX_LIST = 1000;
const MAX_LONG_LIST = 20_000;
/** The lists a whole book fills. Every other list is short. */
const LONG_LISTS = new Set(["ruleEntries", "entities", "items", "abilities", "keywords"]);
const MAX_TEXT = 100_000;
const MAX_NAME = 500;
const NAMES = new Set(["name", "label", "title", "short", "valueWord", "unit"]);
const MAX_ID = 80;
/** Ids are used as object keys, where these already mean something. */
const RESERVED = new Set(["constructor", "prototype"]);
// Neither a NUL nor half a surrogate pair can be stored.
// eslint-disable-next-line no-control-regex
const UNWANTED = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|\p{Surrogate}/u;

/** The first limit the value breaks, in words, or null. Never quotes the value itself. */
export function limitProblem(input: unknown): string | null {
  const stack: { value: unknown; key: string; depth: number }[] = [{ value: input, key: "", depth: 0 }];
  let seen = 0;
  for (let next = stack.pop(); next; next = stack.pop()) {
    const { value, key, depth } = next;
    if (++seen > MAX_VALUES) return "it has too many values";
    if (typeof value === "string") {
      const problem = textProblem(value, key);
      if (problem) return problem;
    } else if (typeof value === "object" && value !== null) {
      if (depth >= MAX_DEPTH) return "it is nested too deeply";
      if (Array.isArray(value)) {
        const most = LONG_LISTS.has(key) ? MAX_LONG_LIST : MAX_LIST;
        if (value.length > most) return `a list has more than ${most} entries`;
        for (const item of value) stack.push({ value: item, key, depth: depth + 1 });
      } else {
        for (const [name, item] of Object.entries(value)) {
          if (name.length > MAX_NAME || UNWANTED.test(name)) return "a field name is too long or not text";
          stack.push({ value: item, key: name, depth: depth + 1 });
        }
      }
    }
  }
  return null;
}

function textProblem(value: string, key: string): string | null {
  if (UNWANTED.test(value)) return "a text holds control characters";
  if (key === "id" && value.length > MAX_ID) return `an id is longer than ${MAX_ID} characters`;
  if (key === "id" && RESERVED.has(value)) return `"${value}" cannot be an id`;
  const most = NAMES.has(key) ? MAX_NAME : MAX_TEXT;
  return value.length > most ? `a ${NAMES.has(key) ? "name" : "text"} is longer than ${most} characters` : null;
}
