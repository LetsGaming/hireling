import type { RuleSheet } from "@hireling/shared";
import type { CharacterState } from "../src/session/state.js";

/** A character whose sheet says what a rule sheet says. */
export function characterOf(sheet: RuleSheet, abilities: { id: string; label: string }[], asText = false): CharacterState {
  return {
    seat: null,
    data: {
      name: "Someone",
      fields: sheet.keywords.length > 0 ? { keywords: asText ? sheet.keywords.join(",") : [...sheet.keywords] } : {},
      attributes: { ...sheet.attributes },
      abilities,
      items: [],
      background: [],
      pools: Object.fromEntries(Object.entries(sheet.pools).map(([id, value]) => [id, { value, max: 999 }])),
    },
    conditions: [],
    sharing: {},
  };
}
