// Fails when a PDF outside the invented fixtures, or anything private, is tracked.
import { execFileSync } from "node:child_process";

const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
const bad = tracked.filter(
  (file) => file.startsWith("docs/private/") || (/\.pdf$/i.test(file) && !/^fixtures\/(synthetic|standin)\//.test(file)),
);

if (bad.length > 0) {
  console.error(`Files that must not be committed:\n${bad.join("\n")}`);
  process.exit(1);
}
console.log(`check-pdfs: ${tracked.length} tracked files clean`);
