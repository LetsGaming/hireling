import { expect, test } from "vitest";
import { buildApp } from "../src/app.js";

test("reports health", async () => {
  const response = await buildApp().inject({ method: "GET", url: "/api/health" });
  expect(response.json()).toEqual({ status: "ok" });
});
