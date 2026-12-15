/** Text that could not be sent, by the sheet and field it was typed into, until it can be. */
export const unsent = new Map<string, string>();

/** After leaving or claiming: what was typed for the last seat must not reach the next. */
export const clearUnsent = (): void => unsent.clear();
