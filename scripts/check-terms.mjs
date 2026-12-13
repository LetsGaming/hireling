// Fails when a word that belongs to one game appears in engine, API or interface code.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const { terms } = JSON.parse(readFileSync(new URL("system-terms.json", import.meta.url), "utf8"));
const CODE = /^(apps|packages|services)\/[^/]+\/src\/.*\.(ts|vue|py|css|html|sql)$/;
const pattern = new RegExp(`(?<![a-z])(${terms.join("|")})(?![a-z])`, "i");

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" })
  .split("\n")
  .filter((file) => CODE.test(file) && !file.includes("/profiles/"));

const hits = files.flatMap((file) =>
  readFileSync(file, "utf8")
    .split("\n")
    .flatMap((line, index) => (pattern.test(line) ? [`${file}:${index + 1}: ${line.match(pattern)[0]}`] : [])),
);

if (hits.length > 0) {
  console.error(`System-specific terms in code:\n${hits.join("\n")}`);
  process.exit(1);
}
console.log(`check-terms: ${files.length} files clean`);
