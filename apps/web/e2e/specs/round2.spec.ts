import { readFileSync } from "node:fs";
import { expect, test } from "../fixtures/auth.ts";

test("every service of a source install comes back after a crash or a reboot", () => {
  const compose = readFileSync(new URL("../../../../compose.yaml", import.meta.url), "utf8");
  const services = compose.slice(compose.indexOf("services:"), compose.indexOf("\nnetworks:\n  default:"));
  for (const name of ["postgres", "importer", "api", "web"]) {
    const block = new RegExp(`^  ${name}:\\n(?:(?:    .*)?\\n)*`, "m").exec(services)?.[0] ?? "";
    expect(block, name).toContain("restart:");
  }
});

test("a GM on a laptop sees a character's pools without scrolling", async ({ as }) => {
  test.fail();
  const page = await as("gm");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/gm");
  const character = page.locator(".gm-character").first();
  await expect(character).toBeAttached();
  await expect(character.locator(".pool").first()).toBeInViewport({ timeout: 2000 });
});
