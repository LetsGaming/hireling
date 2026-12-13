import { expect, test } from "vitest";
import { SCHEMA_VERSION } from "../src/index.js";

test("exposes the schema version", () => {
  expect(SCHEMA_VERSION).toBe("0");
});
