/** The profiles come from the importer. A hung one must not hold back the rest of the campaign page. */
const PATIENCE_MS = 2000;

/** Waits for the work, but no longer than that. */
export const atMost = (work: Promise<unknown>): Promise<unknown> =>
  Promise.race([work, new Promise((done) => setTimeout(done, PATIENCE_MS))]);
