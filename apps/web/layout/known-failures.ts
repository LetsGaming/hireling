/**
 * Checks of `stability.spec.ts` that today's screens fail, by test title. Whoever fixes a screen takes
 * its lines out; a listed check that passes fails the run.
 */
export const KNOWN_FAILURES = new Set<string>([
  "selecting enemies moves nothing on the GM table, 390x750",
]);
