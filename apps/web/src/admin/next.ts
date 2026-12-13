/** Only a page of the admin screens may be named as the place to go after sign-in. */
export const safeNext = (value: unknown): string | undefined =>
  typeof value === "string" && value.startsWith("/admin/") ? value : undefined;
