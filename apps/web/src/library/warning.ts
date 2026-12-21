import { reactive } from "vue";

/**
 * The books whose GM and setting chapters this reader has asked to see. Held in memory alone, so
 * the warning comes again when the app is opened anew. Nothing to do with a campaign's warning.
 */
const accepted = reactive(new Set<string>());

export const warned = (system: string): boolean => accepted.has(system);

export function acceptWarning(system: string): void {
  accepted.add(system);
}
