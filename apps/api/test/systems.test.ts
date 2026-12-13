import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { createSystemStore, InvalidDefinitionError } from "../src/systems/store.js";
import { testDb } from "./helpers.js";

const fragment = JSON.parse(readFileSync(new URL("../../../fixtures/systems/d20-fragment.json", import.meta.url), "utf8"));

test("a definition round-trips through the database unchanged", async () => {
  const systems = createSystemStore(await testDb());
  expect(await systems.save(fragment)).toEqual({ systemId: "emberdeep", version: 1 });
  expect(await systems.load("emberdeep")).toEqual(fragment);
});

test("saving again adds a version and keeps the old one", async () => {
  const systems = createSystemStore(await testDb());
  await systems.save(fragment);
  await systems.save({ ...fragment, keywords: [...fragment.keywords, { id: "undead", label: "UNDEAD" }] });
  expect((await systems.load("emberdeep"))?.keywords).toHaveLength(2);
  expect((await systems.load("emberdeep", 1))?.keywords).toHaveLength(1);
});

test("an invalid definition is refused", async () => {
  const systems = createSystemStore(await testDb());
  await expect(systems.save({ ...fragment, pools: "none" })).rejects.toThrow(InvalidDefinitionError);
});

// The first system's fragment is local data and is absent in CI.
const local = new URL("../../../docs/private/fixtures/systems/wg-fragment.json", import.meta.url);
test.skipIf(!existsSync(local))("the local fragment round-trips unchanged", async () => {
  const definition = JSON.parse(readFileSync(local, "utf8"));
  const systems = createSystemStore(await testDb());
  const { systemId } = await systems.save(definition);
  expect(await systems.load(systemId)).toEqual(definition);
});
