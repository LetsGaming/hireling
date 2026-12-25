#!/usr/bin/env node
// Drafts a rule for every ability of the stand-in core book and writes docs/rule-coverage.md.
// With --check it writes nothing and fails when the file on disk differs.
// Needs the importer's Python environment and a build of packages/shared.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkDefinition, compileRule, draftRules, MISSING_FEATURES, validateDefinition } from "../packages/shared/dist/index.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const target = join(root, "docs", "rule-coverage.md");
const python = [".venv/Scripts/python.exe", ".venv/bin/python"]
  .map((path) => join(root, "services", "importer", path))
  .find(existsSync);
if (!python) throw new Error("services/importer/.venv is missing: see docs/setup.md");

const READ = [
  "import json, sys",
  "from hireling_importer.draft import build_draft",
  "from hireling_importer.profile import load_profile",
  "draft = build_draft(sys.argv[1], load_profile('standin'))",
  "json.dump(draft.definition, open(sys.argv[2], 'w', encoding='utf-8'))",
  "import yaml, pathlib",
  "content = pathlib.Path(sys.argv[3])",
  "load = lambda name: yaml.safe_load((content / (name + '.yaml')).read_text(encoding='utf-8'))",
  "names = [e['name'] for f in ('talents', 'rites') for g in load(f)['groups'] for e in g['entries']]",
  "names += [c['ability']['name'] for c in load('callings')['callings']]",
  "json.dump(names, open(sys.argv[4], 'w', encoding='utf-8'))",
].join("\n");

const folder = mkdtempSync(join(tmpdir(), "rule-coverage-"));
let definition;
let written;
try {
  const out = join(folder, "definition.json");
  const names = join(folder, "names.json");
  const book = join(root, "fixtures", "standin");
  execFileSync(python, ["-c", READ, join(book, "core-book.pdf"), out, join(book, "content"), names], { stdio: ["ignore", "ignore", "inherit"] });
  definition = JSON.parse(readFileSync(out, "utf8"));
  // The names of the abilities somebody wrote. The rest of each chapter is generated filler.
  written = new Set(JSON.parse(readFileSync(names, "utf8")).map((name) => name.toLowerCase()));
} finally {
  rmSync(folder, { recursive: true, force: true });
}
if (!validateDefinition(definition).ok) throw new Error("the importer's draft of the stand-in book is not a sound definition");

const rows = definition.abilities.map((ability) => {
  const { rules, missing } = draftRules(ability, definition);
  const compiled = rules.map((text) => ({ text, result: compileRule(text, definition) }));
  return { ability, missing, compiled, triggers: compiled.flatMap(({ result }) => (result.ok ? [result.value] : [])) };
});

// The drafts are judged together, as they would stand in one definition.
const drafted = { ...definition, abilities: rows.map(({ ability, triggers }) => ({ ...ability, triggers })) };
const findings = checkDefinition(drafted);
const refusedIn = (id) => [...new Set(findings.filter((f) => f.ability === id || f.other?.ability === id).map((f) => f.code))];

const table = rows.map(({ ability, missing, compiled, triggers }) => {
  const refused = [...compiled.flatMap(({ result }) => (result.ok ? [] : ["not compiled"])), ...refusedIn(ability.id)];
  const state = refused.length > 0 ? "refused" : triggers.length > 0 ? "drafted" : missing.length > 0 ? "no trigger" : "no rule in it";
  return { label: ability.label, byHand: written.has(ability.label.toLowerCase()), state, rules: triggers.length, refused, missing };
});

const byHand = table.filter((row) => row.byHand);
const count = (state) => table.filter((row) => row.state === state).length + " | " + byHand.filter((row) => row.state === state).length;
const lines = [
  "# Rule coverage of the stand-in core book",
  "",
  "Made by `node scripts/rule-coverage.mjs`. Do not edit by hand.",
  "",
  "The importer reads `fixtures/standin/core-book.pdf` with the profile `standin`. The drafter reads each ability sentence by",
  "sentence. A sentence becomes a rule only when its moment is a test of a whole test category. Each rule is compiled",
  "against the definition and all drafts are checked together. No draft is stored anywhere: this table is the only output.",
  "",
  "## Totals",
  "",
  "The book holds " + byHand.length + " abilities that were written by hand. The other " + (table.length - byHand.length) + " are generated filler: about",
  "a dozen random sentences each, there for the size of the book and not for sense. Read the second column for what",
  "a real book is like.",
  "",
  "| | All abilities | Written by hand |",
  "|---|---:|---:|",
  "| Total | " + table.length + " | " + byHand.length + " |",
  "| Drafted: at least one rule, all passing the checker | " + count("drafted") + " |",
  "| Refused: a draft the compiler or the checker refuses | " + count("refused") + " |",
  "| No trigger: every sentence needs a missing feature | " + count("no trigger") + " |",
  "| No rule in it: no sentence names a game term | " + count("no rule in it") + " |",
  "",
  "Rules drafted in all: " + table.reduce((n, row) => n + row.rules, 0) + ".",
  "",
  "## Missing features",
  "",
  "An ability counts once for each feature that one of its sentences needs. An ability can need several, and a drafted",
  "ability can still have other sentences that need one.",
  "",
  "| Missing feature | All abilities | Written by hand |",
  "|---|---:|---:|",
  ...Object.entries(MISSING_FEATURES)
    .map(([feature, words]) => {
      const needing = table.filter((row) => row.missing.includes(feature));
      return { words, all: needing.length, hand: needing.filter((row) => row.byHand).length };
    })
    .sort((a, b) => b.hand - a.hand || b.all - a.all)
    .map(({ words, all, hand }) => "| " + words + " | " + all + " | " + hand + " |"),
  "",
  "## Every ability",
  "",
  "| Ability | By hand | Result | Rules | Refused as | Missing features |",
  "|---|---|---|---:|---|---|",
  ...table.map(
    ({ label, byHand, state, rules, refused, missing }) =>
      "| " + [label, byHand ? "yes" : "", state, rules, refused.join(", "), missing.map((feature) => MISSING_FEATURES[feature]).join("; ")].join(" | ") + " |",
  ),
  "",
  "## Drafted rules",
  "",
  ...rows.flatMap(({ ability, compiled }) =>
    compiled.length === 0 ? [] : ["### " + ability.label, "", ...compiled.flatMap(({ text }) => ["```", text, "```", ""])],
  ),
];
const text = lines.join("\n");

if (process.argv.includes("--check")) {
  if (!existsSync(target) || readFileSync(target, "utf8") !== text) {
    console.error("docs/rule-coverage.md is not what the script gives now. Run it without --check.");
    process.exit(1);
  }
  console.log("docs/rule-coverage.md is current.");
} else {
  writeFileSync(target, text);
  console.log("wrote " + target);
}
