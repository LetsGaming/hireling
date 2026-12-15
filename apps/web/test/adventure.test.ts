import type { PublicDefinition } from "@hireling/shared";
import { describe, expect, it } from "vitest";
import { testIds } from "../src/table/adventure";
import { definition } from "./table-data";

const withScores: PublicDefinition = {
  ...definition,
  attributes: [{ id: "willpower", label: "Willpower", short: "Wil" }],
  testCategories: [
    { id: "attribute-test", label: "Attribute Test", outcomes: ["passed"] },
    { id: "skill-test", label: "Skill Test", picksSkill: true, outcomes: ["passed"] },
  ],
};

describe("the ids of an adventure test", () => {
  it("finds a test type by id or label", () => {
    expect(testIds(withScores, { category: "skill test" })).toEqual({ test: "skill-test" });
  });

  it("takes a test of one score for the general test of a single score", () => {
    for (const category of ["Willpower Test", "Wil test", "willpower (Wil) Test", "Willpower"]) {
      expect(testIds(withScores, { category })).toEqual({ test: "attribute-test" });
    }
  });

  it("leaves a name that is no score unknown", () => {
    expect(testIds(withScores, { category: "Fear Test" })).toBeNull();
    expect(testIds(definition, { category: "Nerve Test" })).toBeNull();
  });
});
