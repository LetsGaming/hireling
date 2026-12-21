/**
 * Checks of `stability.spec.ts` that today's screens fail, by test title. Whoever fixes a screen takes
 * its lines out; a listed check that passes fails the run.
 */
export const KNOWN_FAILURES = new Set<string>([
  "start with several campaigns holds still while it loads, 390x750",
  "start with several campaigns holds still while it loads, laptop",
  "player sheet holds still while it loads, 390x750",
  "GM table holds still while it loads, 390x750",
  "GM table holds still while it loads, laptop",
  "party holds still while it loads, 390x750",
  "journal holds still while it loads, 390x750",
  "rule entry holds still while it loads, 390x750",
  "campaign page holds still while it loads, 390x750",
  "admin import holds still while it loads, 390x750",
  "admin review holds still while it loads, 390x750",
  "going offline moves nothing on the player sheet, 390x750",
  "going offline moves nothing on the GM table, 390x750",
  "going offline moves nothing on the GM table, laptop",
  "a condition from someone else moves nothing on the player sheet, 390x750",
  "selecting enemies moves nothing on the GM table, 390x750",
  "a name already taken moves nothing in the new sheet, 390x750",
  "a missing name moves nothing in the new sheet, 390x750",
  "a wrong PIN moves nothing in the form, 390x750",
]);
