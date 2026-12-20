import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createMemoryHistory } from "vue-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAppRouter } from "../src/router";

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const slashed = (path: string) => path.replaceAll("\\", "/");

describe("screens a design can name", () => {
  it("gives every screen a name of its own", () => {
    const names = createAppRouter(createMemoryHistory())
      .getRoutes()
      .filter((route) => route.components)
      .map((route) => route.meta["screen"]);
    expect(names.every((name) => typeof name === "string" && /^[a-z-]+$/.test(name))).toBe(true);
    expect(new Set(names).size).toBe(names.length);
  });
});

// The script runs in the web image; a machine without a shell skips it.
describe.skipIf(spawnSync("sh", ["-c", "true"]).status !== 0)("switching a design on in the web container", () => {
  let dir: string;
  const at = (path: string) => join(dir, path);
  const read = (path: string) => readFileSync(at(path), "utf8");
  const start = (design?: string) =>
    execFileSync("sh", [slashed(file("../design.sh"))], {
      env: { ...process.env, WEB_ROOT: slashed(at("web")), DESIGN_MOUNT: slashed(at("mounted")), DESIGN: design ?? "" },
      stdio: "pipe",
    });
  const design = (folder: string, css: string) => {
    mkdirSync(at(`${folder}/fonts`), { recursive: true });
    writeFileSync(at(`${folder}/design.css`), css);
    writeFileSync(at(`${folder}/fonts/a.woff2`), "font");
  };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "design-"));
    design("web/designs/plain", ":root { --paper: red }");
    writeFileSync(at("web/design-sw.js"), readFileSync(file("../public/design-sw.js")));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("serves the named design and lists its files for offline use", () => {
    start("plain");
    expect(read("web/design/design.css")).toBe(":root { --paper: red }");
    expect(read("web/design-sw.js")).toContain('const DESIGN_FILES = ["/design/design.css","/design/fonts/a.woff2"];');
    expect(read("web/design-sw.js")).toMatch(/const DESIGN_VERSION = "plain-[0-9a-f]{12}";/);
  });

  it("changes the version with the content, so that installed apps update", () => {
    start("plain");
    const before = read("web/design-sw.js");
    writeFileSync(at("web/designs/plain/design.css"), ":root { --paper: blue }");
    start("plain");
    expect(read("web/design-sw.js")).not.toBe(before);
  });

  it("takes a mounted design before a built-in one", () => {
    design("mounted/plain", "body {}");
    start("plain");
    expect(read("web/design/design.css")).toBe("body {}");
  });

  it("goes back to the default with no name, and for a name it cannot use", () => {
    const untouched = read("web/design-sw.js");
    for (const name of [undefined, "missing", "../plain"]) {
      start("plain");
      start(name);
      expect(read("web/design/design.css")).not.toContain("--paper");
      expect(read("web/design-sw.js")).toBe(untouched);
    }
  });
});
