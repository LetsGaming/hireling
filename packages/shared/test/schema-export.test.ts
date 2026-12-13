import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { SystemDefinition } from "../src/index.js";

test("the schema file the importer reads is current (run: pnpm --filter @hireling/shared generate)", () => {
  const file = new URL("../../../services/importer/src/hireling_importer/definition.schema.json", import.meta.url);
  expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(JSON.parse(JSON.stringify(SystemDefinition)));
});
